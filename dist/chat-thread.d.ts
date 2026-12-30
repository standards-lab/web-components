import { LitElement, type PropertyValues, type TemplateResult } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-chat-thread";
/**
 * An item's status: still being produced, finished, stopped before finishing, or failed. An
 * input item, a user's message, has none.
 */
export type ItemStatus = "in_progress" | "completed" | "incomplete" | "failed";
/** Text a user gave the model: an `input_text` part, rendered as Markdown, its line breaks kept. */
export interface InputTextPart {
    type: "input_text";
    text: string;
}
/** Text the model produced: an `output_text` part, rendered as Markdown. */
export interface OutputTextPart {
    type: "output_text";
    text: string;
}
/** The model's refusal to answer: a `refusal` part, shown as a labelled refusal. */
export interface RefusalPart {
    type: "refusal";
    refusal: string;
}
/**
 * An image a user, or a function's output, gave the model: an `input_image` part, by its
 * `image_url`, shown only when that is a base64 data URL of a PNG, JPEG, GIF, or WebP image, or a
 * URL, relative or absolute, of the page's own origin.
 */
export interface InputImagePart {
    type: "input_image";
    image_url: string;
    detail?: "auto" | "low" | "high";
}
/**
 * An audio clip a user, or a function's output, gave the model: a `go-ai:input_audio` part, go-ai's
 * Open Responses client extension, shown only when its `format` is `wav` or `mp3` and it gives the
 * clip: its `audio_url`, a field of the thread's own, or without one its `data`.
 */
export interface InputAudioPart {
    type: "go-ai:input_audio";
    /** The clip's bytes in base64; needed only without an `audio_url`. */
    data?: string;
    /** The clip's URL, relative or absolute, of the page's own origin, played in place of `data`. */
    audio_url?: string;
    format: "wav" | "mp3";
}
/**
 * A message's content part the thread shows; a part of any other type, or an image or a clip it
 * doesn't show, is skipped.
 */
export type MessagePart = InputTextPart | OutputTextPart | RefusalPart | InputImagePart | InputAudioPart;
/** A `message` item: content parts from the user or the assistant, with optional labels of the
 * thread's own. */
export interface MessageItem {
    type: "message";
    id?: string;
    role: "user" | "assistant";
    status?: ItemStatus;
    content: readonly MessagePart[];
    /** Short texts shown beside the role, in order, such as "/artifact-page" for the command the
     * message was sent with; one that isn't non-empty text is skipped. */
    labels?: readonly string[];
}
/** A text part of a reasoning item: `reasoning_text` in its content, `summary_text` in its
 * summary. */
export interface ReasoningTextPart {
    type: "reasoning_text" | "summary_text";
    text: string;
}
/** A `reasoning` item: the model's reasoning, as its content, its summary, or both. */
export interface ReasoningItem {
    type: "reasoning";
    id?: string;
    status?: ItemStatus;
    content?: readonly ReasoningTextPart[];
    summary?: readonly ReasoningTextPart[];
}
/** A `function_call` item: the model's call of a function, its arguments JSON text. */
export interface FunctionCallItem {
    type: "function_call";
    id?: string;
    status?: ItemStatus;
    call_id: string;
    name: string;
    arguments: string;
}
/**
 * An artifact a function output saved: its name and its version, counted from 1, which identify it,
 * and its URL, relative or absolute, of the page's own origin.
 */
export interface OutputArtifact {
    name: string;
    version: number;
    href: string;
}
/**
 * A `function_call_output` item: a call's result, a string or an array of input_text, input_image,
 * and go-ai:input_audio parts, with an optional outcome and artifacts of the thread's own.
 */
