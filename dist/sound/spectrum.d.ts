/** A sound's samples, one channel or two. */
export type Channels = readonly [Float32Array, Float32Array?];
/** A sound's channels as two at the most, the third and on added to them in turn. */
export declare function paired([left, right, ...rest]: readonly Float32Array[]): Channels;
/** What a recording's lift adds to a strength. */
export declare const liftOf: (gain: number) => number;
/** The transform for sounds of one rate, its tables made once. */
export declare class Spectrum {
    #private;
    /** The samples one place needs, the place in their middle. */
    readonly size: number;
    constructor(rate: number);
    /**
     * How strong each of `count` bands is in the samples from `from`, of the stronger channel, before
     * the recording's lift: with it, 0 is too weak to show and 1 is full. Samples past an end are 0.
     */
    strengths([left, right]: Channels, from: number, count: number): Float32Array;
}
