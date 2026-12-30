// The search results, Lit with a shadow root: a search's matches, each a row of a document's name
// and the snippet around where the query matched, the query's occurrences marked, under a status
// line that says where the search stands. Each row is a native button that sends `open` with its
// document's id. The match is a structural shape of its own, which a search API's match fits as it
// is; the component knows no SDK and no domain. It binds no key.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import { contentIcon } from "./content-icon.ts";
import row from "./row.css" with { type: "css" };
import styles from "./search-results.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-search-results";

/**
 * Where the search stands: still searching, failed with `message` saying why, or ready, its
 * `items`, its matches, shown.
 */
export type SearchState = "loading" | "error" | "ready";

/** The field a match was found in: the document's name, or its text content. */
export type MatchField = "name" | "content";

/**
 * A match as the results show it: the document's id and name, the field the query matched in, and
 * the snippet of that field's text around the match, an ellipsis (U+2026) at an end it cuts short.
 * `content_type`, the document's, chooses the match's icon, a plain file's without it.
 */
export interface SearchMatch {
  id: string;
  name: string;
  field: MatchField;
  snippet: string;
  content_type?: string | null;
}

/** `open`'s detail: the id of the matched document to open. */
export interface SearchOpenDetail {
  id: string;
}

function needleOf(query: string): string[] {
  return Array.from((query ?? "").trim().replace(/\s+/g, " "));
}

function sameLetter(a: string, b: string): boolean {
  return a === b || a.toLowerCase() === b.toLowerCase() || a.toUpperCase() === b.toUpperCase();
}

function withMarks(text: string, needle: readonly string[]): unknown {
  if (!needle.length) return text;
  const letters = Array.from(text ?? "");
  const parts: unknown[] = [];
  let plain = 0;
  for (let at = 0; at + needle.length <= letters.length;) {
    if (needle.every((letter, offset) => sameLetter(letters[at + offset], letter))) {
      if (at > plain) parts.push(letters.slice(plain, at).join(""));
      parts.push(html`<mark>${letters.slice(at, at + needle.length).join("")}</mark>`);
      at += needle.length;
      plain = at;
    } else {
      at++;
    }
  }
  if (plain < letters.length) parts.push(letters.slice(plain).join(""));
  return parts;
}

function joined(snippet: string): string {
  return (snippet ?? "")
    .replace(/^\u2026(?=.)/u, "\u2026\u2060")
    .replace(/(?<=.)\u2026$/u, "\u2060\u2026");
}

function repeatsName(match: SearchMatch): boolean {
  if (match.field !== "name") return false;
  const collapse = (text: string) => text.trim().replace(/\s+/g, " ");
  const core = collapse((match.snippet ?? "").replace(/^…|…$/g, ""));
  return collapse(match.name ?? "").includes(core);
}

function count(shown: number, total: number): string {
  if (total > shown) return `${shown} of ${total} matches`;
  return `${shown} ${shown === 1 ? "match" : "matches"}`;
}

/**
 * Shows a search's matches under its status line. The status line says where the search stands: a
 * prompt before any query is answered, searching, the count of matches for the query they answer,
 * no matches for the query an empty answer was for, or that the search failed, with `message`
 * saying why. Each match is the row sheet's row, whole a button: the icon of its document's type,
 * the document's name, "in name" after it for a match in the name, and under them the snippet
 * around the match; a match in the name whose snippet only repeats the name shows the name alone.
 * The query's occurrences in the name and the snippet are marked, case-insensitively. Activating a
 * match sends `open` with its id. A paged search sets `total`, how many match in all, and the count
 * says how many of them are shown; with no matches shown, the total counts nothing, and the line
 * says there are none, as without it.
 *
 * The status line is the results' one live region, polite, and stays in place across every
 * state, so each change of its text is read: a count once the matches arrive, a failure's reason.
 * While loading, matches already given stay listed, marked busy, so the list doesn't empty and
 * refill as a query is typed; an error shows none.
 *
 * The marks and the ready line's query, a count's or no matches', are those of the query the
 * shown items answer, which is not always `query`: a consumer searching anew sets the new query,
 * then `loading`, in one update or in two, the status line saying what it searches for, while the
 * last query's matches stay listed until the new ones arrive. Those keep the marks of the query
 * they were set with, since the new query's would mark what the search never matched, and their
 * count names that query, not the new one, which they don't answer; an empty answer's "No matches"
 * names the query it answered, not one never searched for. So the marks and the line take `query`
 * as it is when `items` is set, in the same update or before it, and with no query answered the
 * line prompts. A `query` set alone, from idle, after an empty answer, or with matches shown,
 * re-marks nothing and leaves the line as it was, so the live region reads no change in any
 * state. Searching names `query` as it is, since it says what is searched for now. A consumer sets
 * the query, the state, and the matches as it learns them, as before, an empty answer included,
 * and needs no second query property; one that filters the matches shown by a new query sets them
 * again with it.
 *
 * The rows run from edge to edge of the results, and the status line starts where their content
 * does, at `--row-inset`, which a page sets on the results or an ancestor to line them up with
 * itself.
 *
 * Held to a height, by a size on the host or a sized flex or grid parent, the matches scroll
 * under the status line, which stays in view; unheld, the results are as tall as their content.
 */
