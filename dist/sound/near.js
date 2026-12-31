// The samples round the place heard, for the looks that need them: the piece the place is in and
// the one nearest to it, decoded again from the file, and no more. What they show of a place comes
// from the samples round it alone, so one place always shows the same. The artifact viewer's own,
// and no part of the package's interface.
// See docs/internals.md
import { samplesOf } from "./shape.js";
import { paired, Spectrum } from "./spectrum.js";
const BEFORE = 0.6;
const AFTER = 0.08;
const BEATS = 60;
const REMEMBERED = 32;
const RISES = 0.55;
const FALLS = 0.14;
/** The samples round one place at a time. */
export class Near {
    #file;
    #stretches;
    #arrived;
    #place = 0;
    #held = new Map();
    #reading = false;
    #spectrum = null;
    #rate = 0;
    #strengths = new Map();
    #bands = 0;
    /** `stretches` may still grow; `arrived` is called when more samples are to hand. */
    constructor(file, stretches, arrived) {
        this.#file = file;
        this.#stretches = stretches;
        this.#arrived = arrived;
    }
    /**
     * Whether the samples round the place are to hand, for the two below to show; where not, it reads
     * them.
     */
    ready(place) {
        this.#place = place;
        const { needed, kept } = this.#wanted();
        for (const stretch of this.#held.keys())
            if (!kept.includes(stretch))
                this.#held.delete(stretch);
        void this.#read();
        return needed.every((stretch) => this.#held.has(stretch));
    }
    /**
     * How strong each of `count` bands of tones is at the place, 0 to 1, with the recording's lift,
     * and smoothed: quick to rise and slow to fall, by the half second before it.
     */
    tones(count, lift) {
        const now = Math.floor(this.#place * BEATS);
        if (this.#bands !== count)
            this.#strengths.clear();
        this.#bands = count;
        for (const beat of this.#strengths.keys())
            if (Math.abs(beat - now) > REMEMBERED)
                this.#strengths.delete(beat);
        const held = new Float32Array(count);
        for (let beat = now - REMEMBERED; beat <= now; beat++) {
            const strengths = this.#strengthsAt(beat);
            for (let i = 0; i < count; i++) {
                const strength = Math.max(0, Math.min(1, strengths[i] + lift));
                const share = strength > held[i] ? RISES : FALLS;
                held[i] += (strength - held[i]) * share;
            }
        }
        return held;
    }
    /**
     * The movement of the air at the place, `seconds` of it, in the louder channel, from where it
     * passes zero upwards, so a steady tone stands still.
     */
    movement(seconds) {
        const rate = this.#held.keys().next().value?.piece.rate ?? 0;
        const count = Math.round(seconds * rate);
        const around = this.#window(this.#place, 2 * count, rate);
        const loudness = (samples) => samples?.reduce((sum, sample) => sum + sample ** 2, 0) ?? 0;
        const samples = loudness(around[1]) > loudness(around[0]) ? around[1] : around[0];
        const rises = (_, i) => i >= count && samples[i - 1] < 0 && samples[i] >= 0;
        const crossing = samples.subarray(0, Math.floor(1.5 * count)).findIndex(rises);
        const from = (crossing < 0 ? count : crossing) - Math.floor(count / 2);
        return samples.subarray(from, from + count);
    }
    #strengthsAt(beat) {
        let strengths = this.#strengths.get(beat);
        if (!strengths) {
            const rate = this.#held.keys().next().value?.piece.rate ?? this.#rate;
            if (!this.#spectrum || this.#rate !== rate)
                this.#spectrum = new Spectrum(rate);
            this.#rate = rate;
            const { size } = this.#spectrum;
            const around = this.#window(beat / BEATS, size, rate);
            strengths = this.#spectrum.strengths(around, 0, this.#bands);
            this.#strengths.set(beat, strengths);
        }
        return strengths;
    }
    #window(place, size, rate) {
        const window = [new Float32Array(size), new Float32Array(size)];
        for (const [{ from, piece }, channels] of this.#held) {
            if (!channels || piece.rate !== rate)
                continue;
            const start = Math.round((place - piece.at) * rate) - size / 2;
            const first = Math.max(0, start, Math.round((from - piece.at) * rate));
            const last = Math.min(channels[0].length, start + size);
            if (first >= last)
                continue;
            channels.forEach((samples, i) => {
                if (samples)
                    window[i].set(samples.subarray(first, last), first - start);
            });
        }
        return window;
    }
    #wanted() {
        const place = this.#place;
        const needed = this.#stretches.filter(({ from, to }) => to > place - BEFORE && from < place + AFTER);
        const at = this.#stretches.findLastIndex(({ from }) => from <= place);
        const stretch = this.#stretches.at(Math.max(0, at));
        if (!stretch || needed.length > 1)
            return { needed, kept: needed };
        const next = place - stretch.from > stretch.to - place;
        const neighbor = this.#stretches[Math.max(0, at) + (next ? 1 : -1)];
        return { needed, kept: neighbor ? [...new Set([...needed, stretch, neighbor])] : needed };
    }
    async #read() {
        if (this.#reading)
            return;
        this.#reading = true;
        try {
            for (;;) {
                const { needed, kept } = this.#wanted();
                const missing = (stretch) => !this.#held.has(stretch);
                const stretch = needed.find(missing) ?? kept.find(missing);
                if (!stretch)
                    return;
                const samples = await samplesOf(stretch.piece, this.#file);
                this.#held.set(stretch, samples && paired(samples));
                this.#arrived();
            }
        }
        catch {
            return;
        }
        finally {
            this.#reading = false;
        }
    }
}
