// A sound's file cut into pieces of some ten seconds, each to be decoded by itself, so an hour is
// never held whole: what a piece is, what a container's module gives, and the bytes it reads from.
// The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md
/** The seconds of sound a piece holds. */
export const PIECE = 10;
const READ = 1024 * 1024;
/** A Blob's bytes, read a window at a time, until the signal says to stop. */
export class Bytes {
    /** The Blob's size, in bytes. */
    size;
    #blob;
    #signal;
    #window;
    #held = new Uint8Array();
    #from = 0;
    constructor(blob, signal, window = READ) {
        this.size = blob.size;
        this.#blob = blob;
        this.#signal = signal;
        this.#window = window;
    }
    /** Another reader of the same bytes, for a place apart, `window` of them at a time. */
    apart(window) {
        return new Bytes(this.#blob, this.#signal, window);
    }
    /** The `length` bytes from `from`, fewer at the Blob's end; it throws once the signal aborts. */
    async read(from, length) {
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
export function ascii(bytes, at, length) {
    return String.fromCharCode(...bytes.subarray(at, at + length));
}
/** The runs of bytes given, one after another. */
export function joined(parts) {
    const bytes = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
    }
    return bytes;
}
