import { LitElement, type PropertyValues } from "lit";
import type { SoundLook } from "./sound/choice.ts";
import type { LookChangeDetail } from "./sound/player.ts";
export type { LookChangeDetail, SoundLook };
/** The tag the element defines. */
export declare const tagName = "sl-artifact-viewer";
/**
 * Where the viewer's content stands: still loading, failed to load with `message` saying why, or
 * ready, its `content` shown by its `contentType`.
 */
export type ArtifactState = "loading" | "error" | "ready";
/**
 * How a content type shows: which of the viewer's views takes it. `unknown` is a type that names
 * no view, its bytes deciding: a Blob of them shows as text when they are text, and as a note that
 * it can't be shown, with a link that downloads it, when they aren't.
 */
export type ArtifactView = "markdown" | "json" | "text" | "pdf" | "image" | "audio" | "video" | "unknown";
/** The content a view takes: `text`, a string; or `blob`, a Blob. */
export type ArtifactContent = "text" | "blob";
/**
 * What the host made of an artifact for its Preview: `html`, a page made from the file;
 * `message`, why there is none; or `"loading"`, while the host is still making it.
 */
export type ArtifactPage = "loading" | {
    readonly html: string;
} | {
    readonly message: string;
};
/** A content type's view, and the content that view takes. */
export interface ArtifactViewOf {
    view: ArtifactView;
    content: ArtifactContent;
}
/**
 * The view a content type shows in, and the content it takes, so a consumer knows what to fetch.
 * Only the type and subtype count, read without case and without parameters, so
 * `Text/Markdown; charset=utf-8` is Markdown. Text, a string: text/markdown renders as Markdown;
 * application/json, or any type whose subtype ends in +json, as JSON; any other text/ type,
 * text/html among them, and each of `TEXT_TYPES`, as preformatted text. A Blob: application/pdf in
 * a frame, and an image/, audio/, or video/ type in its element, but image/svg+xml, a document that
 * can run script when opened on its own, which is text. `preview` changes none of it: HTML and SVG
 * are text, a string, rendered or not. A native view's type and subtype must each be an HTTP token,
 * so `image/png,text/html` is no image; a text/ type is text however it is written, `text/plain,x`
 * included, since text never gets a URL. Anything else, an empty type included, is `unknown`: its
 * content is a Blob, and the viewer, which can see its bytes where this can't, shows it as text
 * when they are text.
 */
export declare function viewOf(contentType: string): ArtifactViewOf;
/**
 * The types other than text/ ones that show as their source, as preformatted text: XML, and any
 * subtype ending in +xml, image/svg+xml and application/xhtml+xml among them; JavaScript; YAML,
 * and any subtype ending in +yaml; TOML; CSV; newline-delimited JSON, which isn't one JSON text;
 * SQL; and shell scripts.
 */
export declare const TEXT_TYPES: readonly string[];
/**
 * The bytes an unknown type's Blob is judged by: its first MiB. They are text when they decode as
 * UTF-8, a sequence cut at the MiB's end aside, and hold no C0 control character but tab, line
 * feed, form feed, and carriage return, so a NUL among them is binary. Text past the MiB shows as
 * decoded, an invalid sequence there as U+FFFD.
 */