export interface FunctionCallOutputItem {
    type: "function_call_output";
    id?: string;
    status?: ItemStatus;
    call_id: string;
    output: string | readonly (InputTextPart | InputImagePart | InputAudioPart)[];
    /** A label for what came of the call, such as "Ran", "Denied", or "Refused", shown on the
     * output's line; one that isn't non-empty text shows nothing. */
    outcome?: string;
    /** The artifacts the call saved, each a link under the output's line; one whose name isn't
     * non-empty text, whose version isn't a whole number of 1 or more, or whose `href` isn't a URL of
     * the page's own origin, is skipped. */
    artifacts?: readonly OutputArtifact[];
}
/**
 * A `subagent_result` item: a sub-agent's result, by its display name and its status as text to
 * show, with an optional link, its `href` and `label`, and its Markdown `content` or its `error`.
 */
export interface SubagentResultItem {
    type: "subagent_result";
    id?: string;
    name: string;
    status: string;
    href?: string;
    label?: string;
    content?: string;
    error?: string;
}
/**
 * A `compaction` item: the place in the conversation before which the model reads a summary in
 * place of the messages, with the Markdown `summary` and the estimated tokens the model read before
 * and after it, each a whole number of 0 or more.
 */
export interface CompactionItem {
    type: "compaction";
    id?: string;
    summary?: string;
    tokens_before?: number;
    tokens_after?: number;
}
/**
 * An item the thread shows; an item of any other type, or a malformed sub-agent result or
 * compaction, is skipped.
 */
export type ThreadItem = MessageItem | ReasoningItem | FunctionCallItem | FunctionCallOutputItem | SubagentResultItem | CompactionItem;
/**
 * An action an item offers: its `name`, sent in `action`; its visible `label`; its
 * `accessibleName`, which begins with the label; an optional `icon`, a web-icons module's svg, its
 * default export, never a reader's input, which draws it as a glyph alone; and whether it is
 * `disabled`.
 */
