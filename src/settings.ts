// The settings, Lit with a shadow root: the reader's theme, its color, scheme, space, and type, and
// long lines in code blocks, in rows beside an inert preview card, and the keys module's
// character-key switch and wait between presses, for a Settings dialog that holds the element.
// Every change applies and is stored at once, with no Save and no Cancel, and fires a bubbling,
// composed change at the host. An app's own rows follow the theme's; a choice in one goes out as
// row-choose, for the app to apply and store. It binds no page key.

import { html, LitElement, nothing, type PropertyDeclarations } from "lit";
import { live } from "lit/directives/live.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import meta from "@standards-lab/web-foundation/meta.css" with { type: "css" };
import structure from "@standards-lab/web-foundation/structure.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define, emit } from "@standards-lab/web-foundation/dom.js";
import {
  changeSettings,
  settings,
  WAITS,
  type Settings as KeySettings,
} from "@standards-lab/web-foundation/keys.js";
import {
  apply,
  ATTRIBUTES,
  CODE_LINES,
  read,
  save,
  SCHEMES,
  type Choice,
  type Key,
} from "@standards-lab/web-foundation/preferences.js";
import { DEFAULTS, FACETS, profiles } from "@standards-lab/web-foundation/registry.js";
import styles from "./settings.css" with { type: "css" };

/** The tag the element defines. */
export const tagName = "sl-settings";

/** The character-key switch's label. */
export const SWITCH_LABEL =
  "Character-key shortcuts (combinations with Control, Alt, or Meta stay on)";

/** The wait select's label. */
export const WAIT_LABEL = "Wait between presses";

/** The code-lines row's label. */
export const CODE_LINES_LABEL = "Code lines";

/** An option of an app's row: its `value`, sent in `row-choose`, and its visible `label`, the value
 * where there is none. */
export interface SettingOption {
  value: string;
  label?: string;
}

/** An app's row: its `name`, sent in `row-choose`; its visible `label`; its `options`, in order;
 * and the `value` that applies, one of theirs. */
export interface SettingRow {
  name: string;
  label: string;
  options: readonly SettingOption[];
  value: string;
}

/** `row-choose`'s detail: the name of the app's row and the value chosen in it. */
export interface RowChooseDetail {
  name: string;
  value: string;
}

interface View {
  section: string;
  legend: string;
  options: readonly SettingOption[];
  value: string;
  unlisted?: string;
  fault?: string;
  choose: (value: string) => void;
}

const SECTIONS: readonly (readonly [Key, string])[] = [
  ["color", "Color"],
  ["scheme", "Scheme"],
  ["space", "Space"],
  ["type", "Type"],
  ["codeLines", CODE_LINES_LABEL],
];

const PREVIEW = html`<h3>Nightly build</h3>
  <p>
    Read the <a href="#release-notes">release notes</a>, run <code>mise run check</code>, or press
    <kbd>Ctrl</kbd> <kbd>K</kbd> to search.
  </p>
  <p class="theme-menu-buttons">
    <button type="button">Retry</button> <button type="button" class="button-blue">Deploy</button>
  </p>
  <div class="field">
    <label for="preview-branch">Branch</label
    ><input type="text" id="preview-branch" value="main" />
  </div>
  <table class="table-striped">
    <thead>
      <tr>
        <th scope="col">Run</th>
        <th scope="col">Status</th>
        <th scope="col">Time</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>1204</td>
        <td>passed</td>
        <td>2m 14s</td>
      </tr>
      <tr>
        <td>1205</td>
        <td>failed</td>
        <td>48s</td>
      </tr>
      <tr>
        <td>1206</td>
        <td>queued</td>
        <td>—</td>
      </tr>
    </tbody>
  </table>`;

function options(key: Key): string[] {
  if (key === "scheme") return [...SCHEMES];
  if (key === "codeLines") return [...CODE_LINES];
  return profiles(key);
}

function current(): Choice {
  const root = document.documentElement;
  const choice = {
    scheme: root.getAttribute(ATTRIBUTES.scheme) ?? SCHEMES[0],
    codeLines: root.getAttribute(ATTRIBUTES.codeLines) ?? CODE_LINES[0],
  } as Choice;
  for (const facet of FACETS) {
    choice[facet] = root.getAttribute(ATTRIBUTES[facet]) ?? DEFAULTS[facet];
  }
  return choice;
}

function stored(): Partial<Choice> {
  return Object.fromEntries(
    Object.entries(read() ?? {}).filter(
      (entry): entry is [Key, string] => entry[0] in ATTRIBUTES && typeof entry[1] === "string",
    ),
  );
}

function rowOf(node: EventTarget | null): HTMLFieldSetElement | null {
  return node instanceof Element ? node.closest<HTMLFieldSetElement>(".theme-menu-row") : null;
}

