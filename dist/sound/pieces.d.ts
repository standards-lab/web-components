/** The seconds of sound a piece holds. */
export declare const PIECE = 10;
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
export declare class Bytes {
    #private;
    /** The Blob's size, in bytes. */
    readonly size: number;
    constructor(blob: Blob, signal: AbortSignal, window?: number);
    /** Another reader of the same bytes, for a place apart, `window` of them at a time. */
    apart(window: number): Bytes;
    /** The `length` bytes from `from`, fewer at the Blob's end; it throws once the signal aborts. */
    read(from: number, length: number): Promise<Uint8Array<ArrayBuffer>>;
}
/** The text that `length` bytes spell from `at`, a character each. */
export declare function ascii(bytes: Uint8Array, at: number, length: number): string;
/** The runs of bytes given, one after another. */
export declare function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer>;
