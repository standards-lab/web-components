import { LitElement } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-stage-timeline";
/**
 * A stage's state: not reached, in progress, finished, ended with only part of its work done, or
 * stopped by a failure.
 */
export type StageState = "pending" | "active" | "complete" | "incomplete" | "failed";
/**
 * A stage as the timeline shows it, a shape of its own that the app fills: its name, its 1-based
 * position among the run's stages, its state, and, once it completed or ended in part, when; once
 * it failed, when and why. Each time is an RFC 3339 string, as a run's JSON carries it, or a Date;
 * null or absent shows no time. A time is named for what it marks, as a run's stage names its own,
 * so a stage maps field for field: a failed stage shows `failedAt`, or `completedAt` when it has
 * none, the slot a failure's time took before `failedAt`; every other state shows `completedAt`.
 * `reason` shows only with a failed or an incomplete stage, and an empty one shows nothing.
 * `startedAt`, a time as the others are, gives a complete, incomplete, or failed stage its
 * duration, from it to the stage's shown time, and an active stage the time elapsed since it; a
 * start that doesn't parse, or that comes after the stage's end, shows no duration. `attempt`, a
 * positive integer, shows above 1; any other value is ignored. `note` shows with every state, and
 * an empty one shows nothing.
 */
export interface TimelineStage {
    name: string;
    position: number;
    state: StageState;
    startedAt?: string | Date | null;
    completedAt?: string | Date | null;
    failedAt?: string | Date | null;
    attempt?: number | null;
    note?: string | null;
    reason?: string | null;
}
/**
 * A run's stages as an ordered list of steps, connected top to bottom, in their positions' order.
 * Each step shows its name; under it, its state's label and its time, a complete stage's
 * completion, an incomplete one's end, or a failed one's failure, formatted by the foundation's
 * formatDateTime; under that, a failed or an incomplete stage's reason, when it has one; and before
 * it a marker, its position for a pending or active stage, a check for a complete one, a dash for
 * an incomplete one, a cross for a failed one. The detail line also shows the stage's duration, by
 * the foundation's formatDuration in its digital style, ticking each second while the stage is
 * active, and "Attempt n" past the first attempt. A note shows on its own row under the detail
 * line, above a reason. The note and reason are the step's own text, in its list item, so assistive
 * technology reads them with the stage's name, label, and time. The active stage is the list's
 * current step. A stage that advances or ticks changes in place: its label, time, duration, and
 * attempt each have a slot as wide as the widest they hold (a duration under a day, an attempt
 * under 100), so nothing moves as a state changes or a clock ticks; a note and a reason, the lines
 * a stage adds, add them below the step's detail line, wrapping to the timeline's width and never
 * widening it.
 */
export declare class StageTimeline extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        stages: {
            attribute: false;
        };
    };
    /** The stages to show; the timeline orders them by position. */
    stages: readonly TimelineStage[];
    constructor();
    connectedCallback(): void;
    disconnectedCallback(): void;
    protected updated(): void;
    render(): import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-stage-timeline": StageTimeline;
    }
}
