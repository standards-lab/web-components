import { LitElement, nothing, type TemplateResult } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-call-decisions";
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
export declare const ALLOW_ONCE_LABEL = "Allow once";
/** What the choice that denies a call says. */
export declare const DENY_LABEL = "Deny";
/** The accessible name of each call's choices. */
export declare const CHOICES_LABEL = "Decision";
/** What the denial's note field says. */
export declare const NOTE_LABEL = "Note to the model (optional)";
/** What the control that sends the decisions says. */
export declare const SEND_LABEL = "Send decisions";
/** What the count of chosen calls says: `chosen` of `total` chosen. */
export declare const chosenText: (chosen: number, total: number) => string;
/**
 * The calls `calls`, in order, each a group named by its tool, which breaks only after an
 * underscore, a dot, or a hyphen while each part fits the line, then its warning, its conditions,
 * each a chip kept on one line, in order, cut with an ellipsis, its whole text in its title, only
 * when wider than the call, then its owner label, its summary, its arguments, valid JSON formatted
 * from its own tokens and any other text as it is, and its choices: Allow once, Always allow
 * labelled by the call's `always` when it gives one, which breaks the same way, and Deny, which
 * opens a note field. A call with a `warning` has its frame in the danger color, and the warning in
 * a filled tag beside its tool, whole, breaking after a slash or a hyphen or between words; the
 * warning is part of the call's accessible name, and one set or cleared later changes the call in
 * place. A call without an id or a tool, or with an id an earlier call has, shows nothing; a blank
 * warning, condition, owner, summary, always label, or arguments shows nothing of its own, and a
 * call with no conditions shows no chips. The arguments' long lines wrap, or, while the root's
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
export declare class CallDecisions extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        calls: {
            attribute: false;
        };
        choices: {
            attribute: false;
        };
        busy: {
            type: BooleanConstructor;
            reflect: true;
        };
    };
    /** The calls waiting on a decision, in the order they show. */
    calls: readonly PendingCall[];
    /** Each call's choice so far, by the call's id. */
    choices: ReadonlyMap<string, Choice>;
    /** Whether the decisions are being sent, which holds every control; reflected to `busy`. */
    busy: boolean;
    constructor();
    render(): typeof nothing | TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-call-decisions": CallDecisions;
    }
}
