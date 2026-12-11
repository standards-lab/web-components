// The composer, Lit with a shadow root: a multi-line text field and its send control, which a
// stop control replaces while the app is busy. It binds no key: Enter, Shift+Enter, and Escape
// belong to the app, so the field does only what a native textarea does, and an app that sends on
// a key calls send(), the one implementation of the send rules, which the send control calls too.
// While `accept` names a media type, it takes files of those types as attachments, through an
// attach control's file picker or pasted into the field, shown as a strip of named chips above the
// field, each removable, and sent with the text; a file of another type, past `maxFiles`, or larger
// than its media type's limit in `maxFileSizes`, or `maxFileSize` where that has none, is refused
// with its reason shown beside the strip.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import glyphButton from "@standards-lab/web-foundation/glyph-button.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import { formatBytes } from "@standards-lab/web-foundation/format.js";
import paperclip from "@standards-lab/web-icons/octicon/paperclip-16";
import x from "@standards-lab/web-icons/octicon/x-16";
import styles from "./composer.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-composer";

/** `send`'s detail: the field's text, as typed, and the attached files, in order. */
export interface SendDetail {
  text: string;
  files: File[];
}

/** `stop`'s detail: empty. */
export type StopDetail = Record<string, never>;

const MAX_ROWS = 8;

type Refusal = { file: File } & (
  { reason: "type" | "count" } | { reason: "size"; largest: number }
);

function limit(value: unknown, whole: boolean): number {
  return typeof value === "number" && value > 0 && (!whole || Number.isInteger(value))
    ? value
    : Infinity;
}

function typesOf(accept: unknown): string[] {
  return typeof accept === "string"
    ? accept
        .split(",")
        .map((type) => type.trim().toLowerCase())
        .filter((type) => type !== "")
    : [];
}

function matches(pattern: string, file: File): boolean {
  const type = file.type.toLowerCase();
  return pattern.endsWith("/*") ? type.startsWith(pattern.slice(0, -1)) : type === pattern;
}

function largestOf(sizes: unknown, otherwise: unknown, file: File): number {
  const matching = Object.entries(sizes ?? {})
    .map(([pattern, size]): [string, unknown] => [pattern.trim().toLowerCase(), size])
    .filter(([pattern]) => matches(pattern, file));
  const entry = matching.find(([pattern]) => !pattern.endsWith("/*")) ?? matching[0];
  return limit(entry ? entry[1] : otherwise, false);
}

function rowsOf(value: unknown): number {
  return Number.isInteger(value) && (value as number) >= 1
    ? Math.min(value as number, MAX_ROWS)
    : 1;
}

/**
 * A multi-line text field and a send control. Activating send sends `send` with the field's text
 * and clears the field; send is disabled while the text is empty or whitespace. While `busy`, a
 * stop control takes send's place, in the same footprint, and sends `stop`; the field still takes
 * typing, so the next message can be drafted, but nothing is sent. While `disabled`, nothing can be
 * typed, sent, or stopped. The field grows with its text from `min-rows` (`minRows`) lines, one by
 * default, to eight, then scrolls, and never shrinks below `min-rows`, so a placeholder of that
 * many lines keeps its height as typing begins; a value that isn't a whole number of one or more
 * counts as one, and one above eight as eight.
 *
 * `send()` does what activating send does, so an app that binds a key to sending calls it rather
 * than repeating the rules: it does nothing while the text is empty or whitespace, or the composer
 * is busy or disabled. `value` is the field's text, kept in step with typing, so the app reads a
 * draft or sets one; it sends no event as the text changes. The field is named by `label`, in a
 * label kept for assistive technology and visually hidden, since a composer's place in a chat
 * shows what it is for. An optional `description` gives the field an accessible description, also
 * visually hidden, for what a placeholder shows only while the field is empty or shows in glyphs a
 * screen reader reads poorly, such as the keys that send; empty, the field has no description.
 *
 * Attachments are offered while `accept`, a comma-separated list of media types such as
 * `image/png, image/jpeg`, a `type/*` matching every subtype, names one; empty, the default, the
 * composer takes no files and shows as without attachments. Then an attach control, a glyph button
 * named "Attach files" showing a paperclip, before the field, opens the native file picker limited
 * to those types, and files pasted into the field are attached too, the pasted text, if any, still
 * pasted. Each attached file shows as a chip in a strip above the field, its name on one line and
 * cut with an ellipsis, its whole name in its title, when longer than the strip; the chips wrap as
 * a row, and each has a remove control named "Remove" and the file's name. A file of a type not
 * accepted, larger than `maxFileSize` (`max-file-size`) bytes, or past `maxFiles` (`max-files`)
 * files attached, is not attached; its name and the reason show under the strip until the next
 * attachment or send, in a status region a screen reader announces, a repeated refusal included,
 * and which takes no room while empty. A limit that isn't a positive number, a whole one for
 * `maxFiles`, is none. `maxFileSizes` sets a limit per media type: an object that maps a media type
 * or a `type/*`, matched as `accept` matches, to a limit in bytes. An exact type wins over a
 * `type/*`, `maxFileSize` is the limit for a type no entry matches, and a type whose entry isn't a
 * positive number has no limit, not even `maxFileSize`. A file refused for its size names the limit
 * that refused it. `send` carries the files with the text, and sending clears the strip; the files
 * never make text sendable alone. `files` is the attached files, which the app reads or sets, such
 * as to restore them with a draft.
 *
 * Focus never rests on a disabled control: when the button turns disabled while it holds focus,
 * as stop activated with the field empty becomes send once the app clears busy, focus moves to the
 * field, where the reader writes next. Removing a chip moves focus to the next chip's remove
 * control, or the previous one's when it was the last, or the field when it was the only one.
 */