function appView(rows: readonly SettingRow[], at: number, picked: string | undefined) {
  const { name, label, options, value: given } = rows[at];
  const value = picked ?? given;
  const isBlank = !value?.trim();
  const view = { section: `row-${at}`, legend: label?.trim() ? label : name, value };
  if (rows.findIndex((row) => row.name === name) < at) {
    return { ...view, options: [], fault: `Another row is named ${name}` };
  }
  if (!options?.length) {
    return { ...view, options: [], fault: isBlank ? "No options" : `${value}, no options` };
  }
  const isListed = options.some((option) => option.value === value);
  return { ...view, options, unlisted: isListed ? undefined : isBlank ? "not set" : value };
}

const shown = (ms: number): string => `${ms / 1000} s`;

/**
 * The reader's settings, for a Settings dialog that holds the element. The theme is a row each for
 * color, scheme, space, and type, then the Code lines row, `CODE_LINES`, wrap or
 * scroll, each a radio group drawn as ◀ value ▶, its other radios hidden visually and kept in the
 * group, its arrows spans hidden from assistive technology that take no focus; a click on an arrow
 * steps the row. On a row, H and L step it, wrapping, J and K or the down and up arrows move to the
 * next and the previous row, stopping at the ends, and the left and right arrows cycle its radios
 * natively; none of these keys leaves the rows. Beside the rows, an inert preview card shows the
 * theme on a heading, a link, code, kbd, buttons, a field, and a striped table. Each step applies
 * the choice to the page's root and stores it through the foundation's preferences module, merged
 * into the stored choice, so the step changes its own key alone and the others keep what is stored,
 * a name this page didn't register among them. The keyboard settings are the character-key switch
 * and the wait between presses, one of `WAITS`, each stored through the keys module's
 * `changeSettings`; a stored wait not among `WAITS` shows as an option that clears it. Every change
 * fires a bubbling, composed `change` at the host. It reads both settings again as it connects, as
 * its dialog opens, at each `change` in the document, and at each `storage` event; as the dialog
 * opens it focuses the first row's checked radio, unless an element in the dialog has `autofocus`.
 *
 * `rows` gives the app's own settings, each a `SettingRow` drawn after Code lines in the order
 * given, and stepped as the others are, all of them one list. A choice in one shows at once and
 * fires a bubbling, composed `row-choose`, its detail a `RowChooseDetail`, and never `change`; the
 * element neither applies nor stores it. The choice shows until the app next sets `rows`, whose
 * values then show, in every row: the app sets it to follow another tab, or to take a choice back,
 * and gives each row the value that applies by then. A row may have the name of one of the
 * element's own, since `change` is only the element's and `row-choose` only the app's. A value that
 * isn't among its row's options shows as it is, "not set" where it is blank, until an option is
 * chosen. A row with no options, or with the name of an earlier one, shows what is wrong in place
 * of its value, and the keys pass over it.
 */
export class Settings extends LitElement {
  static styles = [reset, elements, meta, structure, utilities, styles];

  static properties = {
    rows: { attribute: false },
    _choice: { state: true },
    _keys: { state: true },
    _picked: { state: true },
  } satisfies PropertyDeclarations;

  declare _choice: Choice;
  declare _keys: KeySettings;
  declare _picked: Readonly<Record<number, string>>;

  #rows: readonly SettingRow[] = [];
  #dialog: HTMLDialogElement | null = null;

  constructor() {
    super();
    this._choice = current();
    this._keys = settings();
    this._picked = {};
  }

  /** The app's own rows, after the element's; none by default. */
  get rows(): readonly SettingRow[] {
    return this.#rows;
  }
  set rows(rows: readonly SettingRow[]) {
    this.#rows = rows ?? [];
    this._picked = {};
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.#dialog = this.closest("dialog");
    this.#dialog?.addEventListener("toggle", this.#toggled);
    document.addEventListener("change", this.#refresh);
    addEventListener("storage", this.#refresh);
    this.#refresh();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#dialog?.removeEventListener("toggle", this.#toggled);
    this.#dialog = null;
    document.removeEventListener("change", this.#refresh);
    removeEventListener("storage", this.#refresh);
  }

  render() {
    const { enabled, wait } = this._keys;
    const odd = !WAITS.some((ms) => ms === wait);
    return html`
      <section aria-labelledby="theme-title">
        <h3 id="theme-title">Theme</h3>
        <div class="theme-menu-body">
          <div
            class="theme-menu-rows"
            @change=${this.#picked}
            @click=${this.#clicked}
            @keydown=${this.#onkey}
          >
            ${this.#views().map((view) => this.#row(view))}
          </div>
          <div class="theme-menu-preview" inert>${PREVIEW}</div>
        </div>
      </section>
      <section aria-labelledby="keyboard-title">
        <h3 id="keyboard-title">Keyboard</h3>
        <label>
          <input
            type="checkbox"
            name="enabled"
            .checked=${live(enabled)}
            @change=${this.#switched}
          />
          ${SWITCH_LABEL}
        </label>
        <p>
          <label>
            ${WAIT_LABEL}
            <select name="wait" @change=${this.#waited}>
              ${odd ? html`<option value="" .selected=${live(true)}>${shown(wait)}</option>` : nothing}
              ${WAITS.map(
                (ms) =>
                  html`<option value=${String(ms)} .selected=${live(ms === wait)}>
                    ${shown(ms)}
                  </option>`,
              )}
            </select>
          </label>
        </p>
      </section>
    `;
  }

  updated(): void {
    const { activeElement } = this.renderRoot as ShadowRoot;
    if (activeElement?.matches(":not(:checked)")) this.#focus(rowOf(activeElement));
  }

  #views(): View[] {
    const own = SECTIONS.map(([key, legend]) => ({
      section: key,
      legend,
      options: options(key).map((value) => ({ value })),
      value: this._choice[key],
      choose: (value: string) => this.#choose(key, value),
    }));
    const app = this.#rows.map((_, at) => ({
      ...appView(this.#rows, at, this._picked[at]),
      choose: (value: string) => this.#pick(at, value),
    }));
    return [...own, ...app];
  }

  #viewOf(row: HTMLFieldSetElement): View | undefined {
    return this.#views().find(({ section }) => section === row.dataset.section);
  }

