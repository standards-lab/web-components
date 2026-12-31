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
/** Vorbis: a packet gives a quarter of its block and of the one before, so the first gives none. */
export declare const vorbis: Coding;
/** Opus: a packet's first byte tells its frames' length, and its first two how many it has. */
export declare const opus: Coding;
