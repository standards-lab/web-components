// The artifact viewer, Lit with a shadow root: one artifact's content, by its content type, as
// rendered Markdown, JSON formatted from its own tokens, or preformatted text, in a region that
// scrolls; or, from a Blob, as the browser renders it natively: a PDF in a frame, an image, or
// video; or a sound, as a picture of it over a strip that plays it; or, for a type that names no
// view, as text when its bytes are text. Only content that is binary by those rules can't be shown.
// With `preview`, HTML renders as a page in a sealed frame and SVG as an image, each beside its
// source, and so does a page the host made from any text.
// See docs/internals.md

import { html, LitElement, nothing, type PropertyDeclarations, type PropertyValues } from "lit";
import { live } from "lit/directives/live.js";

import elements from "@standards-lab/web-foundation/baseline/elements.css" with { type: "css" };
import reset from "@standards-lab/web-foundation/baseline/reset.css" with { type: "css" };
import glyphButton from "@standards-lab/web-foundation/glyph-button.css" with { type: "css" };
import utilities from "@standards-lab/web-foundation/utilities.css" with { type: "css" };
import { define } from "@standards-lab/web-foundation/dom.js";
import { type FormattedJson, tryFormatJson } from "@standards-lab/web-foundation/format.js";
import { CodeLines } from "./code-lines.ts";
import { markdown } from "./markdown.ts";
import type { SoundLook } from "./sound/choice.ts";
import type { LookChangeDetail, SoundPlayer } from "./sound/player.ts";
import styles from "./artifact-viewer.css" with { type: "css" };

export type { LookChangeDetail, SoundLook };

/** The tag the element defines. */
export const tagName = "sl-artifact-viewer";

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
export type ArtifactView =
  "markdown" | "json" | "text" | "pdf" | "image" | "audio" | "video" | "unknown";

/** The content a view takes: `text`, a string; or `blob`, a Blob. */
export type ArtifactContent = "text" | "blob";

/**
 * What the host made of an artifact for its Preview: `html`, a page made from the file;
 * `message`, why there is none; or `"loading"`, while the host is still making it.
 */
export type ArtifactPage = "loading" | { readonly html: string } | { readonly message: string };

const TEXT_VIEWS = new Set<ArtifactView>(["markdown", "json", "text"]);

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
export function viewOf(contentType: string): ArtifactViewOf {
  const view = viewFor(essenceOf(contentType));
  return { view, content: TEXT_VIEWS.has(view) ? "text" : "blob" };
}

function essenceOf(contentType: string): string {
  return contentType.split(";", 1)[0].trim().toLowerCase();
}

const ESSENCE = /^[-!#$%&'*+.^_`|~0-9a-z]+\/[-!#$%&'*+.^_`|~0-9a-z]+$/;

/**
 * The types other than text/ ones that show as their source, as preformatted text: XML, and any
 * subtype ending in +xml, image/svg+xml and application/xhtml+xml among them; JavaScript; YAML,
 * and any subtype ending in +yaml; TOML; CSV; newline-delimited JSON, which isn't one JSON text;
 * SQL; and shell scripts.
 */
export const TEXT_TYPES: readonly string[] = [
  "application/xml",
  "application/javascript",
  "application/ecmascript",
  "application/yaml",
  "application/x-yaml",
  "application/toml",
  "application/csv",
  "application/x-ndjson",
  "application/sql",
  "application/x-sh",
  "application/x-shellscript",
];

function viewFor(essence: string): ArtifactView {
  if (!ESSENCE.test(essence)) return essence.startsWith("text/") ? "text" : "unknown";
  if (essence === "text/markdown") return "markdown";
  if (essence === "application/json" || essence.endsWith("+json")) return "json";
  if (essence.startsWith("text/")) return "text";
  if (TEXT_TYPES.includes(essence) || essence.endsWith("+xml") || essence.endsWith("+yaml"))
    return "text";
  if (essence === "application/pdf") return "pdf";
  const [type] = essence.split("/", 1);
  return type === "image" || type === "audio" || type === "video" ? type : "unknown";
}

/**
 * The bytes an unknown type's Blob is judged by: its first MiB. They are text when they decode as
 * UTF-8, a sequence cut at the MiB's end aside, and hold no C0 control character but tab, line
 * feed, form feed, and carriage return, so a NUL among them is binary. Text past the MiB shows as
 * decoded, an invalid sequence there as U+FFFD.
 */
export const SNIFF_BYTES = 1024 * 1024;

function hasControl(text: string): boolean {
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0c && code !== 0x0d)
      return true;
  }
  return false;
}

