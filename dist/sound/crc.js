// The cyclic redundancy checks that Ogg and FLAC guard their bytes with, highest bit first, from
// zero, as both have them. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md
/** The check of a polynomial, given without its highest term. */
export function check(width, polynomial) {
    const term = polynomial << (32 - width);
    const table = Uint32Array.from({ length: 256 }, (_, byte) => {
        let sum = byte << 24;
        for (let bit = 0; bit < 8; bit++)
            sum = sum < 0 ? (sum << 1) ^ term : sum << 1;
        return sum;
    });
    return { width, table };
}
/** The sum of the bytes from `from` to `to`, after those that `before` is the sum of. */
export function sumOf({ width, table }, bytes, from = 0, to = bytes.length, before = 0) {
    let sum = before << (32 - width);
    for (let i = from; i < to; i++)
        sum = (sum << 8) ^ table[(sum >>> 24) ^ bytes[i]];
    return sum >>> (32 - width);
}
