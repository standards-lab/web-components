// An Ogg file's pieces, of Vorbis or Opus: runs of whole pages of its first sound, or of each in
// turn where several are joined end to end, after a head made of the stream's own. The artifact
// viewer's own, and no part of the package's interface.
// See docs/internals.md

import { check, sumOf } from "./crc.ts";
import { type Codec, type Coding, opus, vorbis } from "./ogg-codecs.ts";
import { gathered, type Part, type Stream } from "./parts.ts";
import { ascii, type Bytes, type Container, joined } from "./pieces.ts";

const PAGE_CHECK = check(32, 0x04c11db7);
const CODINGS = [vorbis, opus];

const MAGIC = "OggS\0";
const PAGE = 27;
const MOST_LACES = 255;
const SUM_AT = 22;
const CONTINUES = 1;
const BEGINS = 2;
const ENDS = 4;

const COMMENTS = 2;
const LEAD = 0.2;
const MOST_HEAD = 60_000;
const NEAR = 0.01;
const MOST_LOST = 4;
const SEARCH = 64 * 1024;

interface Page {
  at: number;
  flags: number;
  granule: number | null;
  serial: number;
  number: number;
  laces: Uint8Array;
  bytes: Uint8Array<ArrayBuffer>;
}

const sizeOf = (head: Uint8Array) =>
  head.subarray(PAGE, PAGE + head[26]).reduce((sum, lace) => sum + lace, PAGE + head[26]);

async function pageAt(file: Bytes, at: number): Promise<Page | null> {
  const head = await file.read(at, PAGE + MOST_LACES);
  if (head.length < PAGE || ascii(head, 0, 5) !== MAGIC) return null;
  const size = sizeOf(head);
  const bytes = await file.read(at, size);
  if (bytes.length < size) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, size);
  const granule = Number(view.getBigInt64(6, true));
  return {
    at,
    flags: bytes[5],
    granule: granule < 0 ? null : granule,
    serial: view.getUint32(14, true),
    number: view.getUint32(18, true),
    laces: bytes.subarray(PAGE, PAGE + bytes[26]),
    bytes,
  };
}

function intact({ bytes }: Page): boolean {
  const told = new DataView(bytes.buffer, bytes.byteOffset).getUint32(SUM_AT, true);
  const before = sumOf(PAGE_CHECK, bytes, 0, SUM_AT);
  const none = sumOf(PAGE_CHECK, new Uint8Array(4), 0, 4, before);
  return sumOf(PAGE_CHECK, bytes, SUM_AT + 4, bytes.length, none) === told;
}

async function* pagesOf(file: Bytes, from: number, to: number): AsyncGenerator<Page> {
  let at = from;
  let lost = 0;
  while (at < to) {
    const page = await pageAt(file, at);
    const whole = page && intact(page);
    if (page && !whole) lost += page.bytes.length;
    if (page && (whole || lost > MOST_LOST * file.size)) {
      at += page.bytes.length;
      if (whole) yield page;
      continue;
    }
    const bytes = await file.read(at + 1, SEARCH);
    let found = bytes.indexOf(79);
    while (found >= 0 && ascii(bytes, found, 5) !== MAGIC.slice(0, bytes.length - found))
      found = bytes.indexOf(79, found + 1);
    at += 1 + (found < 0 ? bytes.length : found);
    if (!bytes.length) return;
  }
}

interface Packet {
  bytes: Uint8Array;
  begun: boolean;
  whole: boolean;
}

function packetsOf({ flags, laces, bytes }: Page): Packet[] {
  const packets: Packet[] = [];
  let at = PAGE + laces.length;
  let from = at;
  let begun = !(flags & CONTINUES);
  laces.forEach((lace, i) => {
    at += lace;
    if (lace === MOST_LACES && i < laces.length - 1) return;
    packets.push({ bytes: bytes.subarray(from, at), begun, whole: lace < MOST_LACES });
    from = at;
    begun = true;
  });
  return packets;
}

function pageOf(
  flags: number,
  serial: number,
  number: number,
  packets: readonly Uint8Array[],
): Uint8Array {
  const laces = packets.flatMap(({ length }) => [
    ...Array<number>(Math.floor(length / MOST_LACES)).fill(MOST_LACES),
    length % MOST_LACES,
  ]);
  const size = packets.reduce((sum, { length }) => sum + length, PAGE + laces.length);
  const bytes = new Uint8Array(size);
  bytes.set([79, 103, 103, 83, 0, flags]);
  const view = new DataView(bytes.buffer);
  view.setUint32(14, serial, true);
  view.setUint32(18, number, true);
  bytes[26] = laces.length;
  bytes.set(laces, PAGE);
  bytes.set(joined(packets), PAGE + laces.length);
  view.setUint32(SUM_AT, sumOf(PAGE_CHECK, bytes), true);
  return bytes;
}