type Rendering = "page" | "svg" | "notice";

const RENDERINGS = new Map<string, Rendering>([
  ["text/html", "page"],
  ["image/svg+xml", "svg"],
]);

interface HostPage {
  kind: "loading" | "html" | "message";
  text: string;
}

function hostPageOf(page: unknown): HostPage | null {
  if (page === "loading") return { kind: "loading", text: "" };
  if (typeof page !== "object" || page === null) return null;
  const { html: markup, message } = page as { html?: unknown; message?: unknown };
  if (typeof markup === "string" && markup) return { kind: "html", text: markup };
  if (typeof message === "string" && message) return { kind: "message", text: message };
  return null;
}

const PAGE_URL = "about:srcdoc";
const LIBRARY = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*(:[0-9]+)?(\/[-a-z0-9._~!$&()+=:@%/]*)?$/i;

const SCRIPT_TYPE =
  /^(module|(text|application)\/(x-)?(java|ecma)script|text\/(jscript|livescript|javascript1\.[0-5]))?$/i;
const URL_ATTRIBUTES = new Set(["href", "xlink:href", "src"]);
const OUTWARD_ATTRIBUTES = ["src", "srcset", "poster", "background", "data", "formtarget"];
const FOREIGN_ATTRIBUTES = [...OUTWARD_ATTRIBUTES, "href", "xlink:href"];
const SRCSET_BREAK = /,[ \t\n\f\r]+|(?<=[ \t\n\f\r][\d.]+[wxh]),/;
const HELD_IMAGE =
  /^[ \t\n\f\r]*(data:[^\s,]+,|blob:)[^\s,]+([ \t\n\f\r]+[\d.]+[wxh])?[ \t\n\f\r]*$/i;
const HELD_PROTOCOLS = new Set(["about:", "blob:", "data:", "javascript:"]);
const DNS_CONTROL = "x-dns-prefetch-control";
const DNS_OFF = `<meta http-equiv="${DNS_CONTROL}" content="off">`;
const HOLD_PASSES = 5;

type Opens = "scripts" | "styles" | null;

interface SealedPage {
  opens: Opens;
  markup(opened: boolean): string;
}

function validLibraries(libraries: readonly string[]): string[] {
  return libraries.flatMap((library) =>
    LIBRARY.test(library) ? (URL.parse(library)?.href ?? []) : [],
  );
}

function isListed(address: string | null, libraries: readonly string[]): boolean {
  const url = URL.parse(address ?? "", PAGE_URL);
  if (!url) return false;
  const file = url.origin + url.pathname;
  return libraries.some((library) =>
    library.endsWith("/") ? file.startsWith(library) : file === library,
  );
}

function policyOf(opens: Opens, libraries: readonly string[]): string {
  const listed = opens ? libraries.map((library) => ` ${library}`).join("") : "";
  const sealed =
    `default-src 'none'; style-src 'unsafe-inline'${listed}; img-src data: blob:; ` +
    `font-src data: blob:${listed}; media-src data: blob:; base-uri 'none'; form-action 'none'`;
  return opens === "scripts"
    ? `${sealed}; script-src 'unsafe-inline' 'unsafe-eval'${listed}`
    : sealed;
}

function isRefusedScript(element: Element, libraries: readonly string[]): boolean {
  if (element.localName !== "script") return false;
  const address =
    element instanceof HTMLElement
      ? element.getAttribute("src")
      : (element.getAttribute("href") ?? element.getAttribute("xlink:href"));
  return address !== null && !isListed(address, libraries);
}

