// An MP4 file's pieces, of AAC: its frames, which the file's table lists, or the tables of its
// fragments, each led by an ADTS head, which makes any run of them a stream. The artifact viewer's
// own, and no part of the package's interface.
// See docs/internals.md

import { gathered, type Part, type Stream } from "./parts.ts";
import { ascii, type Bytes, type Container, joined, type Piece } from "./pieces.ts";

const RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

const FRAME = 1024;
const LEAD = 0.25;
const NEAR = 0.005;
const ADTS = 7;
const MOST_FRAME = 8191 - ADTS;
const TABLE = 64 * 1024;
const MOST_CONFIG = 1024;
const MOST_FIELDS = 40;
const ENTRY = 28;
const MORE_ENTRY = [0, 16, 36];
const DESCRIBED = 13;
const AAC = 0x40;
const DOUBLED = [5, 29];

interface Box {
  kind: string;
  from: number;
  to: number;
}

interface Config {
  object: number;
  index: number;
  channels: number;
  rate: number;
}

interface Edit {
  delay: number;
  skipped: number;
  until: number;
}

interface Track extends Config, Edit {
  id: number;
  scale: number;
  table: Box;
  preset: DataView | null;
}

interface Sample {
  from: number;
  size: number;
  time: number;
}

const wordsOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const bigAt = (words: DataView, at: number) => Number(words.getBigUint64(at));

async function* boxesOf(file: Bytes, from: number, to: number): AsyncGenerator<Box> {
  let at = from;
  while (at + 8 <= to) {
    const head = await file.read(at, 16);
    if (head.length < 8) return;
    const told = wordsOf(head).getUint32(0);
    const long = told === 1 && head.length === 16;
    const size = long ? bigAt(wordsOf(head), 8) : told || to - at;
    const start = long ? 16 : 8;
    if (size < start) return;
    yield { kind: ascii(head, 4, 4), from: at + start, to: Math.min(to, at + size) };
    at += size;
  }
}

async function boxIn(file: Bytes, box: Box, ...path: string[]): Promise<Box | null> {
  let within = box;
  for (const kind of path) {
    let found: Box | null = null;
    for await (const inner of boxesOf(file, within.from, within.to)) {
      if (inner.kind !== kind) continue;
      found = inner;
      break;
    }
    if (!found) return null;
    within = found;
  }
  return within;
}

async function fieldsOf(file: Bytes, box: Box): Promise<DataView> {
  const fields = new Uint8Array(MOST_FIELDS);
  fields.set(await file.read(box.from, Math.min(MOST_FIELDS, box.to - box.from)));
  return wordsOf(fields);
}

async function wordIn(file: Bytes, box: Box): Promise<number> {
  const fields = await fieldsOf(file, box);
  return fields.getUint32(fields.getUint8(0) ? 20 : 12);
}

class Rows {
  readonly count: number;
  #file: Bytes;
  #from: number;
  #width: number;

  constructor(file: Bytes, from: number, to: number, count: number, width: number) {
    this.count = Math.min(count, Math.max(0, Math.floor((to - from) / width)));
    this.#file = file.apart(TABLE);
    this.#from = from;
    this.#width = width;
  }

  static async of(file: Bytes, box: Box, width: number): Promise<Rows> {
    const count = (await fieldsOf(file, box)).getUint32(4);
    return new Rows(file, box.from + 8, box.to, count, width);
  }

