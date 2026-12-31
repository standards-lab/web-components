import { LitElement, type PropertyValues } from "lit";
/** The tag the element defines. */
export declare const tagName = "sl-drawer";
/** `open`'s detail: empty. */
export type OpenDetail = Record<string, never>;
/** `close`'s detail: empty. */
export type CloseDetail = Record<string, never>;
/**
 * A drawer for a narrow layout. Its children sit in the default slot, in one of two shadow
 * wrappers, by the mode.
 *
 * At `dock`, a CSS length (48rem by default), and wider, the drawer is docked: its children in an
 * `aside`, a complementary landmark, laid out as an ordinary block in the host's place, always
 * shown, never taking focus; `open` stays false there, setting it true is undone, and `show()`,
 * `close()`, and `toggle()` do nothing. Its header holds `label` as a visible `h2` that names the
 * aside, with no Close button, and stays in view while the children scroll below it when the host
 * is held shorter than they are; the children need no heading of their own.
 * Below `dock` the drawer is closed until `show()`, `toggle()`, or `open` opens it, a
 * native dialog shown by `showModal()`: it covers the viewport edge to edge, sliding in from the
 * inline-start edge, the right in a right-to-left context, and the page behind it inert. Its
 * header holds `label` as a visible `h2` that names the dialog, and a Close button that shows
 * web-icons' Octicons x-16 alone: its name is the `close` slot's text, "Close" by default, for a
 * translation, then the label, "Close Documents", both visually hidden. It is a glyph button, laid
 * out by the foundation's glyph-button.css, and shows its name on hover and keyboard focus in a
 * hint popover, by `interestfor`, where the browser supports it, announced once as the name. As
 * the dialog opens, focus moves to its heading, by the heading's `tabindex="-1"` and `autofocus`,
 * not to the Close button, so the Close shows its hint only when tabbed to or hovered; the
 * heading, no control, shows no focus outline and is out of the Tab order, so Tab from it reaches
 * the Close button. With `initial-focus` naming the id of a control among its children, the drawer
 * focuses that control as it opens instead, or still its heading when no child has that id; docked,
 * it focuses nothing. The header stays in view while the children scroll below it. The Close
 * button, Escape, `close()`, `toggle()`, or `open` set false closes it, and the dialog returns
 * focus to the element that held it when it opened. Under reduced motion it opens and closes at
 * once. `open` in the markup, or set before the element is connected, opens the drawer as the page
 * loads below `dock`, sending `open`, and is undone while docked, sending nothing.
 *
 * `open` and `close` go out each time the modal drawer opens or closes, however it was asked,
 * never on a switch between the modes. A switch, as the viewport crosses `dock`, closes an open
 * drawer silently: one that was open becomes docked, and docked content becomes a closed drawer.
 * Removing the element closes it silently too, setting `open` false, so one put back is closed
 * unless `open` is set again before. `dock` is read in a media query, `(width < <dock>)`, where
 * rem and em are the initial font size's, so a viewport of exactly `dock` docks; a length the
 * query can't read never matches, so the drawer stays docked.
 * `modal`, reflected, makes the drawer a modal dialog at every width, as below `dock`, and `dock`
 * is ignored while it is set. Setting or removing `modal` is a switch too: it closes an open drawer
 * silently, whether or not the mode changes.
 * `frameless`, reflected, takes the docked aside's frame away: no border, no radius, and no padding
 * around the children, and its header is visually hidden, the heading still naming the aside for
 * assistive technology. The modal drawer keeps its frame and visible heading either way.
 * Each mode renders only its own header, so the shadow tree holds one heading at a time. The mode
 * is the custom state `docked` or `drawer`, which a page may style.
 */
export declare class Drawer extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        open: {
            type: BooleanConstructor;
            reflect: true;
        };
        modal: {
            type: BooleanConstructor;
            reflect: true;
        };
        frameless: {
            type: BooleanConstructor;
            reflect: true;
        };
        dock: {
            type: StringConstructor;
        };
        label: {
            type: StringConstructor;
        };
        initialFocus: {
            type: StringConstructor;
            attribute: string;
        };
    };
    /** Whether the modal drawer is open; reflected to `open`, and always false while docked. */
    open: boolean;
    /** Whether the drawer is a modal dialog at every width, ignoring `dock`; reflected to `modal`. */
    modal: boolean;
    /** Whether the docked aside draws no frame and hides its heading visually; reflected. */
    frameless: boolean;
    /** The width at which the drawer docks, and wider: a CSS length, read in a media query. */
    dock: string;
    /** The heading of the docked aside and of the drawer, which names each. */
    label: string;
    /** The id of the child the modal drawer focuses as it opens, in place of its heading. */
    initialFocus: string;
    constructor();
    connectedCallback(): void;
    disconnectedCallback(): void;
    /** Opens the modal drawer; below `dock`, or at any width with `modal`, only. */
    show(): void;
    /** Closes the modal drawer. */
    close(): void;
    /** Opens the modal drawer when it is closed and closes it when it is open. */
    toggle(): void;
    protected willUpdate(changed: PropertyValues<this>): void;
    protected updated(): void;
    render(): import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-drawer": Drawer;
    }
}
