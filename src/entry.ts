// Entry, Lit with a shadow root: one directory or file of a document hierarchy, as a row that is a
// button.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import { formatBytes, formatDate } from "@standards-lab/web-foundation/format.js";
import directory from "@standards-lab/web-icons/octicon/file-directory-16";
import { contentIcon } from "./content-icon.ts";
import styles from "./entry.css" with { type: "css" };
import row from "./row.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-entry";

/**
 * The fields of a directory the entry renders; a go-web-service Directory fits it. `details`, short
 * texts of the host's own, show in order before the date, a blank one nowhere.
 */
export interface DirectoryItem {
  id: string;
  name: string;
  status: string;
  updated_at: string;
  details?: readonly string[] | null;
}

/**
 * The fields of a file the entry renders; a go-web-service File fits it. `size` is null until
 * the file's write completes. `type_label`, such as "PDF", shows in place of `content_type` unless
 * it is blank.
 */
export interface FileItem extends DirectoryItem {
  size: number | null;
  content_type: string;
  type_label?: string | null;
}

/** What the entry shows: a directory, or a file, told apart by its `content_type`. */
export type EntryItem = DirectoryItem | FileItem;

/**
 * The hue the entry's status takes, by the components' status vocabulary: `active`, in progress,
 * the accent hook's, as sl-stage-timeline's active stage; `complete`, green, as its complete
 * stage; `incomplete`, orange, as sl-chat-thread's incomplete item; and `failed`, red, as a failed
 * stage, item, or upload. The status's text says the state; the tone marks it to the eye.
 */
export type StatusTone = "active" | "complete" | "incomplete" | "failed";

/** `open`'s detail: the entry's id and kind. */
export interface OpenDetail {
  id: string;
  kind: "directory" | "file";
}

function kindOf(item: EntryItem): OpenDetail["kind"] {
  return "content_type" in item ? "file" : "directory";
}

function renderType(contentType: string) {
  const parts = contentType.split(/(?<=[/.+-])/);
  return parts.map((part, i) => (i === 0 ? part : html`<wbr aria-hidden="true" />${part}`));
}

function filled(text: unknown): text is string {
  return typeof text === "string" && text.trim() !== "";
}

/**
 * Shows one entry as the row sheet's row: its icon, a directory's or its content type's; its name;
 * its status, directly after the name, a blank one leaving nothing; and a quiet line of a file's
 * size, absent while it is pending, and its type, the item's `details`, and the date it was last
 * updated, whose whole time the `datetime` attribute keeps. Its kind, "file" or "directory", is
 * visually hidden after the status, so the button's accessible name says which it is. Activating it
 * sends `open` with its id and kind. `selected` tints the row and draws a bar at its inline start,
 * a mark to the eye only: the consumer that selects it says so to assistive technology, as
 * sl-document-list does with aria-current on its item. `statusTone`, reflected to the `status-tone`
 * attribute, shows the status in a status hue; with none, or a value outside StatusTone, it stays
 * muted. The tone is the consumer's reading of the status, not the item's data, so the item keeps
 * its API's shape. `--row-inset`, set on it or an ancestor, is the row's inline inset.
 */
export class Entry extends LitElement {
  static styles = [reset, elements, utilities, row, styles];

  static properties = {
    item: { attribute: false },
    selected: { type: Boolean, reflect: true },
    statusTone: { type: String, reflect: true, attribute: "status-tone" },
  } satisfies PropertyDeclarations;

  /** The directory or file shown; nothing renders while it is null. */
  declare item: EntryItem | null;
  /** Marks the entry as the selected one; reflected to the `selected` attribute. */
  declare selected: boolean;
  /** The status's hue, or null for the muted default; reflected to the `status-tone` attribute. */
  declare statusTone: StatusTone | null;

  constructor() {
    super();
    this.item = null;
    this.selected = false;
    this.statusTone = null;
  }

  #open(): void {
    if (this.item !== null) {
      emit<OpenDetail>(this, "open", { id: this.item.id, kind: kindOf(this.item) });
    }
  }

  render() {
    const item = this.item;
    if (item === null) return nothing;
    const file = "content_type" in item ? item : null;
    const icon = file ? contentIcon(file.content_type) : directory;
    const tone = this.statusTone ? `row-status-${this.statusTone}` : "";
    return html`
      <div class="row ${this.selected ? "row-selected" : ""}">
        <button type="button" class="row-main" @click=${this.#open}>
          <span class="row-icon">${unsafeHTML(icon)}</span>
          <span class="row-words">
            <span class="row-name">${item.name}</span>
            ${
              filled(item.status)
                ? html`<span class="row-status ${tone}">${item.status}</span>`
                : nothing
            }
            <span class="kind visually-hidden">${kindOf(item)}</span>
            <span class="row-quiet">
              ${
                file && file.size !== null
                  ? html`<span class="row-part size text-nowrap">${formatBytes(file.size)}</span>`
                  : nothing
              }
              ${file ? this.#type(file) : nothing}
              ${(item.details ?? [])
                .filter(filled)
                .map((detail) => html`<span class="row-part detail">${detail}</span> `)}
              <time class="row-part text-nowrap" datetime=${item.updated_at}
                >${formatDate(new Date(item.updated_at))}</time
              >
            </span>
          </span>
        </button>
      </div>
    `;
  }

  #type({ content_type, type_label }: FileItem) {
    if (filled(type_label)) return html`<span class="row-part type">${type_label}</span>`;
    return filled(content_type)
      ? html`<span class="row-part type">${renderType(content_type)}</span>`
      : nothing;
  }
}

define(tagName, Entry);

declare global {
  interface HTMLElementTagNameMap {
    "sl-entry": Entry;
  }
}