export interface ItemAction {
    name: string;
    label: string;
    accessibleName: string;
    icon?: string;
    disabled?: boolean;
}
/** `action`'s detail: the item's id and the action's name. */
export interface ActionDetail {
    id: string;
    name: string;
}
/** `artifact`'s detail: the output's id, if it has one, and the artifact's name and version. */
export interface ArtifactDetail {
    id: string | undefined;
    name: string;
    version: number;
}
/**
 * Shows a conversation's items in order: a user's text as rendered Markdown with its line breaks
 * kept, the assistant's as rendered Markdown, and a refusal as a labelled refusal. A message still
 * in progress reads as streaming, and as its text grows it re-renders in place, the items above it
 * untouched; an incomplete or a failed message is labelled so. With `verbose` set, reasoning,
 * function calls, and their outputs show too, each collapsed in a native details; otherwise they
 * are hidden, but for the artifacts an output saved. A function call's output whose `outcome` is
 * non-empty text carries it on its line, after its kind, its call's name and id, and its status,
 * kept on one line and cut with an ellipsis, its whole text in its title, when longer than the
 * line. A reasoning item's line carries its summary after its kind and status, and its details
 * holds its content alone; with a summary and no content, the line stands alone, with nothing to
 * expand. A sub-agent's result shows in either mode, collapsed in a native details whose line reads
 * "Sub-agent", its name, and its status, and which holds its link, then its error or its content
 * rendered as Markdown; one whose name or status isn't non-empty text, or whose other fields aren't
 * text where given, is skipped; a blank link is none, and a link to a URL the Markdown wouldn't
 * link is its label alone. A compaction shows in either mode as a line across the thread, "Earlier
 * messages summarized", then, when it carries both estimates, its tokens before and after in the
 * locale's compact form, such as "96k → 18k tokens", which assistive technology reads as "96k to
 * 18k tokens". The line is the summary of a native details, collapsed, that holds the compaction's
 * summary rendered as Markdown; with no summary, or a blank one, it stands alone, with nothing to
 * expand. A compaction whose id or summary isn't text where given, or whose estimate isn't a whole
 * number of 0 or more where given, is skipped. Item and part types the thread doesn't know are
 * skipped. A word longer than the thread's line breaks to fit, except in a Markdown table, whose
 * cells keep their words whole and which scrolls sideways in its own box when wider than the
 * thread, and in a code block while the root's `data-code-lines` is `scroll`. A code block, a
 * function call's arguments, a function output, or a fenced or indented block in Markdown, wraps
 * its long lines by default, so nothing scrolls sideways at any width; while the root's
 * `data-code-lines` is `scroll`, each line stays whole and the block scrolls sideways in its own
 * box. The thread mirrors the root's attribute onto itself and follows its changes.
 *
 * A message's `labels` show beside its role, before its status, each as plain text after a middle
 * dot. A label too long for the rest of the line moves to the next one whole, and breaks inside
 * only when it is longer than a line, so it is never cut. One that isn't non-empty text is skipped,
 * and a message with no labels shows its role alone.
 *
 * `actions` maps a message's id to the actions it offers, each a button at the end of its header
 * row, after its role and status, always shown. An action with an `icon` is a glyph button showing
 * that icon alone, with no hint; one without is a quiet text button showing its label. Each is
 * named by its `accessibleName`. A press sends `action`, bubbling and composed, with the item's id
 * and the action's name; a disabled action is drawn disabled and sends nothing. The actions keep to
 * the header row's line while it has room, and wrap together onto a line of their own when it
 * hasn't. A message with no id, or none in the map, shows no actions, and an action whose name,
 * label, or accessible name isn't non-empty text, or whose icon isn't text, is skipped. The thread
 * holds no state of the app's and binds no key.
 *
 * The `artifacts` of a function call's output show as a list of links under its line, each the
 * artifact's name and its version, such as "chart.png v2". They follow one another on one line and
 * wrap when it is full. They show while the output is folded and while it is open, and with
 * `verbose` unset, when the output's line is hidden, in the output's place in the conversation. A
 * plain press, by pointer or Enter, sends `artifact`, bubbling, composed, and cancelable, with the
 * item's id, undefined when it has none, and the artifact's name and version. A host that shows the
 * artifact itself calls `preventDefault()`; otherwise the browser follows the link. A press with a
 * modifier key or the middle button is the browser's own and sends nothing. A name longer than the
 * line wraps, and a version never breaks. An artifact whose name isn't non-empty text, whose
 * version isn't a whole number of 1 or more, or whose `href` isn't a URL of the page's own origin,
 * is skipped.
 *
 * An `input_image` part, in a message or among a function output's parts, shows as an image in its
 * place among the text, named "Image", or in an output "Image from" its call's name; it shows only
 * when its `image_url` is a base64 data URL of a PNG, JPEG, GIF, or WebP image, or a URL of the
 * page's own origin, and any other, such as another origin's URL or an SVG's data URL, is skipped
 * as an unknown part is. An image is at most the thread's width, or its bubble's, and 24rem tall,
 * its aspect kept, never cropped or stretched. `captions` maps an item's id to a caption shown
 * under each of its images; a caption that isn't non-empty text shows none. Each image reserves one
 * line for its caption whether captioned or not, so a one-line caption set later moves nothing.
 *
 * A `go-ai:input_audio` part, in a message or among a function output's parts, shows as a clip in
 * its place among the text, the browser's native audio player with its controls, named "Clip", or
 * in an output "Clip from" its call's name; it shows only when its `format` is `wav` or `mp3` and
 * its `audio_url` is a URL of the page's own origin, or without an `audio_url` its `data` is
 * non-empty base64, padded as the standard form is, and any other is skipped as an unknown part is.
 * A clip plays only when the reader plays it, and one that is playing plays on, never reloaded, as
 * items are added, text streams in, or a caption is set. A player is the browser's own size,
 * narrower where the thread or its bubble is, its room the same before the clip loads as after.
 * `clipCaptions` maps an item's id to a caption shown under each of its clips, by `captions`'
 * rules, each clip reserving its line, so an item with both an image and a clip shows each its own.
 *
 * A URL of the page's own origin is one that, resolved against the document's base, is an http or
 * https URL of that origin with no credentials. One that fails to load, such as a file the server
 * no longer has, shows "Image can't be shown" or "Clip can't be played" in its place, its caption
 * kept, until its URL changes or its item shows anew, which tries again. An image by URL has its
 * height only once its size arrives: until then it reserves one line, the room that text takes, and
 * its caption's, and a clip's text takes its player's room. When an item's data becomes a URL in
 * the same part, the image shown stays until the new one loads, and a clip loads its URL anew, so
 * one that is playing stops, back at its start. A page whose Content-Security-Policy limits images
 * or media allows `'self'` in `img-src` and `media-src` for the URLs, and `data:` only while it
 * gives the thread data.
 *
 * The items are an ordered list of articles, not a log: order is the thread's meaning, and a list
 * tells assistive technology how many items there are and where each sits. A log's live region
 * would announce every word of a streaming reply; a consumer that wants an announcement adds a
 * status of its own.
 *
 * The children slotted as `after`, such as a form the conversation waits on, sit in the frame after
 * the items, so they scroll with them.
 *
 * When its consumer constrains its block size, the frame scrolls, and it follows the newest item,
 * as the event log does: an update, an item added or a streaming reply's text grown, scrolls the
 * frame to its end while the reader is at its end, within a pixel or two, so a reader who scrolled
 * up keeps their place as the reply streams on, and one who scrolls back to the end is followed
 * again. A conversation reads from its newest item, so the first items shown open at the end, and a
 * user's message added to the end, the one the reader just sent, alone or with the reply's first
 * text, brings the frame to its end wherever the reader was. The last item grown with no update, a
 * details the reader opens in it or an image that loads, and the slotted children added or grown,
 * are followed the same way: while the reader is at the frame's end, its end stays in view, and a
 * reader who scrolled up keeps their place. An image that loads in an item above the last is
 * followed so too, and a reader who scrolled up keeps their place by the browser's scroll
 * anchoring. Nothing else that grows above the last item is followed: a details the reader opens
 * there behaves natively, the summary clicked staying where it was and its content opening below
 * it, and leaves the reader short of the end. The scroll is instant, never smooth, under any motion
 * preference. The thread follows only in its own frame: unconstrained, it is as tall as its content
 * and its consumer's scroll moves it, which the thread never scrolls, so a consumer that wants it
 * followed holds it to a height.
 *
 * `showItem(index)` brings an item's start to the top of the frame instead, for a host that opens a
 * conversation at one of its turns. Everything above goes on from there: a reply that grows leaves
 * the reader in place unless they are at the frame's end, and a message they send brings them to
 * it.
 */
