import { LitElement, nothing } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-entry";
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
export declare class Entry extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        item: {
            attribute: false;
        };
        selected: {
            type: BooleanConstructor;
            reflect: true;
        };
        statusTone: {
            type: StringConstructor;
            reflect: true;
            attribute: string;
        };
    };
    /** The directory or file shown; nothing renders while it is null. */
    item: EntryItem | null;
    /** Marks the entry as the selected one; reflected to the `selected` attribute. */
    selected: boolean;
    /** The status's hue, or null for the muted default; reflected to the `status-tone` attribute. */
    statusTone: StatusTone | null;
    constructor();
    render(): typeof nothing | import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-entry": Entry;
    }
}