function runsScript(element: Element): boolean {
  if (element.localName === "script")
    return SCRIPT_TYPE.test((element.getAttribute("type") ?? "").trim());
  const { getAttribute, getAttributeNames } = Element.prototype;
  return getAttributeNames.call(element).some((name) => {
    if (name.startsWith("on")) return true;
    const value = getAttribute.call(element, name) ?? "";
    return URL_ATTRIBUTES.has(name) && URL.parse(value, PAGE_URL)?.protocol === "javascript:";
  });
}

function isLibrarySheet(element: Element, libraries: readonly string[]): boolean {
  const sheet = element.getAttribute("rel")?.trim().toLowerCase() === "stylesheet";
  return sheet && isListed(element.getAttribute("href"), libraries);
}

function usesLibraryStyle(element: Element, libraries: readonly string[]): boolean {
  if (element.localName === "link") return isLibrarySheet(element, libraries);
  if (element.localName !== "style") return false;
  return libraries.some((library) => element.textContent.includes(library));
}

function isHeld(address: string): boolean {
  return HELD_PROTOCOLS.has(URL.parse(address, PAGE_URL)?.protocol ?? "");
}

function isHeldSet(srcset: string): boolean {
  return srcset.split(SRCSET_BREAK).every((image) => HELD_IMAGE.test(image));
}

function dropOutward(element: Element): boolean {
  const { getAttribute, removeAttribute } = Element.prototype;
  const names = element instanceof HTMLElement ? OUTWARD_ATTRIBUTES : FOREIGN_ATTRIBUTES;
  const outside = names.filter((name) => {
    const value = getAttribute.call(element, name);
    return value !== null && !(name === "srcset" ? isHeldSet(value) : isHeld(value));
  });
  for (const name of outside) removeAttribute.call(element, name);
  return outside.length > 0;
}

function isLink(element: Element): boolean {
  return (
    element instanceof HTMLAnchorElement ||
    element instanceof HTMLAreaElement ||
    element instanceof SVGAElement
  );
}

function setTarget(element: Element, target: "_self" | "_blank"): boolean {
  const { getAttribute, setAttribute } = Element.prototype;
  if (getAttribute.call(element, "target") === target) return false;
  setAttribute.call(element, "target", target);
  return true;
}

function holdLink(link: Element): boolean {
  const href = link.getAttribute("href") ?? link.getAttribute("xlink:href");
  if (href === null) return false;
  const url = URL.parse(href, PAGE_URL);
  const inPage = url?.protocol === "javascript:" || url?.href.startsWith(`${PAGE_URL}#`);
  return setTarget(link, inPage ? "_self" : "_blank");
}

function animatesLink(element: Element): boolean {
  const animated = element instanceof SVGElement && element.getAttribute("attributeName");
  return /^(xlink:)?href$|^target$/i.test((animated || "").trim());
}

function isDnsControl(element: Element): boolean {
  if (element.localName !== "meta") return false;
  return element.getAttribute("http-equiv")?.toLowerCase() === DNS_CONTROL;
}

function isRefused(element: Element, libraries: readonly string[]): boolean {
  return (
    isRefusedScript(element, libraries) ||
    (element.localName === "link" && !isLibrarySheet(element, libraries)) ||
    animatesLink(element) ||
    isDnsControl(element)
  );
}

function elementsOf(root: Element | DocumentFragment): Element[] {
  return [...root.querySelectorAll("*")].flatMap((element) =>
    element instanceof HTMLTemplateElement ? [element, ...elementsOf(element.content)] : element,
  );
}

function parsePage(text: string): Element {
  const page = new DOMParser().parseFromString(`<!doctype html>${text}`, "text/html");
  return document.createNodeIterator(page, NodeFilter.SHOW_ELEMENT).nextNode() as Element;
}

interface HeldPage {
  text: string;
  elements: Element[];
}

function holdNested(frame: HTMLIFrameElement, libraries: readonly string[]): HeldPage {
  const written = frame.srcdoc;
  const page = written.startsWith(DNS_OFF) ? written.slice(DNS_OFF.length) : written;
  const held = holdPage(page, libraries, [DNS_OFF]);
  return { text: DNS_OFF + held.text, elements: held.elements };
}

