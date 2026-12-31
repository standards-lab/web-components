// A sound's file cut into pieces of some ten seconds, each to be decoded by itself, so an hour is
// never held whole: what a piece is, what a container's module gives, and the bytes it reads from.
// The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md

/** The seconds of sound a piece holds. */
export const PIECE = 10;

const READ = 1024 * 1024;

/** A piece of a sound: where it stands in the recording, and how to get its content. */
export interface Piece {
  /** The time of its first sample, in seconds from the recording's start. */
  at: number;
  /** The seconds at its start that only prepare the decoder, and belong to the piece before. */
  lead: number;
  /** The samples in a second. */
  rate: number;
  /**
   * Reads its content from the file, at any time and as often as asked: a complete stream for the
   * browser to decode, or the samples themselves, a channel each. A piece holds none of it.
   */
  content(file: Bytes): Promise<ArrayBuffer | Float32Array[]>;
}

/** A container the viewer can cut: one module each. */
export interface Container {
  /** Whether a file that starts with these bytes is one. */
  opens(head: Uint8Array): boolean;
  /** Its pieces in order, ending early where no more can be told apart. */
  cut(file: Bytes): AsyncGenerator<Piece>;
}

/** A Blob's bytes, read a window at a time, until the signal says to stop. */
export class Bytes {
  /** The Blob's size, in bytes. */
  readonly size: number;
  #blob: Blob;
  #signal: AbortSignal;
  #window: number;
  #held = new Uint8Array();
  #from = 0;

  constructor(blob: Blob, signal: AbortSignal, window = READ) {
    this.size = blob.size;
    this.#blob = blob;
    this.#signal = signal;
    this.#window = window;
  }

  /** Another reader of the same bytes, for a place apart, `window` of them at a time. */
  apart(window: number): Bytes {
    return new Bytes(this.#blob, this.#signal, window);
  }

  /** The `length` bytes from `from`, fewer at the Blob's end; it throws once the signal aborts. */
  async read(from: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
    const end = Math.min(this.size, from + length);
    if (from < this.#from || end > this.#from + this.#held.length) {
      const window = this.#blob.slice(from, from + Math.max(length, this.#window));
      this.#held = new Uint8Array(await window.arrayBuffer());
      this.#from = from;
    }
    this.#signal.throwIfAborted();
    return this.#held.subarray(from - this.#from, Math.max(from, end) - this.#from);
  }
}

/** The text that `length` bytes spell from `at`, a character each. */
export function ascii(bytes: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + length));
}

/** The runs of bytes given, one after another. */
export function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}
