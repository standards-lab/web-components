// An MP3 file's pieces: runs of whole frames, each led by the few frames before it, whose bits its
// first ones may use. Damage ends a run, and the next starts at the first frame past it. The
// artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { ascii, type Bytes, type Container, type Piece, PIECE } from "./pieces.ts";

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_LOW = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44100, 48000, 32000];

const LAST = 1;
const LEADS = 10;
const CHAIN = 3;
const MOST_BYTES = 480_000;
const FIRST = 64 * 1024;
const INFO_FIELDS = [4, 4, 100, 4];
const DECODER_DELAY = 529;

interface Frame {
  size: number;
  samples: number;
  rate: number;
  side: number;
}

function frameAt(bytes: Uint8Array, at: number): Frame | null {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe6) !== 0xe2) return null;
  const version = (bytes[at + 1] >> 3) & 3;
  const kbps = bytes[at + 2] >> 4;
  const rate = (bytes[at + 2] >> 2) & 3;
  if (version === 1 || kbps === 0 || kbps === 15 || rate === 3) return null;
  const full = version === 3;
  const mono = bytes[at + 3] >> 6 === 3;
  const hertz = RATES[rate] >> (full ? 0 : version === 2 ? 1 : 2);
  const padding = (bytes[at + 2] >> 1) & 1;
  const bits = (full ? KBPS : KBPS_LOW)[kbps] * 1000;
  return {
    size: Math.floor(((full ? 144 : 72) * bits) / hertz) + padding,
    samples: full ? 1152 : 576,
    rate: hertz,
    side: full ? (mono ? 17 : 32) : mono ? 9 : 17,
  };
}

function chained(bytes: Uint8Array, from: number, rate: number | null, ends: boolean): boolean {
  let at = from;
  let expected = rate;
  for (let i = 0; i < CHAIN; i++) {
    const frame = frameAt(bytes, at);
    if (!frame) return ends && i > 0 && at === bytes.length;
    if (expected !== null && frame.rate !== expected) return false;
    expected = frame.rate;
    at += frame.size;
  }
  return true;
}

function nextFrame(
  bytes: Uint8Array,
  rate: number | null = null,
  end = bytes.length,
  ends = false,
): number {
  let at = bytes.indexOf(0xff);
  while (at >= 0 && at < end) {
    if (chained(bytes, at, rate, ends)) return at;
    at = bytes.indexOf(0xff, at + 1);
  }
  return -1;
}

async function resync(file: Bytes, from: number, rate: number | null): Promise<number> {
  for (let at = from; at < file.size; at += FIRST) {
    const bytes = await file.read(at, 2 * FIRST);
    const found = nextFrame(bytes, rate, FIRST, at + bytes.length === file.size);
    if (found >= 0) return at + found;
    if (rate === null) return -1;
  }
  return -1;
}

async function pastTags(file: Bytes): Promise<number> {
  let at = 0;
  for (;;) {
    const tag = await file.read(at, 10);
    if (tag.length < 10 || ascii(tag, 0, 3) !== "ID3") return at;
    at += 10 + ((tag[6] << 21) | (tag[7] << 14) | (tag[8] << 7) | tag[9]);
  }
}

function delayOf(bytes: Uint8Array, { side }: Frame): number | null {
  const at = 4 + side;
  if (!["Xing", "Info"].includes(ascii(bytes, at, 4))) return null;
  const fields = INFO_FIELDS.filter((_, bit) => bytes[at + 7] & (1 << bit));
  const encoder = at + 8 + fields.reduce((sum, size) => sum + size, 0);
  if (!/^L(AME|avf|avc)/.test(ascii(bytes, encoder, 4))) return 0;
  return ((bytes[encoder + 21] << 4) | (bytes[encoder + 22] >> 4)) + DECODER_DELAY;
}

const between = (from: number, to: number) => async (file: Bytes) =>
  (await file.read(from, to - from)).slice().buffer;

async function* cut(file: Bytes): AsyncGenerator<Piece> {
  let at = await resync(file, await pastTags(file), null);
  if (at < 0) return;
  const head = await file.read(at, 4096);
  const first = frameAt(head, 0)!;
  const { rate } = first;
  const length = first.samples / rate;
  const delay = delayOf(head, first);
  let time = 0;
  if (delay !== null) {
    at += first.size;
    time = -delay / rate;
  }
  let before: number[] = [];
  while (at >= 0 && at < file.size) {
    const begun = at;
    const from = before[0] ?? begun;
    const bytes = await file.read(from, MOST_BYTES);
    const starts = [...before];
    const most = before.length + Math.ceil((PIECE + LAST) / length);
    let end = begun - from;
    while (starts.length < most) {
      const frame = frameAt(bytes, end);
      if (!frame || frame.rate !== rate || end + frame.size > bytes.length) break;
      starts.push(from + end);
      end += frame.size;
    }
    const goesOn = starts.length === most;
    if (goesOn) {
      starts.length = before.length + Math.ceil(PIECE / length) + 1;
      end = starts.pop()! - from;
    }
    const lead = before.length * length;
    const seconds = starts.length * length - lead;
    if (seconds > 0) yield { at: time - lead, lead, rate, content: between(from, from + end) };
    time += seconds;
    const stop = from + end;
    if (goesOn) {
      before = starts.slice(-LEADS);
      at = stop;
    } else {
      before = [];
      at = await resync(file, stop + 1, rate);
      if (at >= 0 && seconds > 0) time += ((at - stop) * seconds) / (stop - begun);
    }
  }
}

/** The MP3 container, which is none: frames, after the tags a file may start with. */
export const mp3: Container = {
  opens: (head) => ascii(head, 0, 3) === "ID3" || nextFrame(head) >= 0,
  cut,
};