function holdPage(text: string, libraries: readonly string[], lead: readonly string[]): HeldPage {
  const root = parsePage(lead.join("") + text);
  const elements = [root, ...elementsOf(root)];
  const leading = elements.splice(2, lead.length);
  const nested: Element[] = [];
  let changed = false;
  for (const element of elements) {
    if (isRefused(element, libraries)) {
      element.remove();
      changed = true;
    } else if (isLink(element)) {
      changed = holdLink(element) || changed;
    } else if (element instanceof HTMLFormElement) {
      changed = setTarget(element, "_blank") || changed;
    } else if (element.localName !== "script") {
      changed = dropOutward(element) || changed;
    }
    if (element instanceof HTMLIFrameElement && element.srcdoc) {
      const held = holdNested(element, libraries);
      nested.push(...held.elements);
      if (held.text === element.srcdoc) continue;
      element.srcdoc = held.text;
      changed = true;
    }
  }
  if (changed) for (const element of leading) element.remove();
  return { text: changed ? root.outerHTML : text, elements: [...elements, ...nested] };
}

function leadOf(policy: string): string[] {
  const base = document.createElement("base");
  base.setAttribute("href", PAGE_URL);
  const meta = document.createElement("meta");
  meta.setAttribute("http-equiv", "Content-Security-Policy");
  meta.setAttribute("content", policy);
  return [base.outerHTML, meta.outerHTML, DNS_OFF];
}

function settlePage(text: string, libraries: readonly string[]): HeldPage | null {
  const lead = leadOf(policyOf(null, libraries));
  let page = text;
  for (let pass = 0; pass < HOLD_PASSES; pass++) {
    const held = holdPage(page, libraries, lead);
    if (held.text === page) return held;
    page = held.text;
  }
  return null;
}

function sealPage(content: string, libraries: readonly string[]): SealedPage | null {
  const text = content.replace(/^\uFEFF/, "");
  const open = settlePage(text, libraries);
  const closed = libraries.length > 0 ? settlePage(text, []) : open;
  if (!open || !closed) return null;
  const runs = open.elements.some(runsScript);
  const styled = open.elements.some((element) => usesLibraryStyle(element, libraries));
  const opens = runs ? "scripts" : styled ? "styles" : null;
  return {
    opens,
    markup(opened) {
      const lead = leadOf(policyOf(opened ? opens : null, libraries));
      return `<!doctype html>${lead.join("")}${(opened ? open : closed).text}`;
    },
  };
}

function frameOf(page: SealedPage, opened: boolean): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.className = "media page";
  frame.setAttribute(
    "sandbox",
    opened && page.opens === "scripts" ? "allow-scripts allow-forms" : "",
  );
  frame.referrerPolicy = "no-referrer";
  frame.srcdoc = page.markup(opened);
  return frame;
}

const RESETS = ["content", "contentType", "preview", "libraries"] as const;
const OPEN_LABELS = { scripts: "Run scripts", styles: "Load styles" };
const CLOSE_LABELS = { scripts: "Stop scripts", styles: "Remove styles" };

async function textOf(blob: Blob): Promise<string | null> {
  try {
    const more = blob.size > SNIFF_BYTES;
    const head = await blob.slice(0, SNIFF_BYTES).arrayBuffer();
    const decided = new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: more });
    if (hasControl(decided)) return null;
    return more ? await blob.text() : decided;
  } catch {
    return null;
  }
}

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
export class ArtifactViewer extends LitElement {
  static styles = [reset, elements, utilities, glyphButton, styles];

  static properties = {
    name: { type: String },
    contentType: { type: String, attribute: "content-type" },
    content: { type: String },
    state: { type: String, reflect: true },
    message: { type: String },
    noHeader: { type: Boolean, reflect: true, attribute: "no-header" },
    preview: { type: Boolean, reflect: true },
    look: { type: String },
    libraries: {
      attribute: false,
      hasChanged: (now?: readonly string[], before?: readonly string[]) =>
        now?.join("\n") !== before?.join("\n"),
    },
    page: {
      attribute: false,
      hasChanged: (now?: unknown, before?: unknown) => {
        const [next, last] = [hostPageOf(now), hostPageOf(before)];
        return next?.kind !== last?.kind || next?.text !== last?.text;
      },
    },
  } satisfies PropertyDeclarations;