  async at(row: number): Promise<DataView> {
    const fields = new Uint8Array(this.#width);
    fields.set(await this.#file.read(this.#from + row * this.#width, this.#width));
    return wordsOf(fields);
  }
}

function configOf(bytes: Uint8Array): Config | null {
  let left = 0;
  const take = (count: number) => {
    let value = 0;
    for (let i = 0; i < count; i++, left++)
      value = value * 2 + (((bytes[left >> 3] ?? 0) >> (7 - (left & 7))) & 1);
    return value;
  };
  const takeRate = () => {
    const index = take(4);
    return index === 15 ? RATES.indexOf(take(24)) : index;
  };
  let object = take(5);
  const index = takeRate();
  const channels = take(4);
  let rate = RATES[index];
  if (DOUBLED.includes(object)) {
    rate = Math.max(rate, RATES[takeRate()] ?? 0);
    object = take(5);
  }
  const short = take(1);
  if (!rate || short || object < 1 || object > 4 || channels < 1 || channels > 7) return null;
  return { object, index, channels, rate };
}

function describedIn(bytes: Uint8Array): Config | null {
  let at = 4;
  while (at < bytes.length) {
    const tag = bytes[at++];
    let length = 0;
    for (let i = 0; i < 4; i++) {
      const byte = bytes[at++];
      length = (length << 7) | (byte & 127);
      if (byte < 128) break;
    }
    if (tag === 5) return configOf(bytes.subarray(at, at + length));
    if (tag === 4 && bytes[at] !== AAC) return null;
    at += tag === 3 ? 3 : tag === 4 ? DESCRIBED : length;
  }
  return null;
}

async function configIn(file: Bytes, table: Box): Promise<Config | null> {
  const box = await boxIn(file, table, "stsd");
  if (!box) return null;
  const entry = await boxIn(file, { ...box, from: box.from + 8 }, "mp4a");
  if (!entry) return null;
  const version = (await fieldsOf(file, entry)).getUint16(8);
  const within = { ...entry, from: entry.from + ENTRY + (MORE_ENTRY[version] ?? 0) };
  const described =
    (await boxIn(file, within, "esds")) ?? (await boxIn(file, within, "wave", "esds"));
  if (!described) return null;
  const { from, to } = described;
  return describedIn(await file.read(from, Math.min(MOST_CONFIG, to - from)));
}

async function editIn(file: Bytes, trak: Box, scale: number): Promise<Edit | null> {
  const list = await boxIn(file, trak, "edts", "elst");
  if (!list) return { delay: 0, skipped: 0, until: Infinity };
  if (!scale) return null;
  const long = (await fieldsOf(file, list)).getUint8(0) === 1;
  const rows = await Rows.of(file, list, long ? 20 : 12);
  let delay = 0;
  for (let row = 0; row < rows.count; row++) {
    const words = await rows.at(row);
    const length = (long ? bigAt(words, 0) : words.getUint32(0)) / scale;
    const skipped = long ? Number(words.getBigInt64(8)) : words.getInt32(4);
    if (skipped >= 0) {
      const until = length ? delay + length : Infinity;
      return row === rows.count - 1 ? { delay, skipped, until } : null;
    }
    delay += length;
  }
  return { delay, skipped: 0, until: Infinity };
}

async function presetIn(file: Bytes, movie: Box, id: number): Promise<DataView | null> {
  const extended = await boxIn(file, movie, "mvex");
  if (!extended) return null;
  for await (const box of boxesOf(file, extended.from, extended.to)) {
    if (box.kind !== "trex") continue;
    const fields = await fieldsOf(file, box);
    if (fields.getUint32(4) === id) return fields;
  }
  return null;
}

async function trackIn(file: Bytes, movie: Box): Promise<Track | null> {
  const head = await boxIn(file, movie, "mvhd");
  if (!head) return null;
  for await (const trak of boxesOf(file, movie.from, movie.to)) {
    if (trak.kind !== "trak") continue;
    const handler = await boxIn(file, trak, "mdia", "hdlr");
    if (!handler || ascii(await file.read(handler.from + 8, 4), 0, 4) !== "soun") continue;
    const named = await boxIn(file, trak, "tkhd");
    const media = await boxIn(file, trak, "mdia", "mdhd");
    const table = await boxIn(file, trak, "mdia", "minf", "stbl");
    const config = table && (await configIn(file, table));
    const edit = await editIn(file, trak, await wordIn(file, head));
    if (!named || !media || !config || !edit) return null;
    const id = await wordIn(file, named);
    const [scale, preset] = [await wordIn(file, media), await presetIn(file, movie, id)];
    return scale ? { ...config, ...edit, id, scale, table, preset } : null;
  }
  return null;
}

async function* listed(file: Bytes, table: Box): AsyncGenerator<Sample> {
  const short = await boxIn(file, table, "stco");
  const chunkBox = short ?? (await boxIn(file, table, "co64"));
  const groupBox = await boxIn(file, table, "stsc");
  const timeBox = await boxIn(file, table, "stts");
  const sizeBox = await boxIn(file, table, "stsz");
  if (!chunkBox || !groupBox || !timeBox || !sizeBox) return;
  const chunks = await Rows.of(file, chunkBox, short ? 4 : 8);
  const groups = await Rows.of(file, groupBox, 12);
  const times = await Rows.of(file, timeBox, 8);
  const told = await fieldsOf(file, sizeBox);
  const [same, count] = [told.getUint32(4), told.getUint32(8)];
  const sizes = new Rows(file, sizeBox.from + 12, sizeBox.to, count, 4);
  const most = same ? count : sizes.count;
  let [sample, group, row, left, delta, time] = [0, 0, 0, 0, 0, 0];
  for (let chunk = 0; chunk < chunks.count && sample < most; chunk++) {
    while (group + 1 < groups.count && (await groups.at(group + 1)).getUint32(0) <= chunk + 1)
      group++;
    const words = await chunks.at(chunk);
    let from = short ? words.getUint32(0) : bigAt(words, 0);
    const last = Math.min(most, sample + (await groups.at(group)).getUint32(4));
    for (; sample < last; sample++) {
      const size = same || (await sizes.at(sample)).getUint32(0);
      while (!left && row < times.count) {
        const next = await times.at(row++);
        [left, delta] = [next.getUint32(0), next.getUint32(4)];
      }
      yield { from, size, time };
      from += size;
      time += delta;
      left = Math.max(0, left - 1);
    }
  }
}

async function* fragmented(file: Bytes, { id, preset }: Track): AsyncGenerator<Sample> {
  let time = 0;
  for await (const moof of boxesOf(file, 0, file.size)) {
    if (moof.kind !== "moof") continue;
    for await (const traf of boxesOf(file, moof.from, moof.to)) {
      const head = traf.kind === "traf" ? await boxIn(file, traf, "tfhd") : null;
      if (!head) continue;
      const fields = await fieldsOf(file, head);
      if (fields.getUint32(4) !== id) continue;
      const flags = fields.getUint32(0);
      let at = 8;
      const given = (flag: number, size: number) => {
        if (!(flags & flag)) return null;
        at += size;
        return size === 8 ? bigAt(fields, at - 8) : fields.getUint32(at - 4);
      };
      const base = given(1, 8) ?? moof.from - 8;
      given(2, 4);
      const delta = given(8, 4) ?? preset?.getUint32(12) ?? 0;
      const size = given(16, 4) ?? preset?.getUint32(16) ?? 0;
      let from = base;
      for await (const box of boxesOf(file, traf.from, traf.to)) {
        if (box.kind === "tfdt") {
          const starts = await fieldsOf(file, box);
          time = starts.getUint8(0) ? bigAt(starts, 4) : starts.getUint32(4);
        }
        if (box.kind !== "trun") continue;
        const run = await fieldsOf(file, box);
        const holds = run.getUint32(0);
        if (holds & 1) from = base + run.getInt32(8);
        const start = box.from + 8 + (holds & 1 ? 4 : 0) + (holds & 4 ? 4 : 0);
        const columns = [0x100, 0x200, 0x400, 0x800].filter((flag) => holds & flag);
        const width = columns.length * 4;
        const rows = new Rows(file, start, box.to, run.getUint32(4), width || 1);
        const [timed, sized] = [columns.indexOf(0x100), columns.indexOf(0x200)];
        const count = width ? rows.count : run.getUint32(4);
        for (let row = 0; row < count; row++) {
          const words = width ? await rows.at(row) : null;
          const own = sized < 0 ? size : words!.getUint32(sized * 4);
          yield { from, size: own, time };
          from += own;
          time += timed < 0 ? delta : words!.getUint32(timed * 4);
        }
      }
    }
  }
}

function headed({ object, index, channels }: Config, size: number): Uint8Array {
  const length = size + ADTS;
  return Uint8Array.of(
    0xff,
    0xf1,
    ((object - 1) << 6) | (index << 2) | (channels >> 2),
    ((channels & 3) << 6) | (length >> 11),
    (length >> 3) & 255,
    ((length & 7) << 5) | 31,
    0xfc,
  );
}

function contentOf(config: Config, parts: readonly Part[]): Piece["content"] {
  const sizes = Uint16Array.from(parts, ({ from, to }) => to - from);
  const firsts = parts.flatMap(({ from }, i) => (from === parts[i - 1]?.to ? [] : i));
  const places = Float64Array.from(firsts, (i) => parts[i].from);
  const starts = Uint16Array.from(firsts);
  return async (file) => {
    const frames: Uint8Array[] = [];
    let at = 0;
    let jump = 0;
    for (const [i, size] of sizes.entries()) {
      if (starts[jump] === i) at = places[jump++];
      frames.push(headed(config, size), await file.read(at, size));
      at += size;
    }
    return joined(frames).buffer;
  };
}

async function* samplesOf(file: Bytes, track: Track): AsyncGenerator<Sample> {
  yield* listed(file, track.table);
  yield* fragmented(file, track);
}

async function* partsOf(file: Bytes, track: Track): AsyncGenerator<Part> {
  const { rate, channels, index, scale, delay, skipped, until } = track;
  const seconds = FRAME / RATES[index];
  const stream: Stream = {
    rate,
    channels,
    lead: LEAD,
    content: (parts) => contentOf(track, parts),
  };
  let [past, due] = [0, NaN];
  for await (const { from, size, time } of samplesOf(file.apart(TABLE), track)) {
    const at = delay + (time - skipped) / scale;
    if (at >= until || !size || from < past || from + size > file.size) return;
    past = from + size;
    if (at < -LEAD || size > MOST_FRAME) continue;
    const ends = at + seconds;
    yield { stream, from, to: past, at, ends, seconds, follows: Math.abs(at - due) < NEAR };
    due = ends;
  }
}

async function* cut(file: Bytes): AsyncGenerator<Piece> {
  const movie = await boxIn(file, { kind: "", from: 0, to: file.size }, "moov");
  const track = movie && (await trackIn(file, movie));
  if (track) yield* gathered(partsOf(file, track));
}

/** The MP4 container, where its sound is AAC, plain or HE, in one table or in fragments. */
export const mp4: Container = {
  opens: (head) => ascii(head, 4, 4) === "ftyp",
  cut,
};
