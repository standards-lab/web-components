/** A check: its width in bits, at most 32, and the table that takes a byte at a time. */
export interface Check {
    width: number;
    table: Uint32Array;
}
/** The check of a polynomial, given without its highest term. */
export declare function check(width: number, polynomial: number): Check;
/** The sum of the bytes from `from` to `to`, after those that `before` is the sum of. */
export declare function sumOf({ width, table }: Check, bytes: Uint8Array, from?: number, to?: number, before?: number): number;