export class Composer extends LitElement {
  static styles = [reset, elements, utilities, glyphButton, styles];

  static properties = {
    value: { type: String },
    placeholder: { type: String },
    label: { type: String },
    description: { type: String },
    minRows: { type: Number, attribute: "min-rows" },
    busy: { type: Boolean, reflect: true },
    disabled: { type: Boolean, reflect: true },
    accept: { type: String },
    maxFiles: { type: Number, attribute: "max-files" },
    maxFileSize: { type: Number, attribute: "max-file-size" },
    maxFileSizes: { attribute: false },
    files: { attribute: false },
    refusals: { state: true },
    held: { state: true },
  } satisfies PropertyDeclarations;

  /** The field's text; typing updates it, and setting it sets the field's. */
  declare value: string;
  /** The field's placeholder, shown while it is empty. */
  declare placeholder: string;
  /** The field's accessible name, in a visually hidden label. */
  declare label: string;
  /** The field's accessible description, in a visually hidden element; none while empty. */
  declare description: string;
  /** The fewest lines the field shows, empty or not; `min-rows`, 1 by default. */
  declare minRows: number;
  /** Whether the app is answering: stop replaces send; reflected to `busy`. */
  declare busy: boolean;
  /** Disables the field and the control; reflected to `disabled`. */
  declare disabled: boolean;
  /** The media types attachments may have, comma-separated; empty offers no attachments. */
  declare accept: string;
  /** The most files attached at once, `max-files`; none by default. */
  declare maxFiles: number | undefined;
  /** The largest file attached, in bytes, `max-file-size`; none by default. */
  declare maxFileSize: number | undefined;
  /** The largest file attached of each media type or `type/*`, in bytes; none set by default. */
  declare maxFileSizes: Readonly<Record<string, number>> | undefined;
  /** The attached files, in order; attaching and removing update it, and setting it sets them. */
  declare files: readonly File[];
  declare private refusals: readonly Refusal[];
  declare private held: number | undefined;
  #told = 0;
  #telling: Promise<void> = Promise.resolve();

  constructor() {
    super();
    this.value = "";
    this.placeholder = "";
    this.label = "Message";
    this.description = "";
    this.minRows = 1;
    this.busy = false;
    this.disabled = false;
    this.accept = "";
    this.maxFiles = undefined;
    this.maxFileSize = undefined;
    this.maxFileSizes = undefined;
    this.files = [];
    this.refusals = [];
    this.held = undefined;
  }

