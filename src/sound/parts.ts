// A sound's pieces made of its container's own parts, an Ogg page or a frame each: a run of parts
// that follow one another is cut into pieces of some ten seconds, each led by the last parts before
// it. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

import { type Piece, PIECE } from "./pieces.ts";

const LAST = 1;
const MOST_SAMPLES = 16 * 1024 * 1024;
const MOST_BYTES = 8 * 1024 * 1024;

/** What the parts of one sound have in common. */
export interface Stream {
  /** The samples in a second. */
  rate: number;
  /** How many channels it has. */
  channels: number;
  /** The seconds that prepare the decoder for a piece: 0 where each part decodes by itself. */
  lead: number;
  /** How to read a run of its parts as one complete stream. */
  content(parts: readonly Part[]): Piece["content"];
}

/** A stretch of the file's bytes that holds whole, coded sound. */
export interface Part {
  stream: Stream;
  /** Its first byte's place in the file. */
  from: number;
  /** The place past its last byte. */
  to: number;
  /** The time of the first sample when the decoder starts at it, or null where it can't. */
  at: number | null;
  /** The time its last sample ends. */
  ends: number;
  /** The seconds of sound the decoder makes of it, whatever its times say. */
  seconds: number;
  /** Whether it goes on from the part before; the first of a run doesn't, and has an `at`. */
  follows: boolean;
}

const secondsOf = (parts: readonly Part[]) => parts.reduce((sum, { seconds }) => sum + seconds, 0);

function pieceOf(parts: readonly Part[], leads: number): Piece {
  const { stream, at: start } = parts[0];
  const at = start!;
  const lead = leads ? Math.max(0, parts[leads - 1].ends - at) : 0;
  return { at, lead, rate: stream.rate, content: stream.content(parts) };
}

function leadsAt(run: readonly Part[], cut: number): number {
  const { lead } = run[0].stream;
  let from = cut;
  let seconds = 0;
  while (from > 0 && (seconds < lead || (from < cut && run[from].at === null)))
    seconds += run[--from].seconds;
  return from;
}

/** The pieces of a container's parts, in order; a run's last second joins the piece before. */
export async function* gathered(parts: AsyncIterable<Part>): AsyncGenerator<Piece> {
  let run: Part[] = [];
  let leads = 0;
  let seconds = 0;
  let bytes = 0;
  for await (const part of parts) {
    if (!part.follows && run.length) {
      yield pieceOf(run, leads);
      run = [];
      leads = seconds = bytes = 0;
    }
    run.push(part);
    seconds += part.seconds;
    bytes += part.to - part.from;
    const { rate, channels } = part.stream;
    const most = Math.min(PIECE, MOST_SAMPLES / (rate * channels));
    if (seconds < most + LAST && bytes < MOST_BYTES) continue;
    let cut = leads;
    let taken = 0;
    while (cut < run.length - 1 && taken < most) taken += run[cut++].seconds;
    if (cut === leads) continue;
    yield pieceOf(run.slice(0, cut), leads);
    const from = leadsAt(run, cut);
    leads = cut - from;
    run = run.slice(from);
    const rest = run.slice(leads);
    seconds = secondsOf(rest);
    bytes = rest.reduce((sum, { from, to }) => sum + to - from, 0);
  }
  if (run.length) yield pieceOf(run, leads);
}
