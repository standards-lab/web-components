// How strong the tones of a sound are, low to high, in the few hundredths of a second round a
// place: a Fourier transform of up to two channels at once, summed up in bands. The artifact
// viewer's own, and no part of the package's interface.
// See docs/internals.md
const SPAN = 1024 / 22050;
const LOWEST = 60;
const HIGHEST = 8000;
const DECIBELS = 56;
const QUIETEST = 18;
const TILT = 0.16;
const HEADROOM = 0.85;
const NOTHING = 1e-12;
/** A sound's channels as two at the most, the third and on added to them in turn. */
export function paired([left, right, ...rest]) {
    if (!rest.length)
        return [left, right];
    const pair = [left.slice(), right.slice()];
    rest.forEach((samples, i) => {
        const into = pair[i % 2];
        for (let k = 0; k < into.length; k++)
            into[k] += samples[k];
    });
    return pair;
}
/** What a recording's lift adds to a strength. */
export const liftOf = (gain) => (20 * Math.log10(gain * HEADROOM)) / DECIBELS;
/** The transform for sounds of one rate, its tables made once. */
export class Spectrum {
    /** The samples one place needs, the place in their middle. */
    size;
    #rate;
    #window;
    #order;
    #cosines;
    #sines;
    #real;
    #imaginary;
    #powers;
    #bands = new Map();
    constructor(rate) {
        const size = 2 ** Math.max(5, Math.min(15, Math.round(Math.log2(rate * SPAN))));
        const turns = (part) => (2 * Math.PI * part) / size;
        this.size = size;
        this.#rate = rate;
        this.#window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(turns(i)));
        this.#cosines = Float32Array.from({ length: size / 2 }, (_, i) => Math.cos(turns(i)));
        this.#sines = Float32Array.from({ length: size / 2 }, (_, i) => -Math.sin(turns(i)));
        this.#order = new Uint16Array(size);
        for (let i = 1; i < size; i++)
            this.#order[i] = (this.#order[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0);
        this.#real = new Float32Array(size);
        this.#imaginary = new Float32Array(size);
        this.#powers = new Float32Array(size / 2);
    }
    /**
     * How strong each of `count` bands is in the samples from `from`, of the stronger channel, before
     * the recording's lift: with it, 0 is too weak to show and 1 is full. Samples past an end are 0.
     */
    strengths([left, right], from, count) {
        const { size } = this;
        for (let i = 0; i < size; i++) {
            const at = this.#order[i];
            this.#real[at] = (left[from + i] || 0) * this.#window[i];
            this.#imaginary[at] = right ? (right[from + i] || 0) * this.#window[i] : 0;
        }
        this.#transform();
        this.#measure(right !== undefined);
        const scale = (1024 / size) ** 2;
        return Float32Array.from(this.#bandsOf(count), ([first, end], band) => {
            let most = 0;
            for (let bin = first; bin < end; bin++)
                if (this.#powers[bin] > most)
                    most = this.#powers[bin];
            const decibels = 10 * Math.log10(most * scale + NOTHING);
            return (decibels + QUIETEST) / DECIBELS + (band / count) * TILT;
        });
    }
    #bandsOf(count) {
        let bands = this.#bands.get(count);
        if (!bands) {
            const bin = (band) => ((LOWEST * (HIGHEST / LOWEST) ** (band / count)) / this.#rate) * this.size;
            bands = Array.from({ length: count }, (_, band) => {
                const from = bin(band);
                const to = Math.ceil(Math.max(from + 1, bin(band + 1)));
                return [Math.floor(from), Math.min(to, this.size / 2)];
            });
            this.#bands.set(count, bands);
        }
        return bands;
    }
    #measure(both) {
        const [real, imaginary, powers] = [this.#real, this.#imaginary, this.#powers];
        const bins = Math.min(powers.length, Math.ceil((HIGHEST / this.#rate) * this.size) + 1);
        for (let bin = 0; bin < bins; bin++) {
            const other = bin && this.size - bin;
            const [x, y] = [real[bin], imaginary[bin]];
            const [u, v] = [real[other], imaginary[other]];
            const left = both ? ((x + u) ** 2 + (y - v) ** 2) / 4 : x * x + y * y;
            const right = both ? ((x - u) ** 2 + (y + v) ** 2) / 4 : 0;
            powers[bin] = left > right ? left : right;
        }
    }
    #transform() {
        const { size } = this;
        const [real, imaginary, cosines, sines] = [
            this.#real,
            this.#imaginary,
            this.#cosines,
            this.#sines,
        ];
        for (let half = 1; half < size; half *= 2) {
            const turn = size / (2 * half);
            for (let k = 0; k < half; k++) {
                const cosine = cosines[k * turn];
                const sine = sines[k * turn];
                for (let i = k; i < size; i += 2 * half) {
                    const j = i + half;
                    const x = real[j] * cosine - imaginary[j] * sine;
                    const y = real[j] * sine + imaginary[j] * cosine;
                    real[j] = real[i] - x;
                    imaginary[j] = imaginary[i] - y;
                    real[i] += x;
                    imaginary[i] += y;
                }
            }
        }
    }
}
