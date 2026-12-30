// The stage timeline, Lit with a shadow root: a run's stages as a connected, ordered list of steps,
// each its name, its state in words and by its marker, when it ended, how long it took or, while
// active, has taken, its attempt past the first, a note, and a failed or incomplete stage with why.
// It knows no SDK and no domain: the app maps its run's stages onto the shape below. It is
// display-only: it sends no event, holds nothing focusable, and binds no key. It runs one
// one-second timer, only while connected and an active stage has a valid start.
// See docs/internals.md

import { html, LitElement, nothing, svg, type PropertyDeclarations } from "lit";
import { repeat } from "lit/directives/repeat.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import motion from "@standards-lab/web-foundation/motion.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define } from "@standards-lab/web-foundation/dom.js";
import {
  formatDateTime,
  formatDuration,
  type DurationOptions,
} from "@standards-lab/web-foundation/format.js";
import styles from "./stage-timeline.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-stage-timeline";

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

const labels: Record<StageState, string> = {
  pending: "Pending",
  active: "In progress",
  complete: "Complete",
  incomplete: "Incomplete",
  failed: "Failed",
};

const timeFormat: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" };

const widest = new Date(2026, 4, 28, 22, 58, 58);

const durationFormat: DurationOptions = { style: "digital" };

const longest = 86_399_000;

const attemptHeld = 99;

const check = svg`<path d="M3.5 8.5l3 3 6-7" />`;
const dash = svg`<path d="M4 8h8" />`;
const cross = svg`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />`;

const glyphs: Partial<Record<StageState, typeof check>> = {
  complete: check,
  incomplete: dash,
  failed: cross,
};

function parse(at: string | Date | null | undefined): Date | null {
  if (at === undefined || at === null) return null;
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? null : date;
}

function timeOf(stage: TimelineStage): Date | null {
  return parse(
    stage.state === "failed" ? (stage.failedAt ?? stage.completedAt) : stage.completedAt,
  );
}

function startOf(stage: TimelineStage): Date | null {
  return stage.state === "pending" ? null : parse(stage.startedAt);
}

function durationOf(stage: TimelineStage, end: Date | null, now: number): number | null {
  const start = startOf(stage);
  if (start === null) return null;
  if (stage.state === "active") return Math.max(0, now - start.getTime());
  if (end === null || end < start) return null;
  return end.getTime() - start.getTime();
}

function attemptOf(stage: TimelineStage): number | null {
  const { attempt } = stage;
  return typeof attempt === "number" && Number.isInteger(attempt) && attempt > 1 ? attempt : null;
}

function textOf(text: string | null | undefined): string | null {
  return typeof text === "string" && text.trim() !== "" ? text : null;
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
export class StageTimeline extends LitElement {
  static styles = [reset, elements, utilities, motion, styles];

  static properties = {
    stages: { attribute: false },
  } satisfies PropertyDeclarations;

  /** The stages to show; the timeline orders them by position. */
  declare stages: readonly TimelineStage[];

  #timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    super();
    this.stages = [];
  }

  override connectedCallback() {
    super.connectedCallback();
    this.#schedule();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#stop();
  }

  protected override updated() {
    this.#schedule();
  }

  #schedule() {
    const ticking =
      this.isConnected &&
      (this.stages ?? []).some((stage) => stage.state === "active" && startOf(stage) !== null);
    if (!ticking) this.#stop();
    else this.#timer ??= setInterval(() => this.requestUpdate(), 1000);
  }

  #stop() {
    if (this.#timer === null) return;
    clearInterval(this.#timer);
    this.#timer = null;
  }

  #marker(stage: TimelineStage) {
    const glyph = glyphs[stage.state];
    return html`<span class="marker" aria-hidden="true"
      >${
        glyph === undefined
          ? html`<span class="position">${stage.position}</span>`
          : html`<svg viewBox="0 0 16 16">${glyph}</svg>`
      }${stage.state === "active" ? html`<span class="ring motion-ring" aria-hidden="true"></span>` : nothing}</span
    >`;
  }

  #stage(stage: TimelineStage, now: number) {
    const date = timeOf(stage);
    const duration = durationOf(stage, date, now);
    const attempt = attemptOf(stage);
    const note = textOf(stage.note);
    const reasoned = stage.state === "failed" || stage.state === "incomplete";
    const reason = reasoned ? textOf(stage.reason) : null;
    return html`<li
      class="stage ${stage.state}"
      data-name=${stage.name}
      aria-current=${stage.state === "active" ? "step" : nothing}
    >
      ${this.#marker(stage)}
      <span class="name">${stage.name}</span>
      <span class="detail text-quiet-s">
        <span class="slot alternatives label text-nowrap">
          ${(Object.keys(labels) as StageState[]).map((state) =>
            state === stage.state
              ? html`<span class="shown">${labels[state]}</span>`
              : html`<span class="hold" aria-hidden="true">${labels[state]}</span>`,
          )}
        </span>
        <span class="slot alternatives when text-numeric">
          ${
            date
              ? html`<time class="shown" datetime=${date.toISOString()}
                  >${formatDateTime(date, undefined, timeFormat)}</time
                >`
              : nothing
          }
          <span class="hold" aria-hidden="true">${formatDateTime(widest, undefined, timeFormat)}</span>
        </span>
        <span class="slot alternatives duration text-numeric">
          ${
            duration === null
              ? nothing
              : html`<span class="shown">${formatDuration(duration, undefined, durationFormat)}</span>`
          }
          <span class="hold" aria-hidden="true">${formatDuration(longest, undefined, durationFormat)}</span>
        </span>
        <span class="slot alternatives attempt text-numeric">
          ${attempt === null ? nothing : html`<span class="shown">Attempt ${attempt}</span>`}
          <span class="hold" aria-hidden="true">Attempt ${attemptHeld}</span>
        </span>
      </span>
      ${note === null ? nothing : html`<span class="note text-quiet-s">${note}</span>`}
      ${reason === null ? nothing : html`<span class="reason text-quiet-s">${reason}</span>`}
    </li>`;
  }

  render() {
    const stages = [...(this.stages ?? [])].sort((a, b) => a.position - b.position);
    const now = Date.now();
    return html`<ol class="stages list-bare" aria-label="Stages">
      ${repeat(
        stages,
        (stage) => stage.name,
        (stage) => this.#stage(stage, now),
      )}
    </ol>`;
  }
}

define(tagName, StageTimeline);

declare global {
  interface HTMLElementTagNameMap {
    "sl-stage-timeline": StageTimeline;
  }
}