class Sound {
  readonly serial: number;
  ends: number;
  #coding: Coding;
  #base: number;
  #heads: Uint8Array[][] = [];
  #headBytes = 0;
  #headed = 0;
  #codec: Codec | null = null;
  #stream: Stream | null = null;
  #number: number;
  #joined = false;
  #open: Uint8Array | null = null;
  #before: number | null = null;

  constructor(coding: Coding, { serial, number }: Page, base: number) {
    this.#coding = coding;
    this.serial = serial;
    this.#number = number - 1;
    this.#base = this.ends = base;
  }

  get begun(): boolean {
    return this.#headed >= this.#coding.heads;
  }

  take(page: Page): Part | null {
    const lost = page.number > this.#number + 1;
    this.#number = page.number;
    if (!this.begun) {
      this.#read(page, lost);
      return null;
    }
    return this.#codec && this.#stream && this.#part(page, this.#codec, this.#stream, lost);
  }

  #read(page: Page, lost: boolean): void {
    if (lost) this.#headed = this.#coding.heads;
    for (const { bytes, begun, whole } of packetsOf(page)) {
      if (this.begun) return;
      if (begun) this.#heads.push([]);
      if (whole) this.#headed++;
      if (this.#heads.length === COMMENTS) continue;
      this.#heads.at(-1)?.push(bytes);
      this.#headBytes += bytes.length;
      if (this.#headBytes > MOST_HEAD) this.#headed = this.#coding.heads;
    }
    if (!this.begun) return;
    const heads = this.#heads.map((parts) => joined(parts));
    if (heads.length !== this.#coding.heads || this.#headBytes > MOST_HEAD) return;
    const codec = this.#coding.read(heads);
    if (!codec) return;
    this.#codec = codec;
    this.#stream = streamOf(codec, this.serial);
  }

  #part(page: Page, codec: Codec, stream: Stream, lost: boolean): Part | null {
    if (lost) this.#before = this.#open = null;
    let alone: number | null = null;
    let [given, givenAlone] = [0, 0];
    for (const { bytes, begun, whole } of packetsOf(page)) {
      const first = begun ? bytes : this.#open;
      this.#open = whole ? null : (first?.slice(0, 2) ?? null);
      const measure = whole && first?.length ? codec.measure(first) : null;
      if (measure === null) continue;
      given += codec.samples(this.#before, measure);
      this.#before = measure;
      if (!begun) continue;
      givenAlone += codec.samples(alone, measure);
      alone = measure;
    }
    const { rate, delay } = codec;
    const { at: from, granule, flags } = page;
    const due = this.ends + given / rate;
    const ends = granule === null ? due : this.#base + (granule - delay) / rate;
    const early = Math.abs(ends - due) > NEAR && !(flags & ENDS);
    const follows = this.#joined && !lost && !early;
    const only = !this.#joined && this.ends === this.#base && flags & ENDS;
    const starts = only ? this.#base : this.#base + (granule! - givenAlone) / rate;
    const at = granule === null || !givenAlone ? null : starts;
    this.ends = ends;
    this.#joined = follows || at !== null;
    const seconds = Math.max(given, givenAlone) / rate;
    const to = from + page.bytes.length;
    return this.#joined ? { stream, from, to, at, ends, seconds, follows } : null;
  }
}

function streamOf({ rate, channels, heads }: Codec, serial: number): Stream {
  const head = heads.map((packets, i) => pageOf(i ? 0 : BEGINS, serial, i, packets));
  return {
    rate,
    channels,
    lead: LEAD,
    content: (parts) => {
      const [from, to] = [parts[0].from, parts.at(-1)!.to];
      return async (file) => {
        const own = [...head];
        for await (const page of pagesOf(file, from, to))
          if (page.serial === serial && !(page.flags & BEGINS)) own.push(page.bytes);
        return joined(own).buffer;
      };
    },
  };
}

async function* partsOf(file: Bytes): AsyncGenerator<Part> {
  let sound: Sound | null = null;
  for await (const page of pagesOf(file, 0, file.size)) {
    if (page.flags & BEGINS) {
      const packet = page.bytes.subarray(PAGE + page.laces.length);
      const coding = CODINGS.find(({ opens }) => opens(packet));
      if (!coding || (sound && !sound.begun)) continue;
      sound = new Sound(coding, page, sound?.ends ?? 0);
    }
    if (!sound || page.serial !== sound.serial) continue;
    const part = sound.take(page);
    if (part) yield part;
  }
}

/** The Ogg container, where its sound is Vorbis or Opus. */
export const ogg: Container = {
  opens: (head) => ascii(head, 0, 5) === MAGIC,
  cut: (file) => gathered(partsOf(file)),
};