  get #field(): HTMLTextAreaElement | null {
    return this.renderRoot.querySelector("textarea");
  }

  get #sendable(): boolean {
    return !this.disabled && !this.busy && (this.value ?? "").trim() !== "";
  }

  get #attaching(): boolean {
    return !this.disabled && typesOf(this.accept).length > 0;
  }

  #input(e: Event): void {
    this.value = (e.target as HTMLTextAreaElement).value;
  }

  #attach(files: File[]): void {
    const types = typesOf(this.accept);
    const most = limit(this.maxFiles, true);
    const attached = [...(this.files ?? [])];
    const refusals: Refusal[] = [];
    for (const file of files) {
      const largest = largestOf(this.maxFileSizes, this.maxFileSize, file);
      if (!types.some((type) => matches(type, file))) refusals.push({ file, reason: "type" });
      else if (file.size > largest) refusals.push({ file, reason: "size", largest });
      else if (attached.length >= most) refusals.push({ file, reason: "count" });
      else attached.push(file);
    }
    this.files = attached;
    this.#tell(refusals);
  }

  #tell(refusals: Refusal[]): void {
    const told = ++this.#told;
    const region = this.renderRoot.querySelector<HTMLElement>(".refusals");
    if (!region || !refusals.length || !this.refusals.length) {
      this.held = undefined;
      this.refusals = refusals;
      return;
    }
    this.held = region.getBoundingClientRect().height;
    this.refusals = [];
    this.#telling = new Promise<void>((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    ).then(() => {
      if (told !== this.#told) return;
      this.held = undefined;
      this.refusals = refusals;
    });
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    await super.getUpdateComplete();
    await this.#telling;
    return super.getUpdateComplete();
  }

  #pick(): void {
    if (this.#attaching) this.renderRoot.querySelector<HTMLInputElement>("#picker")?.click();
  }

  #picked(e: Event): void {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = "";
    if (this.#attaching && files.length) this.#attach(files);
  }

  #paste(e: ClipboardEvent): void {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!this.#attaching || !files.length) return;
    if (!e.clipboardData?.types.includes("text/plain")) e.preventDefault();
    this.#attach(files);
  }

  async #remove(index: number): Promise<void> {
    const files = [...(this.files ?? [])];
    files.splice(index, 1);
    this.files = files;
    await this.updateComplete;
    const removes = this.renderRoot.querySelectorAll<HTMLButtonElement>(".remove");
    (removes[Math.min(index, removes.length - 1)] ?? this.#field)?.focus();
  }

  /**
   * Does what activating send does: clears the field and the attachments, sends `send` with the
   * text and the files, refocuses.
   */
  send(): void {
    if (!this.#sendable) return;
    const text = this.value;
    const files = [...(this.files ?? [])];
    this.value = "";
    this.files = [];
    this.#tell([]);
    emit<SendDetail>(this, "send", { text, files });
    this.#field?.focus();
  }

  #stop(): void {
    if (this.busy && !this.disabled) emit<StopDetail>(this, "stop", {});
  }

  protected override updated() {
    const button = this.renderRoot.querySelector<HTMLButtonElement>(".action");
    if (button?.disabled && this.shadowRoot?.activeElement === button) this.#field?.focus();
  }

  #reason(refusal: Refusal) {
    switch (refusal.reason) {
      case "type":
        return html`isn't an accepted type:
          ${typesOf(this.accept).map(
            (type, index) => html`${index ? ", " : ""}<span class="text-nowrap">${type}</span>`,
          )}`;
      case "size":
        return html`is larger than
          <span class="text-nowrap">${formatBytes(refusal.largest)}</span>`;
      case "count":
        return html`is past the limit of
          <span class="text-nowrap">${limit(this.maxFiles, true)} files</span>`;
    }
  }

  #attachments() {
    if (typesOf(this.accept).length === 0) return nothing;
    const files = this.files ?? [];
    const refusals = this.refusals ?? [];
    return html`${
      files.length
        ? html`<ul class="attachments list-bare" aria-label="Attachments">
          ${repeat(
            files,
            (file) => file,
            (file, index) => html`<li class="attachment">
              <span class="name text-truncate" title=${file.name}>${file.name}</span>
              <button
                type="button"
                class="glyph-button remove"
                aria-label="Remove ${file.name}"
                ?disabled=${this.disabled}
                @click=${() => this.#remove(index)}
              >
                ${unsafeHTML(x)}
              </button>
            </li>`,
          )}
        </ul>`
        : nothing
    }<div
      class="refusals"
      role="status"
      style=${styleMap({ "min-block-size": this.held === undefined ? undefined : `${this.held}px` })}
    >${
      refusals.length
        ? html`<ul class="list-bare">
          ${refusals.map(
            (refusal) => html`<li class="refusal">
              <span class="name text-truncate" title=${refusal.file.name}>${refusal.file.name}</span>
              <span class="reason">${this.#reason(refusal)}</span>
            </li>`,
          )}
        </ul>`
        : nothing
    }</div>`;
  }

  #attachControl() {
    if (typesOf(this.accept).length === 0) return nothing;
    return html`<button
        type="button"
        class="glyph-button attach"
        aria-label="Attach files"
        interestfor="attach-hint"
        aria-description=""
        ?disabled=${this.disabled}
        @click=${this.#pick}
      >
        ${unsafeHTML(paperclip)}
      </button>
      <div id="attach-hint" class="glyph-hint" popover="hint" aria-hidden="true">Attach files</div>
      <input
        id="picker"
        type="file"
        multiple
        hidden
        accept=${typesOf(this.accept).join(",")}
        ?disabled=${this.disabled}
        @change=${this.#picked}
      />`;
  }

  render() {
    const busy = this.busy;
    const described = (this.description ?? "") !== "";
    return html`<label class="visually-hidden" for="field">${this.label}</label>
      ${
        described
          ? html`<span class="visually-hidden" id="description">${this.description}</span>`
          : nothing
      }
      ${this.#attachments()}
      <div class="composer">
        ${this.#attachControl()}
        <textarea
          id="field"
          rows="1"
          style=${styleMap({ "--min-rows": String(rowsOf(this.minRows)) })}
          .value=${live(this.value ?? "")}
          placeholder=${this.placeholder ?? ""}
          aria-describedby=${described ? "description" : nothing}
          ?disabled=${this.disabled}
          @input=${this.#input}
          @paste=${this.#paste}
        ></textarea>
        <button
          type="button"
          class="action alternatives ${busy ? "stop" : "send"}"
          ?disabled=${busy ? this.disabled : !this.#sendable}
          @click=${busy ? this.#stop : this.send}
        >
          <span aria-hidden=${busy ? "true" : nothing}>Send</span>
          <span aria-hidden=${busy ? nothing : "true"}>Stop</span>
        </button>
      </div>`;
  }
}

define(tagName, Composer);

declare global {
  interface HTMLElementTagNameMap {
    "sl-composer": Composer;
  }
}