  /** The artifact's name, shown in the viewer's header, and naming its content's region. */
  declare name: string;
  /** The artifact's media type, parameters allowed; it chooses the view. */
  declare contentType: string;
  /** The artifact's content: a string for a text type, a Blob for a native or an unknown one, as
   * `viewOf()` says; the `content` attribute gives a string, and a Blob comes only by the property.
   * A native type with no Blob shows the loading note, and a text type given a Blob shows as empty,
   * as `""` does. */
  declare content: string | Blob;
  /** Loading, error, or ready; reflected to the `state` attribute. */
  declare state: ArtifactState;
  /** Why the content failed to load, shown in the error state. */
  declare message: string;
  /** Leaves out the header, so the content shows alone; its region keeps its name. */
  declare noHeader: boolean;
  /** Renders HTML, or the host's `page`, in a sealed frame, and SVG as an image, beside the source;
   * off by default, so HTML and SVG show their source alone. Set it only on a page that sends a
   * Content-Security-Policy with `frame-src 'none'`, or `frame-src blob:` if it also shows a PDF:
   * without it, a page whose scripts run can load an outside address in its frame, with what it
   * holds in the URL. Even with it, a page written to leak can send out its own contents, and what
   * a person types into it, once its scripts run, though it reaches nothing of the host's page. In
   * Firefox, one that loops for ever freezes the host's page with it. */
  declare preview: boolean;
  /** The addresses a rendered page may load scripts, styles, and fonts from, once a person
   * presses Run scripts or Load styles; none by default. Each is an https URL with a host and an
   * optional path, such as `https://cdnjs.cloudflare.com/ajax/libs/`: a path that ends in `/`
   * lists all under it, and any other that one file. Any other entry is skipped, one with a
   * wildcard, a query, a quote, a space, a comma, or a semicolon among them. Set a new array to
   * change it. */
  declare libraries: readonly string[];
  /** What the host made of the content for Preview, or null, the default, for nothing: `html`, a
   * page; `message`, why there is none; or `"loading"`, set with the content while the page is
   * still to come, so that its coming moves nothing. Without `preview`, or for content that isn't
   * text, it changes nothing. Any other value, one with empty text included, is read as null, and
   * `html` wins over a `message` beside it. Set a new object to change it, and set it with each new
   * artifact's content, since it stays until it is set again. */
  declare page: ArtifactPage | null;

  /** The look a sound shows in, the wave by default: a `SoundLook`, and any other name is the wave.
   * It stays as set whatever the content, and a person's choice sets it before `look-change`. */
  declare look: SoundLook;

  #json: FormattedJson | null = null;
  #url = "";
  #held: string | Blob | null = null;
  #type = "";
  #read: { blob: Blob; text: string | null } | null = null;
  #reading: Promise<void> | null = null;
  #readingBlob: Blob | null = null;
  #source = false;
  #opened = false;
  #broken = false;
  #text: string | null = "";
  #sealed: SealedPage | null = null;
  #pageFrame: HTMLIFrameElement | null = null;
  #sound: SoundPlayer | null = null;
  #soundless = false;
  #fetching: Promise<void> | null = null;

  constructor() {
    super();
    new CodeLines(this);
    this.name = "";
    this.contentType = "";
    this.content = "";
    this.state = "ready";
    this.message = "";
    this.noHeader = false;
    this.preview = false;
    this.look = "wave";
    this.libraries = [];
    this.page = null;
  }

  /** Goes to a sound's next look, for a page to bind to a key of its own, and sends `look-change`
   * as a person's choice does. While no sound that has looks shows, it does nothing. */
  nextLook(): void {
    this.#sound?.next();
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#endPage();
    this.#sync();
  }

