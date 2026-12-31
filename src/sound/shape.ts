// The shape of a recording: how loud each hundredth of a second is, read from the sound's file a
// piece at a time. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { flac } from "./flac.ts";
import { mp3 } from "./mp3.ts";
import { mp4 } from "./mp4.ts";
import { ogg } from "./ogg.ts";
import { Bytes, type Container, type Piece } from "./pieces.ts";
import { Spectra } from "./spectra.ts";
import { wav } from "./wav.ts";

/** The level of a stretch that isn't known: not read yet, or not to be had. */
export const UNKNOWN = -1;

const CONTAINERS: readonly Container[] = [wav, ogg, flac, mp4, mp3];

const RATE = 100;
const LONGEST = 12 * 60 * 60;
const SETTLES = 10 * 60;
const MOST_FAILED = 10;
const HEAD = 64 * 1024;

const SILENT = 1;
const FULL = 255;
const LOUD = 0.99;
const MOST_GAIN = 8;

const NEARLY = 0.25;
const GAP = 0.01;

const loudnessOf = (level: number) => ((level - SILENT) / (FULL - SILENT)) ** 2;

/** Where a piece that was read stands: its times in seconds, without what only led to it. */
export interface Stretch {
  from: number;
  to: number;
  piece: Piece;
}

/**
 * How loud a recording is, a byte for each hundredth of a second: nothing until it is read, 1 for
 * silence, and 255 for the loudest a sample can be, by the root, so quiet ones keep their detail.
 */
export class Shape {
  /** The seconds read so far. */
  seconds = 0;
  /** Whether the reading has ended, at the recording's end or where no more could be had. */
  whole = false;
  /** The pieces read so far, in order. */
  readonly stretches: Stretch[] = [];
  /** The tones of what was read. */
  readonly spectra = new Spectra();
  #loudest = new Uint8Array(RATE * 60);
  #gain = 0;
  #levels = new Map<string, Float32Array>();

  /** Whether any of it shows: some was read, and its height is settled. */
  get known(): boolean {
    return this.#gain > 0;
  }

  /** How many times as loud it is drawn, by its loud places: 0 until its height is settled. */
  get lift(): number {
    return this.#gain;
  }

  /** Whether it shows at a time, or a quarter second from it. */
  knows(time: number): boolean {
    return this.level(time - NEARLY, time + NEARLY) !== UNKNOWN;
  }

  /**
   * Where the sound goes on after the damage at `place`, or that starts up to `ahead` seconds after
   * it: null where nothing past any was read.
   */
  past(place: number, ahead: number): number | null {
    let known = 0;
    for (const { from, to } of this.stretches) {
      if (from > known + GAP && from > place) return known <= place + ahead ? from : null;
      known = Math.max(known, to);
    }
    return null;
  }

