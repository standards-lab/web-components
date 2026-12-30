// The call decisions, Lit with a shadow root: the calls an agent waits on a person's decision for,
// each its tool, its optional warning, conditions, owner label, and summary, its arguments, whose
// long lines follow the reader's code-lines preference, and one choice of Allow once, Always allow
// where the host labels it, or Deny with an optional note; then how many of the calls are chosen
// and the control that sends them. It holds no choice: each change goes out as `choose`, the host
// sets the choices back, and sending them goes out as `decide`. It binds no key.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import { tryFormatJson } from "@standards-lab/web-foundation/format.js";
import { CodeLines } from "./code-lines.ts";
import styles from "./call-decisions.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-call-decisions";

/**
 * A call waiting on a decision: its id, its tool, and its arguments' text, JSON or not; a
 * `warning`, a short text in the host's words that marks the whole call; the `conditions` it runs
 * under, short labels such as "Network on", each a chip after the tool; whose call it is, `owner`;
 * a `summary` for the person deciding, shown above the arguments; and `always`, the label of the
 * Always allow choice, which is offered only when the label is given.
 */
export interface PendingCall {
  id: string;
  tool: string;
  arguments: string;
  warning?: string;
  conditions?: readonly string[];
  owner?: string;
  summary?: string;
  always?: string;
}

/** A decision on a call: approve it or deny it. */
export type Decision = "approve" | "deny";

/**
 * A call's choice as it stands: its decision, none yet when absent; whether an approval always
 * allows; and the note a denial carries, kept as typed.
 */
export interface Choice {
  decision?: Decision;
  always: boolean;
  note: string;
}

/** `choose`'s detail: the call's id and its choice as it now stands. */
export interface ChooseDetail {
  id: string;
  choice: Choice;
}

/** `decide`'s detail: empty. */
export type DecideDetail = Record<string, never>;

/** What the choice that approves a call once says. */
export const ALLOW_ONCE_LABEL = "Allow once";

/** What the choice that denies a call says. */
export const DENY_LABEL = "Deny";

/** The accessible name of each call's choices. */
export const CHOICES_LABEL = "Decision";

/** What the denial's note field says. */
export const NOTE_LABEL = "Note to the model (optional)";

/** What the control that sends the decisions says. */
export const SEND_LABEL = "Send decisions";

/** What the count of chosen calls says: `chosen` of `total` chosen. */
export const chosenText = (chosen: number, total: number): string => `${chosen} of ${total} chosen`;

type Option = "once" | "always" | "deny";

const UNCHOSEN: Choice = { always: false, note: "" };

function filled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function wellFormed(call: unknown): call is PendingCall {
  if (call === null || typeof call !== "object") return false;
  const { id, tool } = call as Partial<PendingCall>;
  return filled(id) && filled(tool);
}

function conditionsOf(call: PendingCall): string[] {
  return Array.isArray(call.conditions) ? call.conditions.filter(filled) : [];
}

function shown(calls: unknown): PendingCall[] {
  if (!Array.isArray(calls)) return [];
  const seen = new Set<string>();
  return calls.filter((call): call is PendingCall => {
    if (!wellFormed(call) || seen.has(call.id)) return false;
    seen.add(call.id);
    return true;
  });
}

function choiceOf(choices: unknown, id: string): Choice {
  const choice: unknown = choices instanceof Map ? choices.get(id) : undefined;
  if (choice === null || typeof choice !== "object") return UNCHOSEN;
  const { decision, always, note } = choice as Partial<Choice>;
  return {
    ...(decision === "approve" || decision === "deny" ? { decision } : {}),
    always: always === true,
    note: typeof note === "string" ? note : "",
  };
}

function optionOf(call: PendingCall, choice: Choice): Option | undefined {
  if (choice.decision === "deny") return "deny";
  if (choice.decision !== "approve") return undefined;
  if (!choice.always) return "once";
  return filled(call.always) ? "always" : undefined;
}

function breakable(text: string) {
  const parts = text.split(/(?<=[_.-])/);
  return parts.map((part, i) => (i === 0 ? part : html`<wbr aria-hidden="true" />${part}`));
}

function warningWords(text: string) {
  return text
    .split(/(?<=\/)(?=[^\s/])/)
    .map((part, i) => (i === 0 ? part : html`<wbr aria-hidden="true" />${part}`));
}

function pretty(text: string): string {
  const json = tryFormatJson(text);
  return json.ok ? json.text : text;
}

/**
 * The calls `calls`, in order, each a group named by its tool, which breaks only after an
 * underscore, a dot, or a hyphen while each part fits the line, then its warning, its conditions,
 * each a chip kept on one line, in order, cut with an ellipsis, its whole text in its title, only
 * when wider than the call, then its owner label, its summary, its arguments, valid JSON formatted
 * from its own tokens and any other text as it is, and its choices: Allow once, Always allow
 * labelled by the call's `always` when it gives one, which breaks the same way, and Deny, which
 * opens a note field. A call with a `warning` has its frame in the danger color, and the warning in
 * a filled tag beside its tool, whole, breaking after a slash or between words; the warning is part
 * of the call's accessible name, and one set or cleared later changes the call in place. A call
 * without an id or a tool, or with an id an earlier call has, shows nothing; a blank warning,
 * condition, owner, summary, always label, or arguments shows nothing of its own, and a call with
 * no conditions shows no chips. The arguments' long lines wrap, or, while the root's
 * `data-code-lines` is `scroll`, stay whole and scroll sideways: the element mirrors the root's
 * attribute onto itself and follows its changes.
 *
 * `choices` holds each call's choice by its id, as the host keeps them; an Always allow choice on
 * a call without an always label counts as no choice. Each change sends a bubbling, composed
 * `choose` with the call's id and its choice as it now stands, and the controls show `choices`
 * still, until the host sets it with the change. Under the calls, a polite status says how many of
 * them are chosen, and Send decisions, enabled once every call is chosen, sends `decide`. While
 * `busy`, reflected, nothing can be changed or sent. With no call to show, it shows nothing.
 */