  willUpdate(changed: PropertyValues<this>): void {
    if (RESETS.some((property) => changed.has(property))) {
      this.#source = false;
      this.#unseal();
      const text = typeof this.content === "string" ? this.content : "";
      const { view } = viewOf(this.contentType);
      this.#json = view === "json" ? tryFormatJson(text) : null;
      if (view === "unknown" && this.content instanceof Blob) this.#readBlob(this.content);
    } else if (changed.has("page")) {
      this.#unseal();
    }
    this.#text = this.#readText();
    this.#sync();
    this.#syncPage();
    if (this.#url && viewOf(this.contentType).view === "audio") this.#fetchPlayer();
  }

  #readText(): string | null {
    const { content } = this;
    const { view, content: kind } = viewOf(this.contentType);
    if (kind === "text") return typeof content === "string" ? content : "";
    if (view !== "unknown") return null;
    if (content instanceof Blob) return content.size === 0 ? "" : (this.#sniffed?.text ?? null);
    return typeof content === "string" && !hasControl(content) ? content : null;
  }

  get #isReading(): boolean {
    const { content } = this;
    if (!(content instanceof Blob) || content.size === 0 || this.#sniffed) return false;
    return viewOf(this.contentType).view === "unknown";
  }

  get #hostPage(): HostPage | null {
    const shows = this.preview && (this.#text !== null || this.#isReading);
    return shows ? hostPageOf(this.page) : null;
  }

  get #rendering(): Rendering | null {
    const page = this.#hostPage;
    if (page) return page.kind === "html" ? "page" : "notice";
    if (!this.preview || typeof this.content !== "string") return null;
    return RENDERINGS.get(essenceOf(this.contentType)) ?? null;
  }

