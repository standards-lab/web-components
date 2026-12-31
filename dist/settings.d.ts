import { LitElement } from "lit";
import { type Settings as KeySettings } from "@standards-lab/web-foundation/keys.js";
import { type Choice } from "@standards-lab/web-foundation/preferences.js";
/** The tag the element defines. */
export declare const tagName = "sl-settings";
/** The character-key switch's label. */
export declare const SWITCH_LABEL = "Character-key shortcuts (combinations with Control, Alt, or Meta stay on)";
/** The wait select's label. */
export declare const WAIT_LABEL = "Wait between presses";
/** The code-lines row's label. */
export declare const CODE_LINES_LABEL = "Code lines";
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
export declare class Settings extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        rows: {
            attribute: false;
        };
        _choice: {
            state: true;
        };
        _keys: {
            state: true;
        };
        _picked: {
            state: true;
        };
    };
    _choice: Choice;
    _keys: KeySettings;
    _picked: Readonly<Record<number, string>>;
    constructor();
    /** The app's own rows, after the element's; none by default. */
    get rows(): readonly SettingRow[];
    set rows(rows: readonly SettingRow[]);
    connectedCallback(): void;
    disconnectedCallback(): void;
    render(): import("lit").TemplateResult<1>;
    updated(): void;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-settings": Settings;
    }
}
