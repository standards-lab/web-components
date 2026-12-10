import { LitElement } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-composer";
/** `send`'s detail: the field's text, as typed. */
export interface SendDetail {
    text: string;
}
/** `stop`'s detail: empty. */
export type StopDetail = Record<string, never>;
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
 * Focus never rests on a disabled control: when the button turns disabled while it holds focus,
 * as stop activated with the field empty becomes send once the app clears busy, focus moves to the
 * field, where the reader writes next.
 */
export declare class Composer extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        value: {
            type: StringConstructor;
        };
        placeholder: {
            type: StringConstructor;
        };
        label: {
            type: StringConstructor;
        };
        description: {
            type: StringConstructor;
        };
        minRows: {
            type: NumberConstructor;
            attribute: string;
        };
        busy: {
            type: BooleanConstructor;
            reflect: true;
        };
        disabled: {
            type: BooleanConstructor;
            reflect: true;
        };
    };
    /** The field's text; typing updates it, and setting it sets the field's. */
    value: string;
    /** The field's placeholder, shown while it is empty. */
    placeholder: string;
    /** The field's accessible name, in a visually hidden label. */
    label: string;
    /** The field's accessible description, in a visually hidden element; none while empty. */
    description: string;
    /** The fewest lines the field shows, empty or not; `min-rows`, 1 by default. */
    minRows: number;
    /** Whether the app is answering: stop replaces send; reflected to `busy`. */
    busy: boolean;
    /** Disables the field and the control; reflected to `disabled`. */
    disabled: boolean;
    constructor();
    /** Does what activating send does: clears the field, sends `send` with the text, refocuses. */
    send(): void;
    protected updated(): void;
    render(): import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-composer": Composer;
    }
}