export declare class ChatThread extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        items: {
            attribute: false;
        };
        actions: {
            attribute: false;
        };
        captions: {
            attribute: false;
        };
        clipCaptions: {
            attribute: false;
        };
        verbose: {
            type: BooleanConstructor;
            reflect: true;
        };
    };
    /** The conversation's items, oldest first. */
    items: readonly ThreadItem[];
    /** The actions each message offers, by the message's id. */
    actions: ReadonlyMap<string, readonly ItemAction[]>;
    /** The caption under each image of an item, by the item's id. */
    captions: ReadonlyMap<string, string>;
    /** The caption under each audio clip of an item, by the item's id. */
    clipCaptions: ReadonlyMap<string, string>;
    /** Whether reasoning, function calls, and their outputs show; reflected to `verbose`. */
    verbose: boolean;
    constructor();
    connectedCallback(): void;
    disconnectedCallback(): void;
    /**
     * Brings the start of the item at `index` in `items` to the top of the frame, or as near it as
     * the end of the conversation allows, at once and without animation. Called directly after
     * `items` is set, it renders them first and wins over opening at the end. It moves no focus and
     * scrolls no box but the frame. True when it did; false for an index with no item, an item that
     * isn't shown, such as a function call without `verbose`, a thread that isn't in the document, or
     * one whose frame is only as tall as its content, as one not held to a height is.
     */
    showItem(index: number): boolean;
    protected willUpdate(changed: PropertyValues<this>): void;
    protected updated(): void;
    render(): TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-chat-thread": ChatThread;
    }
}
