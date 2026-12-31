import type { SoundLook } from "./choice.ts";
import type { Near } from "./near.ts";
import { type Shape } from "./shape.ts";
/** A canvas's size, in CSS pixels. */
export interface Size {
    width: number;
    height: number;
}
/** What is known of a recording. */
export interface Known {
    shape: Shape;
    /** Its length in seconds, 0 until that is known. */
    length: number;
    /** The samples round the place heard. */
    near: Near;
}
/** The colors a picture is drawn in, and how strong the ones ahead and behind stay at its edges. */
export interface Inks {
    /** What was heard. */
    heard: string;
    /** What comes. */
    ahead: string;
    /** The line at the place heard. */
    line: string;
    /** The strength at the wave's edges, 0 to 1. */
    edge: number;
}
/** Draws a picture of the sound at `place`, in seconds, on a cleared canvas. */
type Draw = (context: CanvasRenderingContext2D, size: Size, place: number, known: Known, inks: Inks) => void;
/** A picture of a sound. */
export interface Look {
    draw: Draw;
    /** Whether it needs the samples round the place to hand. */
    near?: boolean;
    /** Where it differs between two places, for one that is otherwise the same picture. */
    crossed?(size: Size, from: number, to: number, length: number): {
        left: number;
        right: number;
    };
}
/** The looks a person chooses from. */
export declare const looks: Record<SoundLook, Look>;
/** With less motion, every look but the spectrogram, which is that already: the whole recording. */
export declare const still: Look;
/** The slider's track, in the shape of the whole recording, its thumb an upright between gaps. */
export declare const track: Look;
export {};
