// A sound's pieces made of its container's own parts, an Ogg page or a frame each: a run of parts
// that follow one another is cut into pieces of some ten seconds, each led by the last parts before
// it. The artifact viewer's own, and no part of the package's interface.
// See docs/internals.md
import { PIECE } from "./pieces.js";
const LAST = 1;
const MOST_SAMPLES = 16 * 1024 * 1024;
const MOST_BYTES = 8 * 1024 * 1024;
const secondsOf = (parts) => parts.reduce((sum, { seconds }) => sum + seconds, 0);
function pieceOf(parts, leads) {
    const { stream, at: start } = parts[0];
    const at = start;
    const lead = leads ? Math.max(0, parts[leads - 1].ends - at) : 0;
    return { at, lead, rate: stream.rate, content: stream.content(parts) };
}
function leadsAt(run, cut) {
    const { lead } = run[0].stream;
    let from = cut;
    let seconds = 0;
    while (from > 0 && (seconds < lead || (from < cut && run[from].at === null)))
        seconds += run[--from].seconds;
    return from;
}
/** The pieces of a container's parts, in order; a run's last second joins the piece before. */
export async function* gathered(parts) {
    let run = [];
    let leads = 0;
    let seconds = 0;
    let bytes = 0;
    for await (const part of parts) {
        if (!part.follows && run.length) {
            yield pieceOf(run, leads);
            run = [];
            leads = seconds = bytes = 0;
        }
        run.push(part);
        seconds += part.seconds;
        bytes += part.to - part.from;
        const { rate, channels } = part.stream;
        const most = Math.min(PIECE, MOST_SAMPLES / (rate * channels));
        if (seconds < most + LAST && bytes < MOST_BYTES)
            continue;
        let cut = leads;
        let taken = 0;
        while (cut < run.length - 1 && taken < most)
            taken += run[cut++].seconds;
        if (cut === leads)
            continue;
        yield pieceOf(run.slice(0, cut), leads);
        const from = leadsAt(run, cut);
        leads = cut - from;
        run = run.slice(from);
        const rest = run.slice(leads);
        seconds = secondsOf(rest);
        bytes = rest.reduce((sum, { from, to }) => sum + to - from, 0);
    }
    if (run.length)
        yield pieceOf(run, leads);
}