  /** Adds a piece's samples, a channel each, from the time `at`, leaving out the first `lead`. */
  add(channels: readonly Float32Array[], piece: Piece): void {
    const { at, lead, rate } = piece;
    const [{ length }] = channels;
    const end = Math.min(LONGEST, at + length / rate);
    const last = Math.ceil(end * RATE);
    this.#grow(last);
    for (let i = Math.max(0, Math.floor((at + lead) * RATE)); i < last; i++) {
      const from = Math.max(Math.round(lead * rate), Math.ceil((i / RATE - at) * rate));
      const to = Math.min(length, Math.ceil(((i + 1) / RATE - at) * rate));
      let loudest = 0;
      for (const samples of channels) {
        for (let k = from; k < to; k++) {
          const sample = Math.abs(samples[k]);
          if (sample > loudest) loudest = sample;
        }
      }
      const level = SILENT + Math.round(Math.sqrt(Math.min(1, loudest)) * (FULL - SILENT));
      if (to > from && level > this.#loudest[i]) this.#loudest[i] = level;
    }
    this.seconds = Math.max(this.seconds, end);
    this.stretches.push({ from: at + lead, to: end, piece });
  }

  /** Sets the height by the loud places read so far, so a quiet recording is lifted. */
  settle(): void {
    const counts = new Uint32Array(FULL + 1);
    for (const level of this.#loudest) counts[level]++;
    const sounding = counts.subarray(SILENT + 1).reduce((sum, count) => sum + count, 0);
    let loud = FULL;
    for (let above = 0; loud > SILENT + 1; loud--) {
      above += counts[loud];
      if (above > sounding * (1 - LOUD)) break;
    }
    const read = sounding + counts[SILENT] > 0;
    this.#gain = read ? Math.min(MOST_GAIN, 1 / loudnessOf(loud)) : 0;
    this.#levels.clear();
  }

  /** How loud it is between two times, 0 to 1, or `UNKNOWN`. */
  level(from: number, to: number): number {
    if (!this.known || to <= from) return UNKNOWN;
    const first = Math.max(0, Math.floor(from * RATE));
    const last = Math.min(this.#loudest.length, Math.max(first + 1, Math.ceil(to * RATE)));
    let loudest = 0;
    for (let i = first; i < last; i++) {
      if (this.#loudest[i] > loudest) loudest = this.#loudest[i];
    }
    if (loudest === 0) return UNKNOWN;
    return Math.min(1, loudnessOf(loudest) * this.#gain);
  }

  /** The level of each of `count` equal parts of a recording `length` seconds long. */
  levels(count: number, length: number): Float32Array {
    const key = `${count} ${length} ${this.seconds}`;
    let levels = this.#levels.get(key);
    if (!levels) {
      const part = length / count;
      levels = Float32Array.from({ length: count }, (_, i) => this.level(i * part, (i + 1) * part));
      if (this.#levels.size > 1) this.#levels.clear();
      this.#levels.set(key, levels);
    }
    return levels;
  }

  #grow(length: number): void {
    if (length <= this.#loudest.length) return;
    const grown = new Uint8Array(
      Math.min(LONGEST * RATE, Math.max(length, 2 * this.#loudest.length)),
    );
    grown.set(this.#loudest);
    this.#loudest = grown;
  }
}

async function decoded(piece: Piece, content: ArrayBuffer): Promise<Float32Array[]> {
  const sound = await new OfflineAudioContext(1, 1, piece.rate).decodeAudioData(content);
  return Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
}

/** A piece's samples, a channel each, or null for one that the browser can't decode. */
export async function samplesOf(piece: Piece, file: Bytes): Promise<Float32Array[] | null> {
  const content = await piece.content(file);
  if (Array.isArray(content)) return content;
  return decoded(piece, content).catch(() => null);
}

async function readPieces(file: Bytes, shape: Shape, learned: () => void): Promise<void> {
  const head = await file.read(0, HEAD);
  const container = CONTAINERS.find(({ opens }) => opens(head));
  if (!container) return;
  let failed = 0;
  for await (const piece of container.cut(file)) {
    const samples = await samplesOf(piece, file);
    failed = samples ? 0 : failed + 1;
    if (samples) {
      await shape.spectra.add(samples, piece);
      shape.add(samples, piece);
    }
    if (failed === MOST_FAILED || shape.seconds >= LONGEST) return;
    if (!shape.known && shape.seconds >= SETTLES) shape.settle();
    learned();
  }
}

/**
 * Reads a sound's file into its shape, calling `learned` after each piece and at the end, when the
 * shape is whole. A file whose shape can't be had leaves it unknown. Once the signal aborts, the
 * reading ends after the piece in hand and says nothing more.
 */
export async function readShape(
  blob: Blob,
  shape: Shape,
  signal: AbortSignal,
  learned: () => void,
): Promise<void> {
  const tell = () => {
    signal.throwIfAborted();
    learned();
  };
  await readPieces(new Bytes(blob, signal), shape, tell).catch(() => undefined);
  if (signal.aborted) return;
  shape.settle();
  shape.whole = true;
  learned();
}
