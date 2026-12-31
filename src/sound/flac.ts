// A FLAC file's pieces: runs of whole frames, each found by the number that its head must have and
// proved by its check. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { check, sumOf } from "./crc.ts";
import { gathered, type Part, type Stream } from "./parts.ts";
import { ascii, type Bytes, type Container, joined } from "./pieces.ts";

const HEAD_CHECK = check(8, 0x07);
const FRAME_CHECK = check(16, 0x8005);

const RATES = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000];

const INFO_AT = 8;
const INFO = 34;
const MOST_BLOCKS = 1000;
const HEAD = 16;
const MOST_FRAME = 512 * 1024;
const MOST_LOST = 4;

interface Info {
  rate: number;
  channels: number;
  most: number;
  head: Uint8Array<ArrayBuffer>;
}

interface Frame {
  number: number;
  samples: number;
  next: number;
  variable: boolean;
}

function infoOf(head: Uint8Array): Info | null {
  if (head.length < INFO_AT + INFO || ascii(head, 0, 4) !== "fLaC" || (head[4] & 127) !== 0)
    return null;
  const info = head.subarray(INFO_AT, INFO_AT + INFO);
  const rate = (info[10] << 12) | (info[11] << 4) | (info[12] >> 4);
  const channels = ((info[12] >> 1) & 7) + 1;
  const bits = (((info[12] & 1) << 4) | (info[13] >> 4)) + 1;
  const block = (info[2] << 8) | info[3];
  if (!rate || !block) return null;
  const alone = new Uint8Array(INFO_AT + INFO);
  alone.set(head.subarray(0, INFO_AT + 4));
  alone.set([128, 0, 0, INFO], 4);
  alone.set([info[10], info[11], info[12], info[13] & 0xf0], INFO_AT + 10);
  const verbatim = Math.ceil((block * channels * (bits + 1)) / 8) + 2 * HEAD;
  return { rate, channels, most: Math.min(MOST_FRAME, verbatim), head: alone };
}

function numberAt(bytes: Uint8Array, at: number): { number: number; length: number } | null {
  const first = bytes[at];
  if (first < 0x80) return { number: first, length: 1 };
  const length = Math.clz32(~(first << 24));
  if (length < 2 || length > 7) return null;
  let number = first & (0x7f >> length);
  for (let i = 1; i < length; i++) {
    if ((bytes[at + i] & 0xc0) !== 0x80) return null;
    number = number * 64 + (bytes[at + i] & 0x3f);
  }
  return { number, length };
}

function frameAt(bytes: Uint8Array, at: number, { rate, channels }: Info): Frame | null {
  if (bytes[at] !== 0xff || (bytes[at + 1] & 0xfe) !== 0xf8) return null;
  const [size, hertz] = [bytes[at + 2] >> 4, bytes[at + 2] & 15];
  const placed = bytes[at + 3] >> 4;
  if (size === 0 || hertz === 15 || placed > 10 || bytes[at + 3] & 1) return null;
  if ((placed < 8 ? placed + 1 : 2) !== channels) return null;
  if (hertz > 0 && hertz < RATES.length && RATES[hertz] !== rate) return null;
  const told = numberAt(bytes, at + 4);
  if (!told) return null;
  let end = at + 4 + told.length;
  let samples = size === 1 ? 192 : size < 6 ? 576 << (size - 2) : 256 << (size - 8);
  if (size === 6) samples = bytes[end++] + 1;
  if (size === 7) samples = ((bytes[end++] << 8) | bytes[end++]) + 1;
  if (hertz === 12) end += 1;
  if (hertz > 12) end += 2;
  if (end >= bytes.length || sumOf(HEAD_CHECK, bytes, at, end) !== bytes[end]) return null;
  const variable = (bytes[at + 1] & 1) === 1;
  const { number } = told;
  return { number, samples, next: number + (variable ? samples : 1), variable };
}

async function frameFrom(file: Bytes, from: number, info: Info, past: number): Promise<number> {
  for (let start = from; start < file.size; start += MOST_FRAME) {
    const bytes = await file.read(start, MOST_FRAME + HEAD);
    let at = bytes.indexOf(0xff);
    while (at >= 0 && at < MOST_FRAME) {
      const frame = frameAt(bytes, at, info);
      if (frame && frame.number > past) return start + at;
      at = bytes.indexOf(0xff, at + 1);
    }
  }
  return -1;
}

function endOf(
  bytes: Uint8Array,
  { next }: Frame,
  info: Info,
  past: number,
  last: boolean,
): { end: number; other: number } {
  let other = -1;
  let summed = 0;
  let sum = 0;
  const whole = (to: number) => {
    sum = sumOf(FRAME_CHECK, bytes, summed, to, sum);
    summed = to;
    return sum === 0;
  };
  for (let at = bytes.indexOf(0xff, 1); at >= 0; at = bytes.indexOf(0xff, at + 1)) {
    const frame = frameAt(bytes, at, info);
    if (!frame) continue;
    if (frame.number === next && whole(at)) return { end: at, other };
    if (other < 0 && frame.number > past) other = at;
  }
  return { end: last && whole(bytes.length) ? bytes.length : -1, other };
}

async function* partsOf(file: Bytes, info: Info, from: number): AsyncGenerator<Part> {
  const { rate, channels, head } = info;
  const stream: Stream = {
    rate,
    channels,
    lead: 0,
    content: (parts) => {
      const [start, end] = [parts[0].from, parts.at(-1)!.to];
      return async (file) => joined([head, await file.read(start, end - start)]).buffer;
    },
  };
  let at = await frameFrom(file, from, info, -1);
  let block = 0;
  let past = -1;
  let follows = false;
  let lost = 0;
  while (at >= 0 && at < file.size) {
    const bytes = await file.read(at, info.most);
    const frame = frameAt(bytes, 0, info);
    const last = at + bytes.length === file.size;
    const { end, other } = frame ? endOf(bytes, frame, info, past, last) : { end: -1, other: -1 };
    if (frame && end > 0) {
      block ||= frame.samples;
      const start = (frame.variable ? frame.number : frame.number * block) / rate;
      const seconds = frame.samples / rate;
      yield { stream, from: at, to: at + end, at: start, ends: start + seconds, seconds, follows };
      past = frame.number;
      follows = true;
      at += end;
    } else {
      lost += bytes.length;
      if (lost > MOST_LOST * file.size) return;
      follows = false;
      at = other > 0 ? at + other : await frameFrom(file, at + 1, info, past);
    }
  }
}

async function* cut(file: Bytes) {
  const info = infoOf(await file.read(0, INFO_AT + INFO));
  if (!info) return;
  let at = 4;
  for (let blocks = 0; blocks < MOST_BLOCKS; blocks++) {
    const block = await file.read(at, 4);
    if (block.length < 4) return;
    at += 4 + ((block[1] << 16) | (block[2] << 8) | block[3]);
    if (block[0] & 128) break;
  }
  yield* gathered(partsOf(file, info, at));
}

/** The FLAC container, of either numbering: by frame, or by sample where the blocks vary. */
export const flac: Container = {
  opens: (head) => ascii(head, 0, 4) === "fLaC",
  cut,
};