export class SearchResults extends LitElement {
  static styles = [reset, elements, utilities, row, styles];

  static properties = {
    query: { type: String },
    items: { attribute: false },
    total: { type: Number },
    state: { type: String, reflect: true },
    message: { type: String },
  } satisfies PropertyDeclarations;

  /** The query searched for: the searching line's words, and the marks and the line's query of
   * the matches set with it. */
  declare query: string;
  /** The matches to list, in the order given. Named items, since an element's `matches` is the
   * DOM's selector test. */
  declare items: readonly SearchMatch[];
  /** How many match in all, when the search found more than `items` holds, as a paged search's
   * first page; null, or no more than the matches given, the count is theirs. */
  declare total: number | null;
  /** Loading, error, or ready; reflected to the `state` attribute. */
  declare state: SearchState;
  /** Why the search failed, shown in the error state. */
  declare message: string;

  constructor() {
    super();
    this.query = "";
    this.items = [];
    this.total = null;
    this.state = "ready";
    this.message = "";
  }

  #answered = "";

  protected override willUpdate(changed: PropertyValues<this>) {
    if (changed.has("items")) this.#answered = this.query;
  }

  #open(match: SearchMatch): void {
    emit<SearchOpenDetail>(this, "open", { id: match.id });
  }

  #status(query: string, answered: string, matches: readonly SearchMatch[]) {
    const quote = (text: string) => `“${text}”`;
    switch (this.state) {
      case "loading":
        return html`<span class="label">${query ? `Searching for ${quote(query)}…` : "Searching…"}</span>`;
      case "error":
        return html`<strong class="label">Couldn't search.</strong>
          ${this.message ? html`<span class="detail">${this.message}</span>` : nothing}`;
    }
    if (matches.length) {
      const total = this.total !== null && this.total > matches.length ? this.total : 0;
      const answers = answered ? ` for ${quote(answered)}` : "";
      return html`<span class="label">${count(matches.length, total)}${answers}</span>`;
    }
    return answered
      ? html`<span class="label">No matches for ${quote(answered)}</span>`
      : html`<span class="label prompt">Search document names and content.</span>`;
  }

  #match(match: SearchMatch, needle: readonly string[]) {
    return html`<li class="row">
      <button type="button" class="row-main" @click=${() => this.#open(match)}>
        <span class="row-icon">${unsafeHTML(contentIcon(match.content_type))}</span>
        <span class="row-words">
          <span class="row-name">${withMarks(match.name, needle)}</span>
          ${match.field === "name" ? html`<span class="row-status">in name</span>` : nothing}
          ${
            repeatsName(match)
              ? nothing
              : html`<span class="row-quiet"
                  ><span class="row-part">${withMarks(joined(match.snippet), needle)}</span></span
                >`
          }
        </span>
      </button>
    </li>`;
  }

  render() {
    const query = needleOf(this.query).join("");
    const needle = needleOf(this.#answered);
    const answered = needle.join("");
    const matches = this.state === "error" ? [] : (this.items ?? []);
    return html`<p class="status status-line ${this.state}" role="status">${this.#status(query, answered, matches)}</p>
      ${
        matches.length
          ? html`<ul class="matches list-bare" aria-label="Matches" aria-busy=${this.state === "loading" ? "true" : nothing}>
            ${repeat(
              matches,
              (match) => match.id,
              (match) => this.#match(match, needle),
            )}
          </ul>`
          : nothing
      }`;
  }
}

define(tagName, SearchResults);

declare global {
  interface HTMLElementTagNameMap {
    "sl-search-results": SearchResults;
  }
}
