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
 * `image_url`, shown only when that is a base64 data URL of a PNG, JPEG, GIF, or WebP image.
 */
export interface InputImagePart {
    type: "input_image";
    image_url: string;
    detail?: "auto" | "low" | "high";
}
/**
 * An audio clip a user, or a function's output, gave the model: a `go-ai:input_audio` part, go-ai's
 * Open Responses client extension, shown only when its `data` is the clip's bytes in base64 and its
 * `format` is `wav` or `mp3`.
 */
export interface InputAudioPart {
    type: "go-ai:input_audio";
    data: string;
    format: "wav" | "mp3";
}
/**
 * A message's content part the thread shows; a part of any other type, or an image or a clip it
 * doesn't show, is skipped.
 */
export type MessagePart = InputTextPart | OutputTextPart | RefusalPart | InputImagePart | InputAudioPart;
/** A `message` item: content parts from the user or the assistant. */
export interface MessageItem {
    type: "message";
    id?: string;
    role: "user" | "assistant";
    status?: ItemStatus;
    content: readonly MessagePart[];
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
 * A `function_call_output` item: a call's result, a string or an array of input_text, input_image,
 * and go-ai:input_audio parts, with an optional outcome of the thread's own.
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
 * An item the thread shows; an item of any other type, or a malformed sub-agent result, is skipped.
 */
export type ThreadItem = MessageItem | ReasoningItem | FunctionCallItem | FunctionCallOutputItem | SubagentResultItem;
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
/**
 * Shows a conversation's items in order: a user's text as rendered Markdown with its line breaks
 * kept, the assistant's as rendered Markdown, and a refusal as a labelled refusal. A message still
 * in progress reads as streaming, and as its text grows it re-renders in place, the items above it
 * untouched; an incomplete or a failed message is labelled so. With `verbose` set, reasoning,
 * function calls, and their outputs show too, each collapsed in a native details; otherwise they
 * are hidden. A function call's output whose `outcome` is non-empty text carries it on its line,
 * after its kind, its call's name and id, and its status, kept on one line and cut with an
 * ellipsis, its whole text in its title, when longer than the line. A reasoning item's line carries
 * its summary after its kind and status, and its details holds its content alone; with a summary
 * and no content, the line stands alone, with nothing to expand. A sub-agent's result shows in
 * either mode, collapsed in a native details whose line reads "Sub-agent", its name, and its
 * status, and which holds its link, then its error or its content rendered as Markdown; one whose
 * name or status isn't non-empty text, or whose other fields aren't text where given, is skipped; a
 * blank link is none, and a link to a URL the Markdown wouldn't link is its label alone. Item and
 * part types the thread doesn't know are skipped. A word longer than the thread's line breaks to
 * fit, except in a Markdown table, whose cells keep their words whole and which scrolls sideways in
 * its own box when wider than the thread, and in a code block while the root's `data-code-lines`
 * is `scroll`. A code block, a function call's arguments, a function output, or a fenced or
 * indented block in Markdown, wraps its long lines by default, so nothing scrolls sideways at any
 * width; while the root's `data-code-lines` is `scroll`, each line stays whole and the block
 * scrolls sideways in its own box. The thread mirrors the root's attribute onto itself and follows
 * its changes.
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
 * An `input_image` part, in a message or among a function output's parts, shows as an image in
 * its place among the text, named "Image", or in an output "Image from" its call's name; it shows
 * only when its `image_url` is a base64 data URL of a PNG, JPEG, GIF, or WebP image, and any other,
 * such as an http URL or an SVG, is skipped as an unknown part is. An image is at most the thread's
 * width, or its bubble's, and 24rem tall, its aspect kept, never cropped or stretched. `captions`
 * maps an item's id to a caption shown under each of its images; a caption that isn't non-empty
 * text shows none. Each image reserves one line for its caption whether captioned or not, so a
 * one-line caption set later moves nothing.
 *
 * A `go-ai:input_audio` part, in a message or among a function output's parts, shows as a clip in
 * its place among the text, the browser's native audio player with its controls, named "Clip", or
 * in an output "Clip from" its call's name; it shows only when its `format` is `wav` or `mp3` and
 * its `data` is non-empty base64, padded as the standard form is, and any other is skipped as an
 * unknown part is. A clip plays only when the reader plays it, and one that is playing plays on,
 * never reloaded, as items are added, text streams in, or a caption is set. A player is the
 * browser's own size, narrower where the thread or its bubble is, its room the same before the clip
 * loads as after. `clipCaptions` maps an item's id to a caption shown under each of its clips, by
 * `captions`' rules, each clip reserving its line, so an item with both an image and a clip shows
 * each its own. A clip plays from a data URL, so a page whose Content-Security-Policy limits media
 * allows `media-src data:`.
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
 * text, brings the frame to its end wherever the reader was. The last item grown with no update,
 * a details the reader opens in it or an image that loads, and the slotted children added or
 * grown, are followed the same way: while the reader is at the frame's end, its end stays in view,
 * and a reader who scrolled up keeps their place. Only the last item's growth follows: an item
 * above it grown, a details the reader opens there, behaves natively, the summary clicked staying
 * where it was and its content opening below it, and leaves the reader short of the end. The
 * scroll is instant, never smooth, under any motion preference.
 * The thread follows only in its own frame: unconstrained, it is as tall as its content and its
 * consumer's scroll moves it, which the thread never scrolls, so a consumer that wants it followed
 * holds it to a height.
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
    protected willUpdate(changed: PropertyValues<this>): void;
    protected updated(): void;
    render(): TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-chat-thread": ChatThread;
    }
}
