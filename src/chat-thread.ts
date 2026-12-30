// The chat thread, Lit with a shadow root: a conversation's items, in order, as an ordered list
// inside one frame that scrolls when its consumer constrains its block size. The items are a
// structural subset of Open Responses (spec 2026-04-24): messages, reasoning, function calls, and
// their outputs, by the spec's JSON field names, so a response's output or a conversation's history
// fits as it is. The thread adds a sub-agent's result and a compaction as items, labels as a field
// of a message, an outcome and the artifacts saved as fields of a function call's output, and a URL
// as a field of `go-ai:input_audio`, go-ai's Open Responses client extension.
// It shows images and audio clips, with captions, from base64 data or from a URL of the page's own
// origin. A press of a message's action sends `action`, and of an output's artifact `artifact`.
// `showItem` opens the thread at one of its items instead of its end.
// Content slotted as `after` follows the items inside the frame, and the code blocks' long lines
// follow the reader's code-lines preference. The thread holds no app state.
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
export type MessagePart =
  InputTextPart | OutputTextPart | RefusalPart | InputImagePart | InputAudioPart;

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
export type ThreadItem =
  | MessageItem
  | ReasoningItem
  | FunctionCallItem
  | FunctionCallOutputItem
  | SubagentResultItem
  | CompactionItem;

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

type LineItem = ReasoningItem | FunctionCallItem | FunctionCallOutputItem;

const IMAGE_URL = /^data:image\/(?:png|jpeg|gif|webp)(?:;[^;,]+)*;base64,[a-z0-9+/]+={0,2}$/i;

const CLIP_TYPES: ReadonlyMap<unknown, string> = new Map([
  ["wav", "audio/wav"],
  ["mp3", "audio/mpeg"],
]);

const BASE64 = /^[a-z0-9+/]+={0,2}$/i;

type MediaPart = InputImagePart | InputAudioPart;

type Given = { field: "image_url" | "audio_url" | "data"; source: unknown; format?: unknown };

type Checked = Given & { url: string | undefined; failed: boolean };

function given(part: MediaPart): Given {
  if (part.type === "input_image") return { field: "image_url", source: part.image_url };
  const { audio_url, data, format } = part;
  if (audio_url !== undefined) return { field: "audio_url", source: audio_url, format };
  return { field: "data", source: data, format };
}

function sameOrigin(source: unknown): string | undefined {
  const url = filled(source) ? URL.parse(source, document.baseURI) : null;
  if (url?.origin !== window.origin) return undefined;
  const web = url.protocol === "http:" || url.protocol === "https:";
  return web && url.username === "" && url.password === "" ? url.href : undefined;
}

function urlOf({ field, source, format }: Given): string | undefined {
  if (field === "image_url") {
    return typeof source === "string" && IMAGE_URL.test(source) ? source : sameOrigin(source);
  }
  const type = CLIP_TYPES.get(format);
  if (type === undefined) return undefined;
  if (field === "audio_url") return sameOrigin(source);
  return typeof source === "string" && source.length % 4 === 0 && BASE64.test(source)
    ? `data:${type};base64,${source}`
    : undefined;
}

