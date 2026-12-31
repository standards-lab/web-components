import { Bytes, type Piece } from "./pieces.ts";
import { Spectra } from "./spectra.ts";
/** The level of a stretch that isn't known: not read yet, or not to be had. */
export declare const UNKNOWN = -1;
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
export declare class Shape {
    #private;
    /** The seconds read so far. */
    seconds: number;
    /** Whether the reading has ended, at the recording's end or where no more could be had. */
    whole: boolean;
    /** The pieces read so far, in order. */
    readonly stretches: Stretch[];
    /** The tones of what was read. */
    readonly spectra: Spectra;
    /** Whether any of it shows: some was read, and its height is settled. */
    get known(): boolean;
    /** How many times as loud it is drawn, by its loud places: 0 until its height is settled. */
    get lift(): number;
    /** Whether it shows at a time, or a quarter second from it. */
    knows(time: number): boolean;
    /**
     * Where the sound goes on after the damage at `place`, or that starts up to `ahead` seconds after
     * it: null where nothing past any was read.
     */
    past(place: number, ahead: number): number | null;
    /** Adds a piece's samples, a channel each, from the time `at`, leaving out the first `lead`. */
    add(channels: readonly Float32Array[], piece: Piece): void;
    /** Sets the height by the loud places read so far, so a quiet recording is lifted. */
    settle(): void;
    /** How loud it is between two times, 0 to 1, or `UNKNOWN`. */
    level(from: number, to: number): number;
    /** The level of each of `count` equal parts of a recording `length` seconds long. */
    levels(count: number, length: number): Float32Array;
}
/** A piece's samples, a channel each, or null for one that the browser can't decode. */
export declare function samplesOf(piece: Piece, file: Bytes): Promise<Float32Array[] | null>;
/**
 * Reads a sound's file into its shape, calling `learned` after each piece and at the end, when the
 * shape is whole. A file whose shape can't be had leaves it unknown. Once the signal aborts, the
 * reading ends after the piece in hand and says nothing more.
 */
export declare function readShape(blob: Blob, shape: Shape, signal: AbortSignal, learned: () => void): Promise<void>;
