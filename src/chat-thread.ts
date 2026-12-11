// The chat thread, Lit with a shadow root: a conversation's items, in order, as an ordered list
// inside one frame that scrolls when its consumer constrains its block size. The items are a
// structural subset of Open Responses (spec 2026-04-24): messages, reasoning, function calls, and
// their outputs, by the spec's JSON field names, so a response's output or a conversation's
// history fits as it is; a sub-agent's result is an item of the thread's own, shaped as they are.
// A function call's output takes one field of the thread's own, its outcome: a label its host
// sets, such as "Ran", "Denied", or "Refused", shown on the output's line.
// Its `actions` map an item's id to the actions a message offers, buttons at the end of its header
// row, each press sent as `action` with the item's id and the action's name; its `captions` map an
// item's id to a caption under each of its images, and its `clipCaptions` to one under each of its
// audio clips; it holds no app state.
// An image part, in a message or a function output, shows only as a base64 data URL of a PNG, JPEG,
// GIF, or WebP image, within the thread's width and 24rem tall, its aspect kept.
// An audio part, in either, is go-ai's Open Responses client extension, `go-ai:input_audio`, and
// shows, as the browser's native player within the thread's width, only a WAV or MP3 clip's bytes
// in base64, which play from a data URL: a page whose Content-Security-Policy limits media allows
// `media-src data:`.
// Content slotted as `after` follows the items inside the frame. The thread's code blocks' long
// lines follow the reader's code-lines preference.
// See docs/internals.md