export class CallDecisions extends LitElement {
  static styles = [reset, elements, utilities, styles];

  static properties = {
    calls: { attribute: false },
    choices: { attribute: false },
    busy: { type: Boolean, reflect: true },
  } satisfies PropertyDeclarations;

  /** The calls waiting on a decision, in the order they show. */
  declare calls: readonly PendingCall[];
  /** Each call's choice so far, by the call's id. */
  declare choices: ReadonlyMap<string, Choice>;
  /** Whether the decisions are being sent, which holds every control; reflected to `busy`. */
  declare busy: boolean;

  constructor() {
    super();
    new CodeLines(this);
    this.calls = [];
    this.choices = new Map();
    this.busy = false;
  }

  #choose(id: string, choice: Partial<Choice>): void {
    const chosen = { ...choiceOf(this.choices, id), ...choice };
    emit<ChooseDetail>(this, "choose", { id, choice: chosen });
    this.requestUpdate();
  }

  #note(id: string, event: Event): void {
    this.#choose(id, { note: (event.target as HTMLTextAreaElement).value });
  }

  #option(
    call: PendingCall,
    group: string,
    chosen: Option | undefined,
    option: Option,
  ): TemplateResult {
    const label =
      option === "once" ? ALLOW_ONCE_LABEL : option === "deny" ? DENY_LABEL : call.always;
    const choice: Partial<Choice> =
      option === "deny"
        ? { decision: "deny", always: false }
        : { decision: "approve", always: option === "always" };
    return html`<label class="option">
      <input
        type="radio"
        class=${option}
        name=${group}
        .checked=${live(chosen === option)}
        @change=${() => this.#choose(call.id, choice)}
      />
      <span>${breakable(label ?? "")}</span>
    </label>`;
  }

  #call(call: PendingCall, index: number): TemplateResult {
    const choice = choiceOf(this.choices, call.id);
    const chosen = optionOf(call, choice);
    const group = `decision-${index}`;
    const args = typeof call.arguments === "string" ? call.arguments : "";
    const conditions = conditionsOf(call);
    const warned = filled(call.warning);
    return html`<li data-call=${call.id}>
      <fieldset
        class=${warned ? "warned" : nothing}
        ?disabled=${this.busy}
        aria-labelledby="${group}-tool ${group}-warning ${group}-conditions ${group}-owner"
      >
        <legend>
          <code class="tool" id="${group}-tool">${breakable(call.tool)}</code>
          ${
            warned
              ? html`<strong class="warning" id="${group}-warning"
                  >${warningWords(call.warning!)}</strong
                >`
              : nothing
          }
        </legend>
        ${
          conditions.length
            ? html`<div class="conditions" id="${group}-conditions">${conditions.map(
                (condition) =>
                  html`<span class="condition text-truncate" title=${condition}>${condition}</span>`,
              )}</div>`
            : nothing
        }
        ${filled(call.owner) ? html`<p class="owner text-break" id="${group}-owner">${call.owner}</p>` : nothing}
        ${filled(call.summary) ? html`<p class="summary">${call.summary}</p>` : nothing}
        ${args.trim() !== "" ? html`<pre class="arguments code-lines">${pretty(args)}</pre>` : nothing}
        <div class="choices" role="radiogroup" aria-label=${CHOICES_LABEL}>
          ${this.#option(call, group, chosen, "once")}
          ${filled(call.always) ? this.#option(call, group, chosen, "always") : nothing}
          ${this.#option(call, group, chosen, "deny")}
        </div>
        ${
          chosen === "deny"
            ? html`<label class="note">
              <span>${NOTE_LABEL}</span>
              <textarea
                rows="2"
                .value=${live(choice.note)}
                @input=${(event: Event) => this.#note(call.id, event)}
              ></textarea>
            </label>`
            : nothing
        }
      </fieldset>
    </li>`;
  }

  #send = (event: SubmitEvent): void => {
    event.preventDefault();
    const calls = shown(this.calls);
    if (this.busy || !this.#complete(calls)) return;
    emit<DecideDetail>(this, "decide", {});
  };

  #chosen(calls: readonly PendingCall[]): number {
    return calls.filter((call) => optionOf(call, choiceOf(this.choices, call.id)) !== undefined)
      .length;
  }

  #complete(calls: readonly PendingCall[]): boolean {
    return calls.length > 0 && this.#chosen(calls) === calls.length;
  }

  render() {
    const calls = shown(this.calls);
    if (calls.length === 0) return nothing;
    return html`<form @submit=${this.#send}>
      <ol class="calls list-bare">
        ${repeat(
          calls,
          (call) => call.id,
          (call, index) => this.#call(call, index),
        )}
      </ol>
      <footer>
        <p class="count status-line text-numeric" role="status">
          ${chosenText(this.#chosen(calls), calls.length)}
        </p>
        <button type="submit" class="send" ?disabled=${this.busy || !this.#complete(calls)}>
          ${SEND_LABEL}
        </button>
      </footer>
    </form>`;
  }
}

define(tagName, CallDecisions);

declare global {
  interface HTMLElementTagNameMap {
    "sl-call-decisions": CallDecisions;
  }
}
