// The pictures of a sound, each a function of the canvas, its size, the place heard, what is known
// of the recording, and the inks: the five looks, the whole recording under a moving line for less
// motion, and the slider's track. One place always has one picture. The artifact viewer's own, and
// no part of the package's interface.
// See docs/internals.md

import type { SoundLook } from "./choice.ts";
import type { Near } from "./near.ts";
import { type Shape, UNKNOWN } from "./shape.ts";
import { liftOf } from "./spectrum.ts";

/** A canvas's size, in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/** What is known of a recording. */
export interface Known {
  shape: Shape;
  /** Its length in seconds, 0 until that is known. */
  length: number;
  /** The samples round the place heard. */
  near: Near;
}

/** The colors a picture is drawn in, and how strong the ones ahead and behind stay at its edges. */
export interface Inks {
  /** What was heard. */
  heard: string;
  /** What comes. */
  ahead: string;
  /** The line at the place heard. */
  line: string;
  /** The strength at the wave's edges, 0 to 1. */
  edge: number;
}

/** Draws a picture of the sound at `place`, in seconds, on a cleared canvas. */
type Draw = (
  context: CanvasRenderingContext2D,
  size: Size,
  place: number,
  known: Known,
  inks: Inks,
) => void;

/** A picture of a sound. */
export interface Look {
  draw: Draw;
  /** Whether it needs the samples round the place to hand. */
  near?: boolean;
  /** Where it differs between two places, for one that is otherwise the same picture. */
  crossed?(size: Size, from: number, to: number, length: number): { left: number; right: number };
}

const BAR = 0.035;
const NARROW = 450;
const pitchOf = (width: number) => (width < NARROW ? 5 : 6);

const shareOf = (place: number, length: number) => (length ? Math.min(1, place / length) : 0);

const FLAT = 2;
const LINE = 2;

function mark(
  context: CanvasRenderingContext2D,
  level: number,
  left: number,
  middle: number,
  pitch: number,
  thick: number,
  tall: number,
): void {
  if (level === UNKNOWN) {
    context.rect(left, middle - FLAT / 2, pitch, FLAT);
    return;
  }
  const height = Math.max(thick, level * tall);
  context.roundRect(left, middle - height / 2, thick, height, thick / 2);
}

function faded(context: CanvasRenderingContext2D, width: number, ink: string, edge: number) {
  const gradient = context.createLinearGradient(0, 0, width, 0);
  const pale = `color-mix(in srgb, ${ink} ${edge * 100}%, transparent)`;
  gradient.addColorStop(0, pale);
  gradient.addColorStop(0.5, ink);
  gradient.addColorStop(1, pale);
  return gradient;
}

const wave: Draw = (context, { width, height }, place, { shape, length }, inks) => {
  const pitch = pitchOf(width);
  const middle = Math.round(width / 2);
  const level = Math.round(height / 2);
  const tall = Math.min(height * 0.72, 300);
  const reach = Math.ceil(middle / pitch) + 1;
  const now = Math.floor(place / BAR);
  const first = Math.max(0, now - reach);
  const last = Math.min(Math.ceil((length || shape.seconds) / BAR), now + reach);
  const bars = (from: number, to: number, ink: string) => {
    context.beginPath();
    for (let i = from; i < to; i++) {
      const left = middle + (i - place / BAR) * pitch;
      mark(context, shape.level(i * BAR, (i + 1) * BAR), left, level, pitch, pitch * 0.6, tall);
    }
    context.fillStyle = faded(context, width, ink, inks.edge);
    context.fill();
  };
  bars(first, Math.min(now, last), inks.heard);
  bars(Math.max(first, now), last, inks.ahead);
  context.fillStyle = inks.line;
  context.fillRect(middle - LINE / 2, level - tall / 2 - 8, LINE, tall + 16);
};

const drawFlat = (context: CanvasRenderingContext2D, { width, height }: Size, { ahead }: Inks) => {
  context.fillStyle = ahead;
  context.fillRect(0, Math.round(height / 2) - FLAT / 2, width, FLAT);
};

const ofSamples =
  (draw: Draw): Draw =>
  (context, size, place, known, inks) => {
    if (known.shape.knows(place)) draw(context, size, place, known, inks);
    else drawFlat(context, size, inks);
  };

const bars = ofSamples((context, { width, height }, _place, { near, shape }, inks) => {
  const count = width < NARROW ? 28 : 48;
  const across = Math.min(width * 0.86, 860);
  const pitch = across / count;
  const left = (width - across) / 2;
  const tall = Math.min(height * 0.7, 320);
  const foot = height / 2 + tall / 2;
  context.beginPath();
  near.tones(count, liftOf(shape.lift)).forEach((strength, i) => {
    const bar = Math.max(3, strength * tall);
    const round = Math.min(4, pitch * 0.3);
    context.roundRect(left + i * pitch, foot - bar, pitch * 0.68, bar, round);
  });
  context.fillStyle = inks.heard;
  context.fill();
  context.fillStyle = inks.ahead;
  context.fillRect(left, foot + 5, across - pitch * 0.32, 1);
});

const SPOKES = 72;
const SPOKE = 4.4;
const LOW = 8;

