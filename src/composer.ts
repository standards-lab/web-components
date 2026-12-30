// The composer, Lit with a shadow root: a multi-line text field and its send control, which a
// stop control replaces while the app is busy. It binds no key: Enter, Shift+Enter, and Escape
// belong to the app, so the field does only what a native textarea does, and an app that sends on
// a key calls send(), the one implementation of the send rules, which the send control calls too.
// Given `commands`, it offers them in a list over what is above the field, opened by a / typed as
// the first character or by a control beside the field. Only while the list is open does the
// composer handle keys, the arrows, Enter, Tab, and Escape, and no listener on the element hears
// the ones it used. The command picked shows as a removable chip and is sent with the text.
// While `accept` names a media type, it takes files of those types as attachments, through an
// attach control's file picker or pasted into the field, shown as a strip of named chips above the
// field, each removable, and sent with the text; a file of another type, past `maxFiles`, or larger
// than its media type's limit in `maxFileSizes`, or `maxFileSize` where that has none, is refused
// with its reason shown beside the strip.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations, type PropertyValues } from "lit";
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
import commandPalette from "@standards-lab/web-icons/octicon/command-palette-16";
import paperclip from "@standards-lab/web-icons/octicon/paperclip-16";
import x from "@standards-lab/web-icons/octicon/x-16";
import styles from "./composer.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-composer";

/** A command the composer offers: its short name, and where it comes from and what it does. */
export interface Command {
  /** What tells it apart from the others; a later command with the same id isn't offered. */
  id: string;
  name: string;
  source?: string;
  description?: string;
}

/** `send`'s detail: the text as typed, the attached files in order, and the one chosen command. */
export interface SendDetail {
  text: string;
  files: File[];
  chosen: Command[];
}

/** `commands-open`'s detail: empty. */
export type CommandsOpenDetail = Record<string, never>;

/** `stop`'s detail: empty. */
export type StopDetail = Record<string, never>;

const MAX_ROWS = 8;

const SLASH = "/";

type Query = { end: number; live: boolean };

type Selected = { start: number; end: number };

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

function isCommand(value: unknown): value is Command {
  const { id, name, source, description } = (value ?? {}) as Record<string, unknown>;
  return (
    [id, name].every((text) => typeof text === "string" && text.trim() !== "") &&
    [source, description].every((text) => text === undefined || typeof text === "string")
  );
}

function commandsOf(value: unknown): Command[] {
  const commands = new Map<string, Command>();
  for (const command of Array.isArray(value) ? value.filter(isCommand) : []) {
    if (!commands.has(command.id)) commands.set(command.id, command);
  }
  return [...commands.values()];
}

function narrowed(commands: readonly Command[], query: string): Command[] {
  const sought = query.toLowerCase();
  const has = (text: string | undefined) => (text ?? "").toLowerCase().includes(sought);
  return [
    ...commands.filter(({ name }) => has(name)),
    ...commands.filter(({ name, description }) => !has(name) && has(description)),
  ];
}

function startsCommand(e: InputEvent, text: string, caret: number): boolean {
  return (
    e.inputType.startsWith("insert") &&
    !["insertFromPaste", "insertFromDrop"].includes(e.inputType) &&
    text.startsWith(SLASH) &&
    text.slice(0, caret) === e.data
  );
}

function queryAfter(
  e: InputEvent,
  query: Query | undefined,
  selected: Selected | undefined,
  before: string,
  text: string,
  caret: number,
): Query | undefined {
  const starts = startsCommand(e, text, caret);
  if (starts && !query?.live) return { end: caret, live: true };
  const untold = /^history|Drag$|Drop$/.test(e.inputType);
  if (!query || !selected || untold || !text.startsWith(SLASH)) return undefined;
  const grown = text.length - before.length;
  const shifted = query.end + grown;
  if (e.isComposing || e.inputType.includes("Composition")) {
    const inside = selected.end <= query.end && text.endsWith(before.slice(query.end));
    return inside ? { ...query, end: shifted } : undefined;
  }
  const from = Math.min(selected.start, caret);
  const to = Math.max(selected.end, from - grown);
  const inserted = text.slice(from, to + grown);
  const told = text === before.slice(0, from) + inserted + before.slice(to);
  if (!told || (from === 0 && !starts)) return undefined;
  return from > query.end ? query : { ...query, end: Math.max(from + inserted.length, shifted) };
}

