import type { Bytes } from "./pieces.ts";
import { type Stretch } from "./shape.ts";
/** The samples round one place at a time. */
export declare class Near {
    #private;
    /** `stretches` may still grow; `arrived` is called when more samples are to hand. */
    constructor(file: Bytes, stretches: readonly Stretch[], arrived: () => void);
    /**
     * Whether the samples round the place are to hand, for the two below to show; where not, it reads
     * them.
     */
    ready(place: number): boolean;
    /**
     * How strong each of `count` bands of tones is at the place, 0 to 1, with the recording's lift,
     * and smoothed: quick to rise and slow to fall, by the half second before it.
     */
    tones(count: number, lift: number): Float32Array;
    /**
     * The movement of the air at the place, `seconds` of it, in the louder channel, from where it
     * passes zero upwards, so a steady tone stands still.
     */
    movement(seconds: number): Float32Array;
}