const ring = ofSamples((context, { width, height }, _place, { near, shape }, inks) => {
  const side = Math.min(width, height);
  const strengths = near.tones(SPOKES / 2, liftOf(shape.lift));
  const low = strengths.subarray(0, LOW).reduce((sum, strength) => sum + strength, 0) / LOW;
  const radius = side * 0.2 * (1 + 0.12 * low);
  context.save();
  context.translate(width / 2, height / 2);
  context.beginPath();
  context.arc(0, 0, Math.max(0, radius - 6), 0, 2 * Math.PI);
  context.strokeStyle = inks.ahead;
  context.lineWidth = 2;
  context.stroke();
  context.beginPath();
  context.rotate(Math.PI);
  for (let i = 0; i < SPOKES; i++) {
    const strength = strengths[i < SPOKES / 2 ? i : SPOKES - 1 - i];
    context.roundRect(-SPOKE / 2, radius, SPOKE, 3 + strength * side * 0.21, SPOKE / 2);
    context.rotate((2 * Math.PI) / SPOKES);
  }
  context.fillStyle = inks.heard;
  context.fill();
  context.restore();
});

const AIR = 800 / 22050;
const AIR_LEVEL = 0.85;

const line = ofSamples((context, { width, height }, _place, { near, shape }, inks) => {
  const samples = near.movement(AIR);
  const tall = Math.min(height * 0.42, 170);
  const last = samples.length - 1;
  context.beginPath();
  samples.forEach((sample, i) => {
    const level = Math.max(-1, Math.min(1, sample * shape.lift * AIR_LEVEL));
    const eased = Math.sqrt(Math.sin((Math.PI * i) / last));
    context.lineTo((i / last) * width, height / 2 - level * eased * tall);
  });
  context.strokeStyle = inks.heard;
  context.lineWidth = 2.5;
  context.lineJoin = "round";
  context.stroke();
});

const SIDE = 14;
const HEAD = 18;
const PAST_LINE = 4;
const PALE = 0.5;

const acrossOf =
  ({ width }: Size, length: number) =>
  (time: number) =>
    SIDE + shareOf(time, length) * (width - 2 * SIDE);

const spectrogram: Draw = (context, size, place, { shape, length }, inks) => {
  if (!shape.known || !length) {
    drawFlat(context, size, inks);
    return;
  }
  const box = { width: size.width - 2 * SIDE, height: size.height - 2 * HEAD };
  const at = acrossOf(size, length);
  const { canvas, seconds } = shape.spectra.picture(inks.heard, liftOf(shape.lift));
  const across = (seconds / length) * box.width;
  for (const [from, to, strength] of [
    [SIDE, at(place), 1],
    [at(place), at(shape.seconds), PALE],
  ]) {
    context.save();
    context.beginPath();
    context.rect(from, HEAD, Math.max(0, to - from), box.height);
    context.clip();
    context.globalAlpha = strength;
    context.drawImage(canvas, SIDE, HEAD, across, box.height);
    context.restore();
  }
  context.fillStyle = inks.ahead;
  for (const { from, to } of shape.spectra.unknown(length))
    context.fillRect(at(from), Math.round(size.height / 2) - FLAT / 2, at(to) - at(from), FLAT);
  context.fillStyle = inks.line;
  context.fillRect(at(place) - LINE / 2, HEAD - PAST_LINE, LINE, box.height + 2 * PAST_LINE);
};

const crossed = (size: Size, from: number, to: number, length: number) => {
  const at = acrossOf(size, length);
  return { left: at(Math.min(from, to)) - LINE, right: at(Math.max(from, to)) + LINE };
};

function row(
  context: CanvasRenderingContext2D,
  { width, height }: Size,
  place: number,
  { shape, length }: Known,
  { heard, ahead }: Inks,
  pitch: number,
  thick: number,
): void {
  const count = Math.max(0, Math.floor(width / pitch));
  const step = width / count;
  const levels = shape.levels(count, length);
  const past = Math.round(shareOf(place, length) * count);
  for (const [from, to, ink] of [
    [0, past, heard],
    [past, count, ahead],
  ] as const) {
    context.beginPath();
    for (let i = from; i < to; i++)
      mark(context, levels[i], i * step, Math.round(height / 2), step, thick, height * 0.92);
    context.fillStyle = ink;
    context.fill();
  }
}

const whole: Draw = (context, { width, height }, place, known, inks) => {
  const pitch = pitchOf(width);
  const inset = 3 * pitch;
  const box = { width: width - 2 * inset, height: height * 0.6 };
  context.save();
  context.translate(inset, height * 0.2);
  row(context, box, place, known, inks, pitch, pitch * 0.55);
  context.restore();
  const at = shareOf(place, known.length) * box.width;
  context.fillStyle = inks.line;
  context.fillRect(inset + at - LINE / 2, height * 0.16, LINE, height * 0.68);
};

const THUMB = 4;
const GAP = 3;

const drawTrack: Draw = (context, size, place, known, inks) => {
  const { width, height } = size;
  row(context, size, place, known, inks, 3, 1.65);
  const at = Math.round(shareOf(place, known.length) * (width - THUMB));
  context.clearRect(at - GAP, 0, THUMB + 2 * GAP, height);
  context.beginPath();
  context.roundRect(at, 1, THUMB, height - 2, THUMB / 2);
  context.fillStyle = inks.heard;
  context.fill();
};

/** The looks a person chooses from. */
export const looks: Record<SoundLook, Look> = {
  wave: { draw: wave },
  bars: { draw: bars, near: true },
  line: { draw: line, near: true },
  ring: { draw: ring, near: true },
  spectrogram: { draw: spectrogram, crossed },
};

/** With less motion, every look but the spectrogram, which is that already: the whole recording. */
export const still: Look = { draw: whole };

/** The slider's track, in the shape of the whole recording, its thumb an upright between gaps. */
export const track: Look = { draw: drawTrack };
