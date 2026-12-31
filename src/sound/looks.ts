// The pictures of a sound, each a function of the canvas, its size, the place heard, what is known
// of the recording, and the inks: the wave that passes a line, the whole recording under a moving
// line, and the slider's track. One place always has one picture. The artifact viewer's own, and no
// part of the package's interface.
// See docs/internals.md

import { type Shape, UNKNOWN } from "./shape.ts";

/** A canvas's size, in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/** What is known of a recording: its shape, and its length in seconds, 0 until that is known. */
export interface Known {
  shape: Shape;
  length: number;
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

/** A picture of the sound at `place`, in seconds, drawn on a cleared canvas. */
export type Look = (
  context: CanvasRenderingContext2D,
  size: Size,
  place: number,
  known: Known,
  inks: Inks,
) => void;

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

/** The wave: the recording passes a line in the middle, what was heard at its left. */
export const wave: Look = (context, { width, height }, place, { shape, length }, inks) => {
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

/** The whole recording, standing still, and only the line moves: the picture with less motion. */
export const whole: Look = (context, { width, height }, place, known, inks) => {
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

/** The slider's track, in the shape of the whole recording, its thumb an upright between gaps. */
export const track: Look = (context, size, place, known, inks) => {
  const { width, height } = size;
  row(context, size, place, known, inks, 3, 1.65);
  const at = Math.round(shareOf(place, known.length) * (width - THUMB));
  context.clearRect(at - GAP, 0, THUMB + 2 * GAP, height);
  context.beginPath();
  context.roundRect(at, 1, THUMB, height - 2, THUMB / 2);
  context.fillStyle = inks.heard;
  context.fill();
};
