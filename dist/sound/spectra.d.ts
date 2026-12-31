import type { Piece } from "./pieces.ts";
/** A stretch of time, in seconds. */
export interface Span {
    from: number;
    to: number;
}
/** The strength of each tone over each column's time, the columns widening as it grows longer. */
export declare class Spectra {
    #private;
    /** Adds a piece's samples, some milliseconds' work at a time, so the page's own goes on. */
    add(samples: readonly Float32Array[], { at, lead, rate }: Piece): Promise<void>;
    /** The stretches up to `length` that nothing is known of. */
    unknown(length: number): Span[];
    /**
     * The picture, a pixel for each column and tone, low tones at the foot, in one ink that is deeper
     * the stronger the tone, with a recording's lift; and the time its width takes.
     */
    picture(ink: string, lift: number): {
        canvas: OffscreenCanvas;
        seconds: number;
    };
}
