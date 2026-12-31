// What an Ogg file's sound is coded in, Vorbis or Opus: the packets its stream starts with, and how
// many samples a packet gives, which places a page's first sample. The artifact viewer's own, and
// no part of the package's interface.
// See docs/internals.md

import { ascii } from "./pieces.ts";

/** One stream's coding, as its first packets tell it. */
export interface Codec {
  /** The samples in a second. */
  rate: number;
  /** How many channels it has. */
  channels: number;
  /** The samples that its pages count before the recording's first. */
  delay: number;
  /** The packets that a decoder must be given first, a list for each page. */
  heads: Uint8Array[][];
  /** A sound packet's own measure, by its first two bytes, or null for one that isn't sound. */
  measure(packet: Uint8Array): number | null;
  /** The samples that a packet gives after one of the measure `before`, or after none. */
  samples(before: number | null, measure: number): number;
}

/** A coding the viewer can cut in an Ogg file. */
export interface Coding {
  /** How many packets come before the sound. */
  heads: number;
  /** Whether a stream whose first packet this is has it. */
  opens(packet: Uint8Array): boolean;
  /** Reads those packets, the second of which, its comments, is empty here. */
  read(heads: readonly Uint8Array[]): Codec | null;
}

const text = (value: string) => Uint8Array.from(value, (letter) => letter.charCodeAt(0));

const VORBIS_IDENT = 30;
const VORBIS_COMMENTS = text("\x03vorbis\0\0\0\0\0\0\0\0\x01");
const MODE_BITS = 41;
const MOST_MODES = 64;
const LEAST_SETUP_BITS = 97;

function modesOf(setup: Uint8Array): number[] {
  let left = setup.length * 8;
  const take = (count: number) => {
    let value = 0;
    for (let i = 0; i < count; i++) {
      left--;
      value = value * 2 + ((setup[left >> 3] >> (left & 7)) & 1);
    }
    return value;
  };
  while (left > LEAST_SETUP_BITS && !take(1));
  const long: number[] = [];
  let modes: number[] = [];
  while (left >= LEAST_SETUP_BITS && long.length < MOST_MODES) {
    if (take(8) >= MOST_MODES || take(MODE_BITS - 9) !== 0) break;
    long.unshift(take(1));
    const kept = left;
    if (take(6) + 1 === long.length) modes = [...long];
    left = kept;
  }
  return modes;
}

/** Vorbis: a packet gives a quarter of its block and of the one before, so the first gives none. */
export const vorbis: Coding = {
  heads: 3,
  opens: (packet) => ascii(packet, 0, 7) === "\x01vorbis" && packet.length >= VORBIS_IDENT,
  read([ident, , setup]) {
    const modes = modesOf(setup);
    if (!modes.length || ascii(setup, 0, 7) !== "\x05vorbis") return null;
    const blocks = [1 << (ident[28] & 15), 1 << (ident[28] >> 4)];
    const mask = 2 ** (32 - Math.clz32(modes.length - 1)) - 1;
    return {
      rate: new DataView(ident.buffer, ident.byteOffset).getUint32(12, true),
      channels: ident[11],
      delay: 0,
      heads: [[ident], [VORBIS_COMMENTS, setup]],
      measure: ([first]) => {
        const mode = modes[(first >> 1) & mask];
        return first & 1 || mode === undefined ? null : blocks[mode];
      },
      samples: (before, block) => (before === null ? 0 : (before + block) / 4),
    };
  },
};

const OPUS_IDENT = 19;
const OPUS_RATE = 48_000;
const OPUS_COMMENTS = text("OpusTags\0\0\0\0\0\0\0\0");
const SPEECH = [480, 960, 1920, 2880];
const MIXED = [480, 960];
const MUSIC = [120, 240, 480, 960];

function opusFrame(toc: number): number {
  const config = toc >> 3;
  if (config < 12) return SPEECH[config & 3];
  return config < 16 ? MIXED[config & 1] : MUSIC[config & 3];
}

/** Opus: a packet's first byte tells its frames' length, and its first two how many it has. */
export const opus: Coding = {
  heads: 2,
  opens: (packet) => ascii(packet, 0, 8) === "OpusHead" && packet.length >= OPUS_IDENT,
  read: ([ident]) => ({
    rate: OPUS_RATE,
    channels: ident[9],
    delay: ident[10] | (ident[11] << 8),
    heads: [[ident], [OPUS_COMMENTS]],
    measure: ([toc, count]) => {
      const code = toc & 3;
      if (code === 3 && count === undefined) return null;
      return opusFrame(toc) * (code === 3 ? count & 63 : Math.min(code, 1) + 1);
    },
    samples: (_, length) => length,
  }),
};