export declare const SNIFF_BYTES: number;
/**
 * Shows one artifact: a header of its name and content type over its content, or, with `noHeader`,
 * its content alone, for a page that already shows the name and type in a header of its own.
 * Markdown renders through `markdown()`; valid JSON is formatted from its own tokens by the
 * foundation's `formatJson()`, two spaces an indent, so its keys, their order, duplicates, numbers,
 * and strings show as written, never parsed and printed again; and other text, text/html, XML, and
 * SVG's source included, is shown as it is, never as a page and from no URL. JSON that doesn't
 * parse shows its raw text under a note saying so, and empty content a note saying so. Long content
 * scrolls inside the viewer, in a region the keyboard reaches.
 *
 * A PDF, an image, or video shows from a Blob, natively: a PDF in an iframe, the browser's own
 * viewer, as tall as the viewer allows; an image no wider than the viewer and never past its
 * natural size; and video, which keeps its aspect, the viewer's width, with its controls. The
 * `content-type` decides the view, never the Blob's own type, and the bytes are shown as that type.
 * Until the Blob is given, the view shows the loading note. An unknown type's Blob shows the
 * loading note until its bytes are read, then as text when they are text, by `SNIFF_BYTES`'s rule,
 * and only when they aren't, a note in place of them and a link that downloads them under the
 * artifact's name; a string given for an unknown type shows as text unless it holds a control
 * character text doesn't, and as the note, with no link, if it does. `updateComplete` waits for the
 * read. Text, source, and JSON wrap their long lines, and, while the root's `data-code-lines` is
 * `scroll`, keep each whole and scroll sideways; the viewer mirrors the root's attribute onto
 * itself and follows its changes. The viewer owns each object URL it shows: it makes one for the
 * Blob it holds while connected, and revokes it when the content or its type changes and when it
 * disconnects.
 *
 * Audio shows from a Blob as a wave that passes a line in the middle, the place heard, over a strip
 * of Play, a slider whose track has the whole recording's shape, the time, Mute, which goes where
 * the strip is narrow, and the choice of the picture's look. The viewer reads the file a second
 * time for the shape, a few seconds at a time, and the sound plays meanwhile. WAV, MP3, FLAC, Ogg,
 * and MP4 have one; a flat line stands for what isn't known, and for all of any other file. The
 * picture is drawn only while the sound plays in view, and once for each change in a pause. With
 * less motion, the whole recording stands still and only the line moves. A sound the browser can't
 * play has a note saying so. One that breaks off at damage pauses there and says so over the
 * picture, and plays on from past it or from wherever the slider is moved. Its colors are the
 * accent hook's for what was heard and the page's text colors.
 *
 * `look` sets the picture's look: the wave; bars, the strength of its tones from low to high; the
 * line of its movement; the bars round a ring; or a spectrogram of the whole. A person changes it
 * from the strip's last button or with V while the focus is in the viewer, unless the foundation's
 * character keys are off, and each choice sets `look` and sends `look-change`, `{ look }`, so a
 * page can keep it. A sound with no shape has no choice. The player loads with the first sound, and
 * one that fails to load leaves the sound the browser's own controls.
 *
 * With `preview`, text/html and image/svg+xml, parameters aside, open rendered, under a switch
 * between Preview and Source, the exact text, and new content opens on Preview again. HTML shows in
 * a sandboxed iframe of an origin of its own, as tall as the PDF's, on white whatever the host's
 * scheme. Nothing outside the file loads, its inline styles and `data:` and `blob:` images, fonts,
 * and media do, a link to a place in the page works, and a plain click on any other loads nothing,
 * though it may open a connection to the link's host, and a click that asks the browser for a new
 * tab or window opens one. Its scripts are off until Run scripts, shown only for a page that holds
 * any, loads it anew with them on, and with the scripts, styles, and fonts it takes from
 * `libraries`; the button is then Stop scripts, which loads it anew with them off. A page that
 * takes only styles from `libraries` offers Load styles and Remove styles instead, its scripts off
 * throughout. Source, new content or `libraries`, and a reconnection start it again unopened.
 * `preview` says what the host's own page must send first, and what a running page can still do. A
 * page that can't be sealed has a note saying it can't be shown. SVG shows in an `img` from a
 * Blob's URL, revoked once it has loaded, at its natural size or narrower; one that can't be shown
 * has a note saying so.
 *
 * With `preview` and a `page`, text of any type, HTML and SVG included, opens on the page the
 * host made from it, sealed as HTML is and with the same buttons, or on the message saying why
 * there is none, as text; Source is the content's exact text, neither rendered nor formatted.
 * While the page is `"loading"`, Preview holds its place with the loading note, as tall as the
 * page, and Source can already be chosen. A page that comes, changes, or goes keeps the choice
 * between them, and starts with its scripts off.
 *
 * In every state, header or not, one region named `<name> content` holds what the viewer shows: the
 * scrolling region, which the invalid JSON's note describes, or the frame around a note, a page, or
 * a native element. It is display-only, but for a sound's `look-change`.
 */
