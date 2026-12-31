// A WAV file's pieces: its samples as they are, integers of 8, 16, 24, or 32 bits or floats of 32.
// Any other gives none. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { ascii, type Bytes, type Container, type Piece, PIECE } from "./pieces.ts";

const MOST_SAMPLES = 1024 * 1024;
const HEAD = 64;
const INTEGERS = 1;
const FLOATS = 3;
const EXTENSIBLE = 0xfffe;

interface Format {
  coding: number;
  channels: number;
  rate: number;
  frame: number;
  bits: number;
}

function formatOf(chunk: DataView): Format {
  const coding = chunk.getUint16(0, true);
  return {
    coding: coding === EXTENSIBLE && chunk.byteLength >= 26 ? chunk.getUint16(24, true) : coding,
    channels: chunk.getUint16(2, true),
    rate: chunk.getUint32(4, true),
    frame: chunk.getUint16(12, true),
    bits: chunk.getUint16(14, true),
  };
}

function wide(bytes: Uint8Array): Int32Array {
  const numbers = new Int32Array(bytes.length / 3);
  for (let i = 0, at = 0; i < numbers.length; i++, at += 3)
    numbers[i] = (bytes[at] << 8) | (bytes[at + 1] << 16) | (bytes[at + 2] << 24);
  return numbers;
}

type Numbers = Uint8Array | Int16Array | Int32Array | Float32Array;

const hasNumbers = ({ coding, bits }: Format) =>
  coding === FLOATS ? bits === 32 : coding === INTEGERS && [8, 16, 24, 32].includes(bits);

function numbersOf(bytes: Uint8Array<ArrayBuffer>, { coding, bits }: Format): Numbers {
  const aligned = () => bytes.slice().buffer;
  if (coding === FLOATS) return new Float32Array(aligned());
  switch (bits) {
    case 8:
      return bytes;
    case 16:
      return new Int16Array(aligned());
    case 24:
      return wide(bytes);
    default:
      return new Int32Array(aligned());
  }
}

function scaleOf(numbers: Numbers): { middle: number; full: number } {
  if (numbers instanceof Uint8Array) return { middle: 128, full: 128 };
  if (numbers instanceof Int16Array) return { middle: 0, full: 2 ** 15 };
  if (numbers instanceof Int32Array) return { middle: 0, full: 2 ** 31 };
  return { middle: 0, full: 1 };
}

function samplesOf(numbers: Numbers, channels: number): Float32Array[] {
  const { middle, full } = scaleOf(numbers);
  const length = numbers.length / channels;
  return Array.from({ length: channels }, (_, channel) => {
    const samples = new Float32Array(length);
    for (let i = 0; i < length; i++) samples[i] = (numbers[i * channels + channel] - middle) / full;
    return samples;
  });
}

const between = (from: number, length: number, format: Format) => async (file: Bytes) =>
  samplesOf(numbersOf(await file.read(from, length), format), format.channels);

async function* cut(file: Bytes): AsyncGenerator<Piece> {
  let format: Format | null = null;
  let at = 12;
  let left = 0;
  while (left === 0) {
    const chunk = await file.read(at, HEAD);
    if (chunk.length < 9) return;
    const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    const kind = ascii(chunk, 0, 4);
    const size = view.getUint32(4, true);
    at += 8;
    if (kind === "data") {
      left = Math.min(size || file.size, file.size - at);
    } else {
      if (kind === "fmt " && chunk.length >= 24)
        format = formatOf(new DataView(chunk.buffer, chunk.byteOffset + 8, chunk.length - 8));
      at += size + (size % 2);
    }
  }
  if (!format || !hasNumbers(format)) return;
  const { rate, channels, frame, bits } = format;
  if (!rate || !channels || frame !== (channels * bits) / 8) return;
  const step = Math.max(1, Math.min(PIECE * rate, Math.floor(MOST_SAMPLES / channels)));
  const frames = Math.floor(left / frame);
  for (let done = 0; done < frames; done += step) {
    const length = Math.min(step, frames - done);
    const content = between(at + done * frame, length * frame, format);
    yield { at: done / rate, lead: 0, rate, content };
  }
}

/** The WAV container. */
export const wav: Container = {
  opens: (head) => ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WAVE",
  cut,
};
