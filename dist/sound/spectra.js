// The tones of a whole recording, gathered as its pieces go by, for one picture some 360 to 720
// columns wide however long it is. The artifact viewer's own, and no part of the package's
// interface.
// See docs/internals.md
import { paired, Spectrum } from "./spectrum.js";
const BANDS = 64;
const MOST = 720;
const FINEST = 0.04;
const MOMENTS = 2;
const BELOW = 0.3;
const AT_ONCE_MS = 4;
const WEAKEST = 0.12;
const DEEPEST = 1.25;
const breath = () => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
        port1.close();
        resolve();
    };
    port2.postMessage(null);
});
/** The strength of each tone over each column's time, the columns widening as it grows longer. */
export class Spectra {
    #spectrum = null;
    #rate = 0;
    #seconds = 0;
    #column = FINEST;
    #sums = new Float32Array(MOST * BANDS);
    #counts = new Uint32Array(MOST);
    #changes = 0;
    #picture = null;
    /** Adds a piece's samples, some milliseconds' work at a time, so the page's own goes on. */
    async add(samples, { at, lead, rate }) {
        if (!this.#spectrum || this.#rate !== rate)
            this.#spectrum = new Spectrum(rate);
        this.#rate = rate;
        const spectrum = this.#spectrum;
        const channels = paired(samples);
        const { length } = channels[0];
        const end = at + length / rate;
        while (end > MOST * this.#column)
            this.#widen();
        const step = Math.max(FINEST, this.#column / MOMENTS);
        const last = Math.max(0, length - spectrum.size);
        const first = Math.max(0, Math.ceil((at + lead) / step - 0.5));
        let since = performance.now();
        for (let i = first; (i + 0.5) * step < end; i++) {
            if (performance.now() - since > AT_ONCE_MS) {
                await breath();
                since = performance.now();
            }
            const time = (i + 0.5) * step;
            const from = Math.round((time - at) * rate) - spectrum.size / 2;
            const strengths = spectrum.strengths(channels, Math.min(last, Math.max(0, from)), BANDS);
            const column = Math.min(MOST - 1, Math.floor(time / this.#column));
            this.#counts[column]++;
            for (let band = 0; band < BANDS; band++)
                this.#sums[column * BANDS + band] += Math.max(0, strengths[band] + BELOW) ** 2;
        }
        this.#seconds = Math.max(this.#seconds, end);
        this.#changes++;
        await breath();
    }
    /** The stretches up to `length` that nothing is known of. */
    unknown(length) {
        const spans = [];
        const known = Math.ceil(this.#seconds / this.#column);
        for (let i = 0; i < known; i++) {
            if (this.#counts[i])
                continue;
            const from = i * this.#column;
            const last = spans.at(-1);
            if (last?.to === from)
                last.to = (i + 1) * this.#column;
            else
                spans.push({ from, to: (i + 1) * this.#column });
        }
        if (this.#seconds < length)
            spans.push({ from: this.#seconds, to: length });
        return spans;
    }
    /**
     * The picture, a pixel for each column and tone, low tones at the foot, in one ink that is deeper
     * the stronger the tone, with a recording's lift; and the time its width takes.
     */
    picture(ink, lift) {
        const width = Math.max(1, Math.ceil(this.#seconds / this.#column));
        const key = `${this.#changes} ${ink} ${lift}`;
        if (this.#picture?.key !== key) {
            const canvas = new OffscreenCanvas(width, BANDS);
            const context = canvas.getContext("2d");
            const image = context.createImageData(width, BANDS);
            for (let column = 0; column < width; column++) {
                for (let band = 0; band < BANDS; band++) {
                    const pixel = (BANDS - 1 - band) * width + column;
                    image.data[pixel * 4 + 3] = 255 * this.#depth(column, band, lift);
                }
            }
            context.putImageData(image, 0, 0);
            context.globalCompositeOperation = "source-in";
            context.fillStyle = ink;
            context.fillRect(0, 0, width, BANDS);
            this.#picture = { key, canvas };
        }
        return { canvas: this.#picture.canvas, seconds: width * this.#column };
    }
    #depth(column, band, lift) {
        const mean = this.#sums[column * BANDS + band] / (this.#counts[column] || 1);
        const strength = Math.sqrt(mean) - BELOW + lift;
        return strength < WEAKEST ? 0 : Math.min(1, strength ** 2 * DEEPEST);
    }
    #widen() {
        for (let i = 0; i < MOST; i++) {
            const [to, half] = [Math.floor(i / 2), i % 2];
            this.#counts[to] = this.#counts[i] + (half ? this.#counts[to] : 0);
            for (let band = 0; band < BANDS; band++) {
                const sum = this.#sums[i * BANDS + band];
                this.#sums[to * BANDS + band] = sum + (half ? this.#sums[to * BANDS + band] : 0);
            }
        }
        this.#counts.fill(0, MOST / 2);
        this.#sums.fill(0, (MOST / 2) * BANDS);
        this.#column *= 2;
    }
}