function rowsOf(value: unknown): number {
  return Number.isInteger(value) && (value as number) >= 1
    ? Math.min(value as number, MAX_ROWS)
    : 1;
}

/**
 * A multi-line text field and a send control. Activating send sends `send` with the field's text
 * and clears the field; send is disabled while the text is empty or whitespace and no command is
 * chosen. While `busy`, a stop control takes send's place, in the same footprint, and sends `stop`;
 * the field still takes typing, so the next message can be drafted, but nothing is sent. While
 * `disabled`, nothing can be typed, sent, or stopped. The field grows with its text from `min-rows`
 * (`minRows`) lines, one by default, to eight, then scrolls, and never shrinks below `min-rows`, so
 * a placeholder of that many lines keeps its height as typing begins; a value that isn't a whole
 * number of one or more counts as one, and one above eight as eight.
 *
 * `send()` does what activating send does, so an app that binds a key to sending calls it rather
 * than repeating the rules: it does nothing while send is disabled, or the composer is busy or
 * disabled. `focus()` puts the cursor in the field. `value` is the field's text, kept in step with
 * typing, so the app reads a draft or sets one; it sends no event as the text changes. The field is
 * named by `label`, in a label kept for assistive technology and visually hidden, since a
 * composer's place in a chat shows what it is for. An optional `description` gives the field an
 * accessible description, also visually hidden, for what a placeholder shows only while the field
 * is empty or shows in glyphs a screen reader reads poorly, such as the keys that send; empty, the
 * field has no description.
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
 * Commands are offered while `commands`, a list of `Command`s, holds one; an entry whose `id` or
 * `name` isn't non-empty text, or whose `source` or `description` is given and isn't text, is left
 * out. With none, the default, the composer shows as without commands. A control, a glyph button
 * named "Choose a command", before the field, and a / typed as the field's first character each
 * open a list of them over what is above the field, moving nothing, as wide as the composer, about
 * five rows tall, scrolling inside, and never taller than what is visible above the field, so a
 * host keeps room there. A row shows the command's name, its `source` at the row's end, and its
 * `description`, each cut to one line. All that was typed after the /, wherever the caret is in it,
 * narrows the list, ignoring case, to the commands whose names hold it, then those whose
 * descriptions do; with none the list closes and the text stays, as does text that was pasted or
 * set. A draft the / was typed in front of is no part of that, and typing in it closes the list. An
 * edit that reaches from the / text into the draft leaves the rest of the draft as the draft. Text
 * pasted into the / text, even text cut from the draft, becomes part of it. After an undo, a redo,
 * or another edit whose place in the text isn't certain, the list closes and what was typed after
 * the / counts as a draft. Typing on after Escape opens nothing, and the control then opens the
 * list narrowed by the / text when a command matches it. Opened by the control over a draft, the
 * list holds every command, and typing anything but a first / closes it. `commands-open` goes out
 * each time the list opens, so the app can read its commands again; setting `commands` while the
 * list is open keeps the current row while its command is there.
 *
 * While the list is open, focus stays in the field, the up and down arrows move the current row,
 * Enter or Tab picks it, as a click on any row does, and Escape closes the list. Those keys, and
 * the repeats of one held down, reach no listener on the composer or above it, but for a capturing
 * one above it. A key pressed with a modifier or while an input method composes is left alone, as
 * is every key while the list is closed. A pick removes the / and all that was typed or pasted
 * after it, leaves a draft that follows, and shows the command as a chip before the files', in
 * place of any before it. `chosen` is the chosen command as a list of at most one, which the app
 * reads or sets. A chosen command can be sent with no text, and while busy one can be picked for
 * the next message. `send` carries it, and sending clears it. The list is a listbox the field
 * controls, its current row the field's active descendant, and a status region tells the count of
 * commands and the pick.
 *
 * Focus never rests on a disabled control: when the button turns disabled while it holds focus,
 * as stop activated with the field empty becomes send once the app clears busy, focus moves to the
 * field, where the reader writes next. Removing a chip moves focus to the next chip's remove
 * control, or the previous one's when it was the last, or the field when it was the only one, and
 * removing the command's chip moves it to the field.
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
    commands: { attribute: false },
    chosen: { attribute: false },
    listed: { state: true },
    current: { state: true },
    announced: { state: true },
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
  /** The commands offered, in order; none by default. */
  declare commands: readonly Command[];
  /** The chosen command, a list of at most one; picking, removing, and setting it update it. */
  declare chosen: readonly Command[];
  declare private listed: boolean;
  declare private current: string | undefined;
  declare private announced: string;
  declare private refusals: readonly Refusal[];
  declare private held: number | undefined;
  #told = 0;
  #telling: Promise<void> = Promise.resolve();
  #offered: Command[] = [];
  #found: Command[] = [];
  #text = "";
  #query: Query | undefined;
  #selected: Selected | undefined;
  #opened: AbortController | undefined;
  #used: string | undefined;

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
    this.commands = [];
    this.chosen = [];
    this.listed = false;
    this.current = undefined;
    this.announced = "";
    this.refusals = [];
    this.held = undefined;
    this.addEventListener("keydown", this.#keydown, { capture: true });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.listed = false;
    this.#opened?.abort();
    this.#opened = undefined;
  }

  get #field(): HTMLTextAreaElement | null {
    return this.renderRoot.querySelector("textarea");
  }

  get #sendable(): boolean {
    const filled = (this.value ?? "").trim() !== "" || commandsOf(this.chosen).length > 0;
    return !this.disabled && !this.busy && filled;
  }

  get #attaching(): boolean {
    return !this.disabled && typesOf(this.accept).length > 0;
  }

  get #typed(): number {
    return this.#query?.live ? this.#query.end : 0;
  }

  #querying(caret: number): boolean {
    return this.#typed > 0 && caret <= this.#typed;
  }

  #beforeInput(e: InputEvent): void {
    const { selectionStart: start, selectionEnd: end } = e.target as HTMLTextAreaElement;
    this.#selected = { start, end };
  }

  #input(e: InputEvent): void {
    const field = e.target as HTMLTextAreaElement;
    const caret = field.selectionEnd;
    this.#query = queryAfter(e, this.#query, this.#selected, this.#text, field.value, caret);
    this.#selected = undefined;
    this.value = this.#text = field.value;
    this.current = undefined;
    this.listed = this.#querying(caret);
  }

  #toggle(): void {
    const open = !this.listed;
    this.#field?.focus();
    if (open) {
      const end = this.#query?.end ?? 0;
      const live = narrowed(this.#offered, this.#text.slice(1, end)).length > 0;
      this.#query = end > 0 ? { end, live } : undefined;
      this.current = undefined;
    }
    this.listed = open;
  }

  #dismiss(): void {
    if (this.#query) this.#query = { ...this.#query, live: false };
    this.listed = false;
  }

  #close(): void {
    this.#query = undefined;
    this.listed = false;
  }

  #choose(command: Command | undefined): void {
    if (!command) return;
    const field = this.#field;
    const typed = this.#typed;
    this.#close();
    this.chosen = [command];
    this.announced = `${command.name} chosen`;
    field?.focus();
    if (!typed) return;
    this.value = this.#text = this.#text.slice(typed);
    void this.updateComplete.then(() => field?.setSelectionRange(0, 0));
  }

  async #unchoose(): Promise<void> {
    this.chosen = [];
    this.announced = "";
    await this.updateComplete;
    this.#field?.focus();
  }

  #move(step: number): void {
    const { length } = this.#found;
    const at = this.#found.findIndex(({ id }) => id === this.current);
    this.current = this.#found[(at + step + length) % length]?.id;
  }

  #keydown(e: KeyboardEvent): void {
    if (e.composedPath()[0] !== this.#field || e.isComposing || e.keyCode === 229) return;
    if (!e.repeat) this.#used = undefined;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!this.listed && this.#used !== e.key) return;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        this.#move(e.key === "ArrowDown" ? 1 : -1);
        break;
      case "Enter":
      case "Tab":
        this.#used = e.key;
        if (!e.repeat) this.#choose(this.#found.find(({ id }) => id === this.current));
        break;
      case "Escape":
        this.#used = e.key;
        if (!e.repeat) this.#dismiss();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  #keepFocus(e: MouseEvent): void {
    e.preventDefault();
  }

  #fit(): boolean {
    const list = this.renderRoot.querySelector<HTMLElement>(".commands");
    const row = this.renderRoot.querySelector(".composer");
    if (!list || !row) return false;
    const above = row.getBoundingClientRect().top - (visualViewport?.offsetTop ?? 0);
    const room = `${Math.max(above, 0)}px`;
    if (list.style.getPropertyValue("--room") === room) return false;
    list.style.setProperty("--room", room);
    return true;
  }

  #reveal(): void {
    const list = this.renderRoot.querySelector<HTMLElement>(".commands");
    const current = list?.querySelector<HTMLElement>("[aria-selected=true]");
    if (!list || !current) return;
    const { offsetTop: top, offsetHeight: height } = current;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + height > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.min(top, top + height - list.clientHeight);
    }
  }

  #show(): void {
    const list = this.renderRoot.querySelector<HTMLElement>(".commands");
    const hint = this.renderRoot.querySelector<HTMLElement>("#commands-hint");
    if (hint?.matches(":popover-open")) hint.hidePopover();
    list?.showPopover();
    this.#opened = new AbortController();
    const { signal } = this.#opened;
    const fit = () => {
      if (this.#fit()) this.#reveal();
    };
    visualViewport?.addEventListener("resize", fit, { signal });
    visualViewport?.addEventListener("scroll", fit, { signal });
    window.addEventListener("resize", fit, { signal });
    window.addEventListener("scroll", fit, { signal, capture: true, passive: true });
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
    const removes = this.renderRoot.querySelectorAll<HTMLButtonElement>(".file > .remove");
    (removes[Math.min(index, removes.length - 1)] ?? this.#field)?.focus();
  }

  /**
   * Puts the cursor in the field, with the browser's focus `options`, also before the element's
   * first render, which it then does at once. A disabled composer, and one that isn't in the
   * document, take no focus.
   */
  override focus(options?: FocusOptions): void {
    if (!this.isConnected) return;
    this.performUpdate();
    this.#field?.focus(options);
  }

  /**
   * Does what activating send does: clears the field, the attachments, and the chosen command,
   * sends `send` with the text, the files, and the command, refocuses.
   */
  send(): void {
    if (!this.#sendable) return;
    const text = this.value;
    const files = [...(this.files ?? [])];
    const chosen = commandsOf(this.chosen).slice(0, 1);
    this.#close();
    this.value = "";
    this.files = [];
    this.chosen = [];
    this.announced = "";
    this.#tell([]);
    emit<SendDetail>(this, "send", { text, files, chosen });
    this.#field?.focus();
  }

  #stop(): void {
    if (this.busy && !this.disabled) emit<StopDetail>(this, "stop", {});
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("chosen")) {
      const chosen = commandsOf(this.chosen).slice(0, 1);
      if (chosen.length !== this.chosen?.length) this.chosen = chosen;
    }
    if ((this.value ?? "") !== this.#text) {
      this.#text = this.value ?? "";
      this.#close();
    }
    if (changed.has("commands")) {
      this.#offered = commandsOf(this.commands);
      const field = this.#field;
      const focused = field !== null && this.shadowRoot?.activeElement === field;
      if (focused && this.#querying(field.selectionEnd)) this.listed = true;
    }
    if (!this.listed) return;
    this.announced = "";
    this.#found = narrowed(this.#offered, this.#text.slice(1, this.#typed || 1));
    if (this.disabled || this.#found.length === 0) this.listed = false;
    else if (!this.#found.some(({ id }) => id === this.current)) this.current = this.#found[0].id;
  }

  protected override updated(changed: PropertyValues) {
    if (this.listed && !this.#opened) {
      this.#show();
      this.#fit();
      this.#reveal();
      emit<CommandsOpenDetail>(this, "commands-open", {});
    } else if (!this.listed && this.#opened) {
      this.renderRoot.querySelector<HTMLElement>(".commands")?.hidePopover();
      this.#opened.abort();
      this.#opened = undefined;
    } else if (
      this.listed &&
      (this.#fit() || ["value", "current", "commands"].some((name) => changed.has(name)))
    ) {
      this.#reveal();
    }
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

  #strip() {
    const [command] = commandsOf(this.chosen);
    const files = typesOf(this.accept).length === 0 ? [] : (this.files ?? []);
    if (!command && files.length === 0) return nothing;
    const label = !command ? "Attachments" : files.length ? "Command and attachments" : "Command";
    return html`<ul class="attachments list-bare" aria-label=${label}>
      ${
        command
          ? html`<li class="attachment command">
            <span
              class="name text-truncate"
              title=${command.source ? `${command.name}, ${command.source}` : command.name}
              >${SLASH}${command.name}</span
            >
            <button
              type="button"
              class="glyph-button remove"
              aria-label="Remove ${command.name}"
              ?disabled=${this.disabled}
              @click=${this.#unchoose}
            >
              ${unsafeHTML(x)}
            </button>
          </li>`
          : nothing
      }
      ${repeat(
        files,
        (file) => file,
        (file, index) => html`<li class="attachment file">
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
    </ul>`;
  }

  #refusals() {
    if (typesOf(this.accept).length === 0) return nothing;
    const refusals = this.refusals ?? [];
    return html`<div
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

  #row(command: Command) {
    const { id, name, source, description } = command;
    const current = id === this.current;
    return html`<div
      class="row"
      role="option"
      id=${this.#rowId(id)}
      aria-selected=${current ? "true" : "false"}
      aria-label=${source ? `${name}, ${source}` : name}
      aria-description=${description || nothing}
      @click=${() => this.#choose(command)}
    >
      <span class="head">
        <span class="name text-truncate" title=${name}>${name}</span>
        ${
          source
            ? html`<span class="source text-truncate text-quiet-s" title=${source}>${source}</span>`
            : nothing
        }
      </span>
      ${
        description
          ? html`<span class="text-truncate text-quiet-s" title=${description}>${description}</span>`
          : nothing
      }
    </div>`;
  }

  #rowId(id: string | undefined): string {
    return `command-${this.#offered.findIndex((command) => command.id === id)}`;
  }

  #list() {
    if (this.#offered.length === 0) return nothing;
    const found = this.listed ? this.#found : [];
    const count = `${found.length} ${found.length === 1 ? "command" : "commands"}`;
    return html`<div
        class="commands"
        id="commands"
        role="listbox"
        aria-label="Commands"
        popover="manual"
        tabindex="-1"
        @mousedown=${this.#keepFocus}
      >
        ${repeat(
          found,
          ({ id }) => id,
          (command) => this.#row(command),
        )}
      </div>
      <p class="visually-hidden announced" role="status">${this.listed ? count : this.announced}</p>`;
  }

  #commandControl() {
    if (this.#offered.length === 0) return nothing;
    return html`<button
        type="button"
        class="glyph-button offer"
        aria-label="Choose a command"
        aria-haspopup="listbox"
        aria-expanded=${this.listed ? "true" : "false"}
        aria-controls="commands"
        interestfor="commands-hint"
        aria-description=""
        ?disabled=${this.disabled}
        @mousedown=${this.#keepFocus}
        @click=${this.#toggle}
      >
        ${unsafeHTML(commandPalette)}
      </button>
      <div id="commands-hint" class="glyph-hint" popover="hint" aria-hidden="true">
        Choose a command
      </div>`;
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
    const offers = this.#offered.length > 0;
    return html`<label class="visually-hidden" for="field">${this.label}</label>
      ${
        described
          ? html`<span class="visually-hidden" id="description">${this.description}</span>`
          : nothing
      }
      ${this.#strip()}${this.#refusals()}
      <div class="composer">
        ${this.#attachControl()}${this.#commandControl()}
        <textarea
          id="field"
          rows="1"
          style=${styleMap({ "--min-rows": String(rowsOf(this.minRows)) })}
          .value=${live(this.value ?? "")}
          placeholder=${this.placeholder ?? ""}
          aria-describedby=${described ? "description" : nothing}
          aria-autocomplete=${offers ? "list" : nothing}
          aria-haspopup=${offers ? "listbox" : nothing}
          aria-controls=${offers ? "commands" : nothing}
          aria-activedescendant=${this.listed ? this.#rowId(this.current) : nothing}
          ?disabled=${this.disabled}
          @beforeinput=${this.#beforeInput}
          @input=${this.#input}
          @paste=${this.#paste}
          @blur=${() => (this.listed = false)}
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
      </div>
      ${this.#list()}`;
  }
}

define(tagName, Composer);

declare global {
  interface HTMLElementTagNameMap {
    "sl-composer": Composer;
  }
}
