import { type Piece } from "./pieces.ts";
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
/** The pieces of a container's parts, in order; a run's last second joins the piece before. */
export declare function gathered(parts: AsyncIterable<Part>): AsyncGenerator<Piece>;