  #row({ section, legend, options, value, unlisted, fault }: View) {
    const radio = (option: string, label: string) =>
      html`<label
        ><input
          type="radio"
          name=${section}
          .value=${option}
          .checked=${live(option === value)}
        />${label}</label
      >`;
    const choices = html`<span data-step="-1" aria-hidden="true">◀</span>
      ${unlisted === undefined ? nothing : radio(value, unlisted)}
      ${options.map((option) => radio(option.value, option.label?.trim() ? option.label : option.value))}
      <span data-step="1" aria-hidden="true">▶</span>`;
    return html`
      <fieldset class="theme-menu-row" data-section=${section}>
        <legend>${legend}</legend>
        ${fault === undefined ? choices : html`<span class="theme-menu-fault">${fault}</span>`}
      </fieldset>
    `;
  }

  #refresh = (): void => {
    this._choice = current();
    this._keys = settings();
  };

  #toggled = async (event: Event): Promise<void> => {
    if ((event as ToggleEvent).newState !== "open") return;
    this.#refresh();
    if (this.#dialog?.querySelector("[autofocus]")) return;
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLInputElement>(".theme-menu-row :checked")?.focus();
  };

  #changed(): void {
    this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  }

  #choose(key: Key, value: string): void {
    const choice = { ...this._choice, [key]: value };
    this._choice = choice;
    apply(choice);
    save({ ...choice, ...stored(), [key]: value });
    this.#changed();
  }

  #pick(at: number, value: string): void {
    const { name, value: given } = this.#rows[at];
    if (value === (this._picked[at] ?? given)) return;
    this._picked = { ...this._picked, [at]: value };
    emit<RowChooseDetail>(this, "row-choose", { name, value });
  }

  #focus(row: HTMLFieldSetElement | null): void {
    row?.querySelector<HTMLInputElement>(":checked")?.focus();
  }

  async #step(row: HTMLFieldSetElement, delta: number): Promise<void> {
    const view = this.#viewOf(row);
    if (!view?.options.length) return;
    const { options, value } = view;
    const at = options.findIndex((option) => option.value === value);
    const to = at < 0 && delta < 0 ? options.length - 1 : at + delta;
    view.choose(options[(to + options.length) % options.length].value);
    await this.updateComplete;
    this.#focus(row);
  }

  #move(row: HTMLFieldSetElement, delta: number): void {
    const rows = [
      ...this.renderRoot.querySelectorAll<HTMLFieldSetElement>(".theme-menu-row:has(input)"),
    ];
    const to = Math.min(Math.max(rows.indexOf(row) + delta, 0), rows.length - 1);
    this.#focus(rows[to]);
  }

  #picked = (event: Event): void => {
    const radio = event.target as HTMLInputElement;
    const row = rowOf(radio);
    if (row) this.#viewOf(row)?.choose(radio.value);
  };

  #clicked = (event: Event): void => {
    const arrow = event.target instanceof Element ? event.target.closest("[data-step]") : null;
    const row = rowOf(arrow);
    if (arrow instanceof HTMLElement && row) void this.#step(row, Number(arrow.dataset.step));
  };

  #onkey = (event: KeyboardEvent): void => {
    const row = rowOf(event.target);
    if (!row || event.ctrlKey || event.altKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowUp":
      case "k":
        this.#move(row, -1);
        break;
      case "ArrowDown":
      case "j":
        this.#move(row, 1);
        break;
      case "ArrowLeft":
      case "ArrowRight":
        event.stopPropagation();
        return;
      case "h":
      case "l":
        void this.#step(row, event.key === "h" ? -1 : 1);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  #switched = (event: Event): void => {
    this._keys = changeSettings({ enabled: (event.target as HTMLInputElement).checked });
    this.#changed();
  };

  #waited = (event: Event): void => {
    const { value } = event.target as HTMLSelectElement;
    this._keys = changeSettings({ wait: value === "" ? null : Number(value) });
    this.#changed();
  };
}

define(tagName, Settings);

declare global {
  interface HTMLElementTagNameMap {
    "sl-settings": Settings;
  }
}