export declare class ArtifactViewer extends LitElement {
    #private;
    static styles: CSSStyleSheet[];
    static properties: {
        name: {
            type: StringConstructor;
        };
        contentType: {
            type: StringConstructor;
            attribute: string;
        };
        content: {
            type: StringConstructor;
        };
        state: {
            type: StringConstructor;
            reflect: true;
        };
        message: {
            type: StringConstructor;
        };
        noHeader: {
            type: BooleanConstructor;
            reflect: true;
            attribute: string;
        };
        preview: {
            type: BooleanConstructor;
            reflect: true;
        };
        look: {
            type: StringConstructor;
        };
        libraries: {
            attribute: false;
            hasChanged: (now?: readonly string[], before?: readonly string[]) => boolean;
        };
        page: {
            attribute: false;
            hasChanged: (now?: unknown, before?: unknown) => boolean;
        };
    };
    /** The artifact's name, shown in the viewer's header, and naming its content's region. */
    name: string;
    /** The artifact's media type, parameters allowed; it chooses the view. */
    contentType: string;
    /** The artifact's content: a string for a text type, a Blob for a native or an unknown one, as
     * `viewOf()` says; the `content` attribute gives a string, and a Blob comes only by the property.
     * A native type with no Blob shows the loading note, and a text type given a Blob shows as empty,
     * as `""` does. */
    content: string | Blob;
    /** Loading, error, or ready; reflected to the `state` attribute. */
    state: ArtifactState;
    /** Why the content failed to load, shown in the error state. */
    message: string;
    /** Leaves out the header, so the content shows alone; its region keeps its name. */
    noHeader: boolean;
    /** Renders HTML, or the host's `page`, in a sealed frame, and SVG as an image, beside the source;
     * off by default, so HTML and SVG show their source alone. Set it only on a page that sends a
     * Content-Security-Policy with `frame-src 'none'`, or `frame-src blob:` if it also shows a PDF:
     * without it, a page whose scripts run can load an outside address in its frame, with what it
     * holds in the URL. Even with it, a page written to leak can send out its own contents, and what
     * a person types into it, once its scripts run, though it reaches nothing of the host's page. In
     * Firefox, one that loops for ever freezes the host's page with it. */
    preview: boolean;
    /** The addresses a rendered page may load scripts, styles, and fonts from, once a person
     * presses Run scripts or Load styles; none by default. Each is an https URL with a host and an
     * optional path, such as `https://cdnjs.cloudflare.com/ajax/libs/`: a path that ends in `/`
     * lists all under it, and any other that one file. Any other entry is skipped, one with a
     * wildcard, a query, a quote, a space, a comma, or a semicolon among them. Set a new array to
     * change it. */
    libraries: readonly string[];
    /** What the host made of the content for Preview, or null, the default, for nothing: `html`, a
     * page; `message`, why there is none; or `"loading"`, set with the content while the page is
     * still to come, so that its coming moves nothing. Without `preview`, or for content that isn't
     * text, it changes nothing. Any other value, one with empty text included, is read as null, and
     * `html` wins over a `message` beside it. Set a new object to change it, and set it with each new
     * artifact's content, since it stays until it is set again. */
    page: ArtifactPage | null;
    /** The look a sound shows in, the wave by default: a `SoundLook`, and any other name is the wave.
     * It stays as set whatever the content, and a person's choice sets it before `look-change`. */
    look: SoundLook;
    constructor();
    /** Goes to a sound's next look, for a page to bind to a key of its own, and sends `look-change`
     * as a person's choice does. While no sound that has looks shows, it does nothing. */
    nextLook(): void;
    connectedCallback(): void;
    disconnectedCallback(): void;
    willUpdate(changed: PropertyValues<this>): void;
    protected getUpdateComplete(): Promise<boolean>;
    render(): import("lit").TemplateResult<1>;
}
declare global {
    interface HTMLElementTagNameMap {
        "sl-artifact-viewer": ArtifactViewer;
    }
}
