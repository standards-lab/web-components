import { LitElement, type PropertyValues } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-composer";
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
        accept: {
            type: StringConstructor;
        };
        maxFiles: {
            type: NumberConstructor;
            attribute: string;
        };
        maxFileSize: {
            type: NumberConstructor;
            attribute: string;
        };
        maxFileSizes: {
            attribute: false;
        };
        files: {
            attribute: false;
        };
        commands: {
            attribute: false;
        };
        chosen: {
            attribute: false;
        };
        listed: {
            state: true;
        };
        current: {
            state: true;
        };
        announced: {
            state: true;
        };
        refusals: {
            state: true;
        };
        held: {
            state: true;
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
    /** The media types attachments may have, comma-separated; empty offers no attachments. */
    accept: string;
    /** The most files attached at once, `max-files`; none by default. */
    maxFiles: number | undefined;
    /** The largest file attached, in bytes, `max-file-size`; none by default. */
    maxFileSize: number | undefined;
    /** The largest file attached of each media type or `type/*`, in bytes; none set by default. */
    maxFileSizes: Readonly<Record<string, number>> | undefined;
    /** The attached files, in order; attaching and removing update it, and setting it sets them. */
    files: readonly File[];
    /** The commands offered, in order; none by default. */
    commands: readonly Command[];
    /** The chosen command, a list of at most one; picking, removing, and setting it update it. */
    chosen: readonly Command[];
    private listed;
    private current;
    private announced;
    private refusals;
    private held;
    constructor();
    disconnectedCallback(): void;
    protected getUpdateComplete(): Promise<boolean>;
    /**
     * Puts the cursor in the field, with the browser's focus `options`, also before the element's
     * first render, which it then does at once. A disabled composer, and one that isn't in the
     * document, take no focus.
     */
    focus(options?: FocusOptions): void;
    /**
     * Does what activating send does: clears the field, the attachments, and the chosen command,
     * sends `send` with the text, the files, and the command, refocuses.
     */
    send(): void;
    protected willUpdate(changed: PropertyValues): void;
    protected updated(changed: PropertyValues): void;
    render(): import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-composer": Composer;
    }
}