import {
  html,
  LitElement,
  nothing,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { repeat } from "lit/directives/repeat.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import glyphButton from "@standards-lab/web-foundation/glyph-button.css" with { type: "css" };
import motion from "@standards-lab/web-foundation/motion.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import { tryFormatJson } from "@standards-lab/web-foundation/format.js";
import { CodeLines } from "./code-lines.ts";
import { linkable, markdown } from "./markdown.ts";
import styles from "./chat-thread.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-chat-thread";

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
export type MessagePart =
  InputTextPart | OutputTextPart | RefusalPart | InputImagePart | InputAudioPart;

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
export type ThreadItem =
  MessageItem | ReasoningItem | FunctionCallItem | FunctionCallOutputItem | SubagentResultItem;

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

type LineItem = ReasoningItem | FunctionCallItem | FunctionCallOutputItem;

const IMAGE_URL = /^data:image\/(?:png|jpeg|gif|webp)(?:;[^;,]+)*;base64,[a-z0-9+/]+={0,2}$/i;

const CLIP_TYPES: ReadonlyMap<unknown, string> = new Map([
  ["wav", "audio/wav"],
  ["mp3", "audio/mpeg"],
]);

const BASE64 = /^[a-z0-9+/]+={0,2}$/i;

function pictured(part: InputImagePart): boolean {
  return typeof part.image_url === "string" && IMAGE_URL.test(part.image_url);
}

function playable(part: InputAudioPart): boolean {
  return (
    CLIP_TYPES.has(part.format) &&
    typeof part.data === "string" &&
    part.data.length % 4 === 0 &&
    BASE64.test(part.data)
  );
}

type MediaPart = InputImagePart | InputAudioPart;

type Checked = { type: string; source: unknown; format: unknown; url: string | undefined };

function urlOf(part: MediaPart): string | undefined {
  if (part.type === "input_image") return pictured(part) ? part.image_url : undefined;
  return playable(part) ? `data:${CLIP_TYPES.get(part.format)};base64,${part.data}` : undefined;
}

function filled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function optional(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function offered(action: ItemAction | undefined): action is ItemAction {
  return (
    filled(action?.name) &&
    filled(action.label) &&
    filled(action.accessibleName) &&
    optional(action.icon)
  );
}

function wellFormed(item: SubagentResultItem): boolean {
  return (
    filled(item.name) &&
    filled(item.status) &&
    optional(item.id) &&
    optional(item.href) &&
    optional(item.label) &&
    optional(item.content) &&
    optional(item.error)
  );
}

function pretty(text: string): string {
  const json = tryFormatJson(text);
  return json.ok ? json.text : text;
}

const STATUS_LABELS: Partial<Record<ItemStatus, string>> = {
  in_progress: "Streaming",
  incomplete: "Incomplete",
  failed: "Failed",
};

function atEnd(frame: HTMLElement, height = frame.scrollHeight): boolean {
  const zoom = Math.min((frame.currentCSSZoom as number | undefined) ?? 1, 1);
  return height - frame.clientHeight - frame.scrollTop <= 2 / zoom;
}

function end(frame: HTMLElement) {
  frame.scrollTop = frame.scrollHeight;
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
export class ChatThread extends LitElement {
  static styles = [reset, elements, utilities, glyphButton, motion, styles];

  static properties = {
    items: { attribute: false },
    actions: { attribute: false },
    captions: { attribute: false },
    clipCaptions: { attribute: false },
    verbose: { type: Boolean, reflect: true },
  } satisfies PropertyDeclarations;

  /** The conversation's items, oldest first. */
  declare items: readonly ThreadItem[];
  /** The actions each message offers, by the message's id. */
  declare actions: ReadonlyMap<string, readonly ItemAction[]>;
  /** The caption under each image of an item, by the item's id. */
  declare captions: ReadonlyMap<string, string>;
  /** The caption under each audio clip of an item, by the item's id. */
  declare clipCaptions: ReadonlyMap<string, string>;
  /** Whether reasoning, function calls, and their outputs show; reflected to `verbose`. */
  declare verbose: boolean;

  #checked = new Map<string, Checked>();

  #before = new Map<string, Checked>();

  #follow = false;

  #height = 0;

  #content: Element | null = null;

  #after: Element | null = null;

  #last: Element | null = null;

  #size = 0;

  #resized = new ResizeObserver(() => {
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
    if (!frame) return;
    const grew = this.#measured() !== this.#size;
    if (grew && atEnd(frame, this.#height)) end(frame);
    this.#seen(frame);
  });

  constructor() {
    super();
    new CodeLines(this);
    this.items = [];
    this.actions = new Map();
    this.captions = new Map();
    this.clipCaptions = new Map();
    this.verbose = false;
  }

  override connectedCallback() {
    super.connectedCallback();
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
    if (!frame) return;
    this.#content = null;
    this.#after = null;
    this.#observe(frame);
    this.#seen(frame);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#resized.disconnect();
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
    const before = changed.has("items")
      ? ((changed.get("items") as readonly ThreadItem[] | undefined) ?? [])
      : (this.items ?? []);
    const sent = (this.items ?? [])
      .slice(before.length)
      .some((item) => item?.type === "message" && item.role === "user");
    this.#follow =
      (changed.has("items") || changed.has("verbose")) &&
      (frame === null || before.length === 0 || sent || atEnd(frame) || atEnd(frame, this.#height));
  }

  protected override updated() {
    const follow = this.#follow;
    this.#follow = false;
    if (!this.isConnected) return;
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
    if (!frame) return;
    if (follow) end(frame);
    this.#observe(frame);
    this.#seen(frame);
  }

  #seen(frame: HTMLElement) {
    this.#height = frame.scrollHeight;
    this.#size = this.#measured();
  }

  #measured() {
    const height = (element: Element | null) => element?.getBoundingClientRect().height ?? 0;
    return height(this.#last) + height(this.#after);
  }

  #observe(frame: HTMLElement) {
    const content = frame.firstElementChild;
    this.#last = content?.matches("ol") ? content.lastElementChild : content;
    const after = frame.lastElementChild;
    if (after !== this.#after) {
      if (this.#after) this.#resized.unobserve(this.#after);
      this.#after = after;
      if (after) this.#resized.observe(after);
    }
    if (content === this.#content) return;
    if (this.#content) this.#resized.unobserve(this.#content);
    this.#content = content;
    if (content) this.#resized.observe(content);
  }

  #slotted = (event: Event) => {
    const slot = event.target as HTMLSlotElement;
    slot.parentElement!.hidden = slot.assignedElements().length === 0;
  };

  #status(status: ItemStatus | undefined) {
    const label = status ? STATUS_LABELS[status] : undefined;
    if (!label) return nothing;
    const dot =
      status === "in_progress"
        ? html`<span class="dot motion-pulse" aria-hidden="true"></span>`
        : nothing;
    return html`<span class="status text-nowrap ${status}">${dot}${label}</span>`;
  }

  #actions(id: string | undefined) {
    if (!id || !(this.actions instanceof Map)) return nothing;
    const actions: unknown = this.actions.get(id);
    const shown = Array.isArray(actions)
      ? (actions as (ItemAction | undefined)[]).filter(offered)
      : [];
    if (!shown.length) return nothing;
    return html`<span class="actions">${shown.map((action) => {
      const glyph = filled(action.icon);
      return html`<button
        type="button"
        class=${glyph ? "glyph-button action" : "text-action action text-nowrap"}
        aria-label=${action.accessibleName}
        ?disabled=${action.disabled === true}
        @click=${() => {
          if (action.disabled !== true)
            emit<ActionDetail>(this, "action", { id, name: action.name });
        }}
      >
        ${glyph ? unsafeHTML(action.icon) : action.label}
      </button>`;
    })}</span>`;
  }

  #caption(captions: unknown, id: string | undefined) {
    const caption: unknown = id && captions instanceof Map ? captions.get(id) : "";
    return html`<figcaption class="caption">${filled(caption) ? caption : ""}</figcaption>`;
  }

  #url(key: string, part: MediaPart): string | undefined {
    const { type } = part;
    const [source, format] =
      part.type === "input_image" ? [part.image_url, undefined] : [part.data, part.format];
    const before = this.#before.get(key);
    const same = before?.type === type && before.format === format && before.source === source;
    const url = same ? before.url : urlOf(part);
    this.#checked.set(key, { type, source, format, url });
    return url;
  }

  #media(type: MediaPart["type"], url: string, id: string | undefined, from = "") {
    if (type === "input_image") {
      return html`<figure class="media image">
        <img src=${url} alt=${`Image${from}`} />
        ${this.#caption(this.captions, id)}
      </figure>`;
    }
    return html`<figure class="media clip">
      <audio controls src=${url} aria-label=${`Clip${from}`}></audio>
      ${this.#caption(this.clipCaptions, id)}
    </figure>`;
  }

  #message(item: MessageItem, key: string) {
    const role = item.role === "user" ? "User" : "Assistant";
    const parts = (item.content ?? []).map((part, index) => {
      switch (part?.type) {
        case "input_text":
          return html`<div class="markdown">${markdown(part.text ?? "", { breaks: true, codeLines: true })}</div>`;
        case "output_text":
          return html`<div class="markdown">${markdown(part.text ?? "", { codeLines: true })}</div>`;
        case "refusal":
          return html`<p class="refusal">
            <strong class="label">Refusal</strong> <span>${part.refusal}</span>
          </p>`;
        case "input_image":
        case "go-ai:input_audio": {
          const url = this.#url(`${key}/${index}`, part);
          return url ? this.#media(part.type, url, item.id) : nothing;
        }
        default:
          return nothing;
      }
    });
    return html`<article
      class="message ${item.role}"
      aria-busy=${item.status === "in_progress" ? "true" : nothing}
    >
      <header class="meta text-quiet-s"><span class="role">${role}</span>${this.#status(item.status)}${this.#actions(item.id)}</header>
      <div class="content">${parts}</div>
    </article>`;
  }

  #line(item: LineItem, kind: string, names: TemplateResult[], described: TemplateResult[]) {
    const status = this.#status(item.status);
    const parts = [html`<span class="kind text-nowrap">${kind}</span>`, ...names];
    if (status !== nothing) parts.push(status);
    parts.push(...described);
    return parts.map((part, index) => (index ? html` ${part}` : part));
  }

  #details(
    item: LineItem,
    kind: string,
    names: TemplateResult[],
    body: unknown,
    described: TemplateResult[] = [],
  ) {
    return html`<details class="verbose ${item.type}">
      <summary class="text-quiet-s">${this.#line(item, kind, names, described)}</summary>
      <div class="content">${body}</div>
    </details>`;
  }

  #reasoning(item: ReasoningItem) {
    const parts = (parts: readonly ReasoningTextPart[] | undefined, type: string) =>
      (parts ?? []).filter((part) => part?.type === type);
    const summary = parts(item.summary, "summary_text")
      .map((part) => part.text ?? "")
      .join(" ")
      .trim();
    const content = parts(item.content, "reasoning_text");
    const thought = content.some((part) => part.text?.trim());
    const described = summary ? [html`<span class="summary-text">${summary}</span>`] : [];
    if (summary && !thought) {
      const gutter = html`<span class="gutter" aria-hidden="true"></span>`;
      const line = this.#line(item, "Reasoning", [], described);
      return html`<p class="verbose reasoning line text-quiet-s">${gutter}${line}</p>`;
    }
    return this.#details(
      item,
      "Reasoning",
      [],
      thought
        ? content.map((part) => html`<p class="text reasoning_text">${part.text}</p>`)
        : html`<p class="empty text-quiet-s">No reasoning text.</p>`,
      described,
    );
  }

  #call(item: FunctionCallItem) {
    const args = item.arguments ?? "";
    return this.#details(
      item,
      "Function call",
      [
        html`<code class="name text-break">${item.name}</code>`,
        html`<span class="id text-break">${item.call_id}</span>`,
      ],
      args.trim()
        ? html`<pre class="code-lines">${pretty(args)}</pre>`
        : html`<p class="empty text-quiet-s">No arguments.</p>`,
    );
  }

  #output(item: FunctionCallOutputItem, name: string | undefined, key: string) {
    const parts =
      typeof item.output === "string"
        ? [{ type: "input_text" as const, text: item.output }]
        : (item.output ?? []);
    const blocks: (string[] | { type: MediaPart["type"]; url: string })[] = [];
    for (const [index, part] of parts.entries()) {
      const last = blocks.at(-1);
      if (part?.type === "input_text") {
        if (Array.isArray(last)) last.push(part.text);
        else blocks.push([part.text]);
      } else if (part?.type === "input_image" || part?.type === "go-ai:input_audio") {
        const url = this.#url(`${key}/${index}`, part);
        if (url) blocks.push({ type: part.type, url });
      }
    }
    const from = name ? ` from ${name}` : "";
    const body = blocks.map((block) => {
      if (!Array.isArray(block)) return this.#media(block.type, block.url, item.id, from);
      const text = block.join("\n");
      return text.trim() ? html`<pre class="code-lines">${pretty(text)}</pre>` : nothing;
    });
    const outcome = filled(item.outcome)
      ? [html`<span class="outcome text-truncate" title=${item.outcome}>${item.outcome}</span>`]
      : [];
    return this.#details(
      item,
      "Function output",
      [
        ...(name ? [html`<code class="name text-break">${name}</code>`] : []),
        html`<span class="id text-break">${item.call_id}</span>`,
      ],
      body.some((block) => block !== nothing)
        ? body
        : html`<p class="empty text-quiet-s">No output.</p>`,
      outcome,
    );
  }

  #result(item: SubagentResultItem) {
    const label = item.label?.trim() ? item.label : item.href;
    const link = item.href?.trim()
      ? html`<p class="link">${
          linkable(item.href) ? html`<a rel="noreferrer" href=${item.href}>${label}</a>` : label
        }</p>`
      : nothing;
    const error = item.error?.trim() ? html`<p class="error">${item.error}</p>` : nothing;
    const content = item.content?.trim()
      ? html`<div class="markdown">${markdown(item.content, { codeLines: true })}</div>`
      : nothing;
    const empty =
      error === nothing && content === nothing
        ? html`<p class="empty text-quiet-s">No result.</p>`
        : nothing;
    return html`<details class="result">
      <summary class="text-quiet-s"
        ><span class="kind text-nowrap">Sub-agent</span> <span class="name text-break"
          >${item.name}</span
        > <span class="outcome text-nowrap">${item.status}</span></summary
      >
      <div class="content">${link}${error}${content}${empty}</div>
    </details>`;
  }

  render() {
    this.#before = this.#checked;
    this.#checked = new Map();
    const names = new Map<string, string>();
    const shown: { key: string; kind: string; view: TemplateResult }[] = [];
    (this.items ?? []).forEach((item, index) => {
      const key = item?.id ? `id:${item.id}` : `at:${index}`;
      switch (item?.type) {
        case "message":
          if (item.role === "user" || item.role === "assistant") {
            shown.push({ key, kind: item.role, view: this.#message(item, key) });
          }
          return;
        case "reasoning":
          if (this.verbose) shown.push({ key, kind: "verbose", view: this.#reasoning(item) });
          return;
        case "function_call":
          names.set(item.call_id, item.name);
          if (this.verbose) shown.push({ key, kind: "verbose", view: this.#call(item) });
          return;
        case "function_call_output":
          if (this.verbose) {
            shown.push({
              key,
              kind: "verbose",
              view: this.#output(item, names.get(item.call_id), key),
            });
          }
          return;
        case "subagent_result":
          if (wellFormed(item)) shown.push({ key, kind: "result", view: this.#result(item) });
          return;
      }
    });
    this.#before = new Map();
    return html`<div class="frame scroll-frame" tabindex="0" role="region" aria-label="Conversation">
      ${
        shown.length
          ? html`<ol class="thread list-bare">
            ${repeat(
              shown,
              ({ key }) => key,
              ({ kind, view }) => html`<li class="item ${kind}">${view}</li>`,
            )}
          </ol>`
          : html`<p class="empty-thread">No messages yet.</p>`
      }
      <div class="after" hidden><slot name="after" @slotchange=${this.#slotted}></slot></div>
    </div>`;
  }
}

define(tagName, ChatThread);

declare global {
  interface HTMLElementTagNameMap {
    "sl-chat-thread": ChatThread;
  }
}