function fetched(url: string): boolean {
  return !/^data:/i.test(url);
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

function saved(artifact: OutputArtifact | undefined): artifact is OutputArtifact {
  return (
    filled(artifact?.name) &&
    Number.isSafeInteger(artifact.version) &&
    artifact.version >= 1 &&
    sameOrigin(artifact.href) !== undefined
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

function estimate(value: unknown): value is number | undefined {
  return value === undefined || (Number.isSafeInteger(value) && (value as number) >= 0);
}

function compacted(item: CompactionItem): boolean {
  return (
    optional(item.id) &&
    optional(item.summary) &&
    estimate(item.tokens_before) &&
    estimate(item.tokens_after)
  );
}

const COMPACT = new Intl.NumberFormat(undefined, { notation: "compact" });

function count(tokens: number): string {
  return COMPACT.format(tokens).replace("K", "k");
}

const GUTTER = html`<span class="gutter" aria-hidden="true"></span>`;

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

function held(frame: HTMLElement): boolean {
  const content = Math.max(
    ...[...frame.children].map((child) => {
      const { offsetTop, offsetHeight } = child as HTMLElement;
      return offsetTop + offsetHeight;
    }),
  );
  return Math.abs(frame.clientHeight - content) > 1;
}

function place(frame: HTMLElement, item: HTMLElement) {
  frame.scrollTop = item.offsetTop;
}

function natural(image: HTMLImageElement): string {
  return `${image.naturalWidth}x${image.naturalHeight}`;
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

  #images = new Map<HTMLImageElement, string>();

  #ended = false;

  #places: number[] = [];

  #shown: HTMLElement | null = null;

  #resized = new ResizeObserver(() => {
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
    if (!frame) return;
    if (this.#grew()) {
      if (this.#shown) place(frame, this.#shown);
      else if (this.#atEnd(frame)) end(frame);
    }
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

  /**
   * Brings the start of the item at `index` in `items` to the top of the frame, or as near it as
   * the end of the conversation allows, at once and without animation. Called directly after
   * `items` is set, it renders them first and wins over opening at the end. It moves no focus and
   * scrolls no box but the frame. True when it did; false for an index with no item, an item that
   * isn't shown, such as a function call without `verbose`, a thread that isn't in the document, or
   * one whose frame is only as tall as its content, as one not held to a height is.
   */
  showItem(index: number): boolean {
    if (!this.isConnected) return false;
    this.performUpdate();
    const frame = this.renderRoot.querySelector<HTMLElement>(".frame")!;
    this.#reveal(frame.querySelector("slot")!);
    const list = frame.querySelector(".thread");
    const item = list?.children[this.#places.indexOf(index)] as HTMLElement | undefined;
    if (!item || !held(frame)) return false;
    place(frame, item);
    this.#seen(frame);
    this.#shown = item;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.#shown === item) this.#shown = null;
      }),
    );
    return true;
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
      (changed.has("items") || changed.has("verbose") || this.#grew()) &&
      (frame === null || before.length === 0 || sent || this.#atEnd(frame));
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
    this.#ended = atEnd(frame);
    const images = [...this.renderRoot.querySelectorAll("img")];
    this.#images = new Map(
      images.filter((image) => image.checkVisibility()).map((image) => [image, natural(image)]),
    );
  }

  #grew() {
    return (
      this.#measured() !== this.#size ||
      [...this.#images].some(([image, size]) => natural(image) !== size)
    );
  }

  #atEnd(frame: HTMLElement) {
    return atEnd(frame) || (this.#ended && atEnd(frame, this.#height));
  }

  #scrolled = (event: Event) => {
    this.#ended = this.#atEnd(event.currentTarget as HTMLElement);
  };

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
    this.#reveal(event.target as HTMLSlotElement);
  };

  #reveal(slot: HTMLSlotElement) {
    slot.parentElement!.hidden = slot.assignedElements().length === 0;
  }

  #status(status: ItemStatus | undefined) {
    const label = status ? STATUS_LABELS[status] : undefined;
    if (!label) return nothing;
    const dot =
      status === "in_progress"
        ? html`<span class="dot motion-pulse" aria-hidden="true"></span>`
        : nothing;
    return html`<span class="status text-nowrap ${status}">${dot}${label}</span>`;
  }

  #labels(labels: unknown) {
    const shown = Array.isArray(labels) ? labels.filter(filled) : [];
    return shown.map((label) => html`<span class="label text-break">${label}</span>`);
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

  #check(key: string, part: MediaPart): Checked {
    const now = given(part);
    const before = this.#before.get(key);
    const same =
      before?.field === now.field && before.format === now.format && before.source === now.source;
    const { url, failed } = same ? before : { url: urlOf(now), failed: false };
    const checked = { ...now, url, failed };
    this.#checked.set(key, checked);
    return checked;
  }

  #media(part: MediaPart, key: string, id: string | undefined, from = "") {
    const { url, failed } = this.#check(key, part);
    if (url === undefined) return nothing;
    const fail = () => {
      const checked = this.#checked.get(key);
      if (checked?.url !== url || !fetched(url)) return;
      checked.failed = true;
      this.requestUpdate();
    };
    if (part.type === "input_image") {
      return html`<figure class="media image">
        <div class="picture ${fetched(url) ? "fetched" : ""}">${
          failed
            ? html`<p class="unshown text-quiet-s">Image can't be shown</p>`
            : html`<img src=${url} alt=${`Image${from}`} @error=${fail} />`
        }</div>
        ${this.#caption(this.captions, id)}
      </figure>`;
    }
    return html`<figure class="media clip">
      ${
        failed
          ? html`<div class="alternatives">
              <audio controls aria-hidden="true"></audio>
              <p class="unshown text-quiet-s">Clip can't be played</p>
            </div>`
          : html`<audio controls src=${url} aria-label=${`Clip${from}`} @error=${fail}></audio>`
      }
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
        case "go-ai:input_audio":
          return this.#media(part, `${key}/${index}`, item.id);
        default:
          return nothing;
      }
    });
    return html`<article
      class="message ${item.role}"
      aria-busy=${item.status === "in_progress" ? "true" : nothing}
    >
      <header class="meta text-quiet-s"><span class="role">${role}</span>${this.#labels(item.labels)}${this.#status(item.status)}${this.#actions(item.id)}</header>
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
      const line = this.#line(item, "Reasoning", [], described);
      return html`<p class="verbose reasoning line text-quiet-s">${GUTTER}${line}</p>`;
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
    const from = name ? ` from ${name}` : "";
    const blocks: (string[] | TemplateResult)[] = [];
    for (const [index, part] of parts.entries()) {
      const last = blocks.at(-1);
      if (part?.type === "input_text") {
        if (Array.isArray(last)) last.push(part.text);
        else blocks.push([part.text]);
      } else if (part?.type === "input_image" || part?.type === "go-ai:input_audio") {
        const media = this.#media(part, `${key}/${index}`, item.id, from);
        if (media !== nothing) blocks.push(media);
      }
    }
    const body = blocks.map((block) => {
      if (!Array.isArray(block)) return block;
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

  #artifacts(item: FunctionCallOutputItem) {
    const artifacts: unknown = item.artifacts;
    const shown = Array.isArray(artifacts)
      ? (artifacts as (OutputArtifact | undefined)[]).filter(saved)
      : [];
    if (!shown.length) return nothing;
    return html`<ul class="artifacts list-bare" aria-label="Saved artifacts">${shown.map(
      ({ name, version, href }) =>
        html`<li><a
          href=${sameOrigin(href)}
          @click=${(event: MouseEvent) => this.#press(event, { id: item.id, name, version })}
          >${name}&nbsp;<span class="version text-nowrap">v${version}</span></a
        ></li>`,
    )}</ul>`;
  }

  #press(event: MouseEvent, detail: ArtifactDetail) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const artifact = new CustomEvent("artifact", {
      detail,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    if (!this.dispatchEvent(artifact)) event.preventDefault();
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

  #compaction(item: CompactionItem) {
    const { tokens_before: before, tokens_after: after } = item;
    const estimates =
      before !== undefined && after !== undefined
        ? html` <span class="estimates"
            ><span class="text-nowrap">${count(before)}</span> <span class="reduced text-nowrap"
              >${count(after)} tokens</span
            ></span
          >`
        : nothing;
    const line = html`<span class="kind">Earlier messages summarized</span>${estimates}`;
    if (!item.summary?.trim()) {
      return html`<p class="line text-quiet-s">${GUTTER}${line}</p>`;
    }
    return html`<details>
      <summary class="text-quiet-s">${line}</summary>
      <div class="content markdown">${markdown(item.summary, { codeLines: true })}</div>
    </details>`;
  }

  render() {
    this.#before = this.#checked;
    this.#checked = new Map();
    const names = new Map<string, string>();
    const shown: { index: number; key: string; kind: string; view: TemplateResult }[] = [];
    (this.items ?? []).forEach((item, index) => {
      const key = item?.id ? `id:${item.id}` : `at:${index}`;
      switch (item?.type) {
        case "message":
          if (item.role === "user" || item.role === "assistant") {
            shown.push({ index, key, kind: item.role, view: this.#message(item, key) });
          }
          return;
        case "reasoning":
          if (this.verbose)
            shown.push({ index, key, kind: "verbose", view: this.#reasoning(item) });
          return;
        case "function_call":
          names.set(item.call_id, item.name);
          if (this.verbose) shown.push({ index, key, kind: "verbose", view: this.#call(item) });
          return;
        case "function_call_output": {
          const artifacts = this.#artifacts(item);
          if (!this.verbose && artifacts === nothing) return;
          const output = this.verbose ? this.#output(item, names.get(item.call_id), key) : nothing;
          shown.push({
            index,
            key,
            kind: this.verbose ? "verbose" : "saved",
            view: html`${output}${artifacts}`,
          });
          return;
        }
        case "subagent_result":
          if (wellFormed(item))
            shown.push({ index, key, kind: "result", view: this.#result(item) });
          return;
        case "compaction":
          if (compacted(item))
            shown.push({ index, key, kind: "compaction", view: this.#compaction(item) });
          return;
      }
    });
    this.#before = new Map();
    this.#places = shown.map(({ index }) => index);
    return html`<div class="frame scroll-frame" tabindex="0" role="region" aria-label="Conversation" @scroll=${this.#scrolled}>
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