  get #previewed(): Rendering | null {
    const shown = this.#isSettled && !this.#isEmpty && !this.#source;
    return shown ? this.#rendering : null;
  }

  get #isSettled(): boolean {
    return this.state === "ready" && !this.#isReading;
  }

  get #isEmpty(): boolean {
    return this.content === "" && !this.#hostPage;
  }

  #unseal(): void {
    this.#sealed = null;
    this.#broken = false;
    this.#endPage();
  }

  #endPage(): void {
    this.#pageFrame?.remove();
    this.#pageFrame = null;
    this.#opened = false;
  }

  #syncPage(): void {
    if (this.#previewed !== "page") {
      this.#endPage();
      return;
    }
    if (!this.#sealed && !this.#broken) {
      const markup = this.#hostPage?.text ?? (this.content as string);
      this.#sealed = sealPage(markup, validLibraries(this.libraries));
      this.#broken = !this.#sealed;
    }
    if (!this.#sealed) return;
    this.#pageFrame ??= frameOf(this.#sealed, this.#opened);
    this.#pageFrame.title = this.name || "Artifact";
  }

  #choose(source: boolean): void {
    this.#source = source;
    this.requestUpdate();
  }

  #togglePage = (): void => {
    const opened = !this.#opened;
    this.#endPage();
    this.#opened = opened;
    this.requestUpdate();
  };

  #readBlob(blob: Blob): void {
    if (this.#read?.blob === blob || this.#readingBlob === blob) return;
    this.#readingBlob = blob;
    this.#reading = (async () => {
      const text = await textOf(blob);
      if (this.content === blob) {
        this.#read = { blob, text };
        this.requestUpdate();
      }
      if (this.#readingBlob === blob) {
        this.#reading = null;
        this.#readingBlob = null;
      }
    })();
  }

  #fetchPlayer(): void {
    if (this.#sound || this.#soundless) return;
    this.#fetching ??= (async () => {
      try {
        const { SoundPlayer } = await import("./sound/player.ts");
        this.#sound = new SoundPlayer(this, this.#fail);
      } catch {
        this.#soundless = true;
      }
      this.#fetching = null;
      this.requestUpdate();
    })();
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (this.#reading ?? this.#fetching) {
      await (this.#reading ?? this.#fetching);
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  get #sniffed(): { text: string | null } | null {
    return this.#read && this.#read.blob === this.content ? this.#read : null;
  }

  get #wanted(): string | Blob | null {
    if (!this.isConnected) return null;
    if (this.#previewed === "svg") return this.content;
    const { view, content } = viewOf(this.contentType);
    const native = content === "blob" && (view !== "unknown" || this.#sniffed?.text === null);
    return native && this.content instanceof Blob ? this.content : null;
  }

  #sync(): void {
    const held = this.#wanted;
    const { view } = viewOf(this.contentType);
    const type = view === "unknown" ? "application/octet-stream" : essenceOf(this.contentType);
    if (held === this.#held && type === this.#type) return;
    this.#revoke();
    this.#held = held;
    this.#type = type;
    const blob = typeof held === "string" ? new Blob([held]) : held;
    this.#url = blob ? URL.createObjectURL(blob.slice(0, blob.size, type)) : "";
  }

  #revoke = (): void => {
    if (this.#url) URL.revokeObjectURL(this.#url);
  };

  #fail = (): void => {
    this.#broken = true;
    this.requestUpdate();
  };

  #breakImage = (): void => {
    this.#revoke();
    this.#fail();
  };

  get #label(): string {
    return `${this.name || "Artifact"} content`;
  }

  #region(content: unknown, markdownView = false, describedBy: string | typeof nothing = nothing) {
    return markdownView
      ? html`<div class="body scroll-frame markdown" tabindex="0" role="region" aria-label=${this.#label}>
          <div class="document">${content}</div>
        </div>`
      : html`<pre
          class="body scroll-frame code-lines"
          tabindex="0"
          role="region"
          aria-label=${this.#label}
          aria-describedby=${describedBy}
        ><span class="content">${content}</span></pre>`;
  }

  #alone(note: unknown) {
    return html`<div class="frame" role="region" aria-label=${this.#label}>${note}</div>`;
  }

  #note(
    kind: string,
    label: string,
    detail: string | typeof nothing = nothing,
    action: unknown = nothing,
    isStatus = kind === "loading",
  ) {
    return html`<p class="note ${kind}" id=${kind} role=${isStatus ? "status" : nothing}>
      <strong class="label">${label}</strong>
      ${detail === nothing ? nothing : html`<span class="detail text-quiet-s">${detail}</span>`} ${action}
    </p>`;
  }

  #native(view: ArtifactView, name: string) {
    const url = this.#url;
    switch (view) {
      case "pdf":
        return html`<iframe class="media pdf" src=${url} title=${name}></iframe>`;
      case "image":
        return html`<img class="media image" src=${url} alt=${name} />`;
      case "audio":
        if (this.#broken) return this.#note("error", "This sound can't be played.");
        if (this.#sound) return this.#sound.render(this.content as Blob, url);
        return this.#soundless
          ? html`<audio class="media audio" controls src=${url} aria-label=${name} @error=${this.#fail}></audio>`
          : html`<div class="sound">
              <div class="picture"></div>
              <div class="strip"><div class="slider"></div></div>
            </div>`;
      default:
        return html`<video class="media video" controls src=${url} aria-label=${name}></video>`;
    }
  }

  #unrendered(label: string) {
    return this.#alone(this.#note("error", label, "Its source is under Source."));
  }

  #notice(kind: string, label: string, detail: string | typeof nothing = nothing) {
    return html`<div class="frame">
      <div class="body scroll-frame notice" tabindex="0" role="region" aria-label=${this.#label}>
        ${this.#note(kind, label, detail, nothing, true)}
      </div>
    </div>`;
  }

  #hosted({ kind, text }: HostPage) {
    if (!this.#isSettled) return this.#notice("loading", "Loading…");
    if (this.#source) {
      return this.#text
        ? html`<div class="frame">${this.#region(this.#text)}</div>`
        : this.#alone(this.#note("empty", "This artifact is empty."));
    }
    if (this.#pageFrame) return this.#alone(this.#pageFrame);
    switch (kind) {
      case "loading":
        return this.#notice("loading", "Loading…");
      case "message":
        return this.#notice("unpaged", "This artifact has no preview.", text);
      default:
        return this.#notice("error", "This page can't be shown.", "Its source is under Source.");
    }
  }

  #svg(name: string) {
    if (this.#broken) return this.#unrendered("This SVG can't be shown as an image.");
    return this.#alone(
      html`<img
        class="media image svg"
        src=${this.#url}
        alt=${name}
        @load=${this.#revoke}
        @error=${this.#breakImage}
      />`,
    );
  }

  #controls() {
    const { state } = this;
    const opens = this.#pageFrame && this.#sealed?.opens;
    if (!this.#rendering || state === "error" || (state === "ready" && this.#isEmpty))
      return nothing;
    const view = (label: string, source: boolean) =>
      html`<label class="view">
        <input
          type="radio"
          name="view"
          .checked=${live(this.#source === source)}
          ?disabled=${!this.#isSettled}
          @change=${() => this.#choose(source)}
        />
        ${label}
      </label>`;
    return html`<div class="controls head-row">
      <div class="views" role="radiogroup" aria-label="View">
        ${view("Preview", false)}${view("Source", true)}
      </div>
      ${
        opens
          ? html`<button type="button" class="scripts head-end" @click=${this.#togglePage}>
              <span class="alternatives">
                <span aria-hidden=${this.#opened}>${OPEN_LABELS[opens]}</span>
                <span aria-hidden=${!this.#opened}>${CLOSE_LABELS[opens]}</span>
              </span>
            </button>`
          : nothing
      }
    </div>`;
  }

  #frame() {
    const page = this.#hostPage;
    if (page && this.state !== "error") return this.#hosted(page);
    switch (this.state) {
      case "loading":
        return this.#alone(this.#note("loading", "Loading…"));
      case "error":
        return this.#alone(
          this.#note("error", "Couldn't load this artifact.", this.message || nothing),
        );
    }
    const { view, content: kind } = viewOf(this.contentType);
    const name = this.name || "Artifact";
    if (view === "unknown") return this.#unknown(name);
    if (kind === "blob") {
      if (!this.#url) return this.#alone(this.#note("loading", "Loading…"));
      if ((this.content as Blob).size === 0)
        return this.#alone(this.#note("empty", "This artifact is empty."));
      return this.#alone(this.#native(view, name));
    }
    const content = this.#text ?? "";
    if (content === "") return this.#alone(this.#note("empty", "This artifact is empty."));
    switch (this.#previewed) {
      case "page":
        return this.#pageFrame
          ? this.#alone(this.#pageFrame)
          : this.#unrendered("This page can't be shown.");
      case "svg":
        return this.#svg(name);
    }
    switch (view) {
      case "markdown":
        return html`<div class="frame">${this.#region(markdown(content), true)}</div>`;
      case "json": {
        const json = this.#json ?? tryFormatJson(content);
        if (json.ok) return html`<div class="frame">${this.#region(json.text)}</div>`;
        return html`<div class="frame">
          ${this.#note("invalid", "Invalid JSON, shown as text.", json.reason)}
          ${this.#region(content, false, "invalid")}
        </div>`;
      }
      default:
        return html`<div class="frame">${this.#region(content)}</div>`;
    }
  }

  #unknown(name: string) {
    if (this.#isReading) return this.#alone(this.#note("loading", "Loading…"));
    const text = this.#text;
    if (text === "") return this.#alone(this.#note("empty", "This artifact is empty."));
    if (text !== null) return html`<div class="frame">${this.#region(text)}</div>`;
    return this.#alone(
      this.#note(
        "unsupported",
        "This content type can't be shown.",
        this.contentType ? `${this.contentType} isn't text.` : "It has no content type.",
        this.#url
          ? html`<a class="download" href=${this.#url} download=${this.name}>Download ${name}</a>`
          : nothing,
      ),
    );
  }

  render() {
    const header =
      !this.noHeader && (this.name || this.contentType)
        ? html`<header class="header head-row">
            ${this.name ? html`<span class="name head-name">${this.name}</span>` : nothing}
            ${this.contentType ? html`<span class="type head-end text-quiet-s">${this.contentType}</span>` : nothing}
          </header>`
        : nothing;
    return html`${header}${this.#controls()}${this.#frame()}`;
  }
}

define(tagName, ArtifactViewer);

declare global {
  interface HTMLElementTagNameMap {
    "sl-artifact-viewer": ArtifactViewer;
  }
}
