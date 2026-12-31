# Components

The modules of `@standards-lab/web-components`, by capability. The
[README](https://github.com/standards-lab/web-components/blob/main/README.md#use) shows how a page
loads them. [layout.md](layout.md) says why each sheet is laid out as it is,
[internals.md](internals.md) why each module is built as it is, and [testing.md](testing.md) why
the tests measure as they do.

## Controls

- `./status-badge.js`: `sl-status-badge`, a label; a click dispatches `badge-select`.
- `./entry.js`: `sl-entry`, one directory or file of a document hierarchy, as [the row](#the-row).
  The whole row is a button that dispatches `open`. It shows a directory's icon or, for a file, the
  one its content type gives; its name; its status, directly after the name; and a quiet line. The
  quiet line holds a file's size and type, the item's `details`, which are short texts of the host's
  own, and the date it was updated, whose whole time is in the `datetime` attribute. `type_label` on
  a file shows in place of its content type. A blank status, label, or detail shows nothing. Its
  kind is named to assistive technology alone. `selected`, reflected, tints it and draws a bar at
  its start, moving nothing. `status-tone` (`statusTone`), reflected, shows the status in the
  components' status hues: `active` the accent hook's, `complete` green, `incomplete` orange,
  `failed` red; with none it stays muted. It formats the size and the date with the foundation's
  `formatBytes` and `formatDate`. It sizes to its content in any parent, a shrink-to-fit one too,
  and stays inside its box down to 16rem, its supported minimum width.
- `./content-icon.js`: `contentIcon(contentType)`, the svg text of web-icons' icon for a file's
  content type, as an entry shows it: `image-16` for an image, `unmute-16` for audio, `video-16` for
  video, `table-16` for a CSV, TSV, or spreadsheet, and `file-16` for every other type and for none.
- `./pagination.js`: `sl-pagination`, a page of entries between its summary and its controls, a
  `status` slot running on after the summary's text, and a `before` slot on lines of its own between
  the summary and the entries; it dispatches `page-change` and `page-size-change`. Held to a height,
  the entries scroll while the summary, the `before` slot, and the controls stay in view; unheld, it
  is as tall as its content. `--pagination-inset` is the inline inset of the summary, the `before`
  slot, and the controls, and `--pagination-reach` the room around the entries for a focus ring that
  reaches past its child; each is the foundation's `--focus-reach` when unset. An entry draws its
  ring inside itself, so a page that puts entries in a pagination sets `--pagination-reach` to
  `0px`, which runs the rows from edge to edge, and `--pagination-inset` to the rows' inset,
  `var(--space-xs)` when `--row-inset` is unset.
- `./drawer.js`: `sl-drawer`, its children in the default slot, in one of two shadow wrappers by
  the viewport. At `dock`, a CSS length, 48rem by default, and wider, read in the media query
  `(width < <dock>)` so that exactly `dock` docks, they sit in an `aside` docked inline as an
  ordinary block, a complementary landmark, always shown and taking no focus, under a header that
  holds `label` as the `h2` naming it, with no Close button, the content scrolling below it in a
  host held short; the content needs no heading of its own. Below it they sit in a modal dialog,
  closed until `show()`, `toggle()`, or `open` opens it, `open` in the markup as the page loads
  too, covering the viewport and sliding in from the inline-start edge; docked, `open` in the
  markup is reverted to false. Its header holds `label` as an `h2` that names the dialog, staying
  in view while the content scrolls, and a Close button, a glyph button showing web-icons' x-16,
  named "Close" and the label, a name it shows as a hint on hover and keyboard focus; the `close`
  slot replaces "Close" for a translation. As it opens, focus lands on its heading,
  `tabindex="-1"` and `autofocus`, not on the Close button; the heading shows no focus outline and
  is out of the Tab order, so Tab from it reaches the Close button. `initial-focus`, the
  `initialFocus` property, names the id of a child control, such as a filter field, for the modal
  drawer to focus as it opens instead; with no child of that id, focus stays on the heading, and a
  docked drawer focuses nothing. The Close button, Escape, `close()`, or `toggle()` closes it, and
  focus returns to what opened it. It dispatches `open` and `close` as the modal drawer opens and
  closes, never as the viewport crosses `dock`, which swaps only the wrapper, so the slotted content
  is never moved, disconnected, or re-created: an open drawer docks, and docked content becomes a
  closed drawer. It slides only when the reader allows motion. `modal`, a reflected boolean, makes
  it the modal dialog at every width, ignoring `dock`; setting or removing it is a switch too, so it
  closes an open drawer silently.
  `frameless`, a reflected boolean, draws the docked aside with no border, radius, or padding and
  hides its heading visually, though the heading still names the aside; the modal drawer keeps its
  frame and visible heading either way. Its mode is the custom state `docked` or `drawer`, which a page
  may style.
- `./shortcuts.js`: `sl-shortcuts`, the page's keyboard shortcuts for a help dialog, as a plain-text
  table of Keys and Action: exactly what the foundation's `bindings(dialog)` gives for the dialog
  that holds it, `bindings(null)` outside one, in its order, each key in a `kbd` as the keys
  grammar labels it, and each action the binding's registered label or its element's name. A row
  the reader's setting turns off, character keys alone while character keys are off, carries the
  word "off" after its keys and the class `off`. The screen-reader note, `NOTE`, follows the
  table. It reads the bindings again as it connects, as its dialog opens, and at each `change` in
  the document and each `storage` event. Nothing in it takes focus; it binds no key, runs no
  binding, holds no setting, and renders no `[data-keys-list]`.
- `./settings.js`: `sl-settings`, the reader's settings for a Settings dialog: the theme's color,
  scheme, space, and type rows, the registry's profile names and `SCHEMES`, then the "Code lines"
  row, `CODE_LINES_LABEL`, of the foundation's `CODE_LINES`, wrap or scroll, each row a ◀ value ▶
  radio group checked at what applies to the root, with an inert preview card beside
  them where the element's own width fits both and below them where it doesn't, and the keys
  module's character-key switch, `SWITCH_LABEL`, and wait between presses, `WAIT_LABEL`, one of
  `WAITS`. A click on a row's arrow steps it, wrapping; on a row, H and L step it, J and K or the
  down and up arrows move between rows, stopping at the ends, and the left and right arrows cycle
  its radios natively; these keys stay inside its rows, and it binds no page key. Every change is
  applied to the root and stored at once, with no Save and no Cancel, and fires a bubbling,
  composed `change` at the host. A row's step is stored through the foundation's preferences
  module, merged into the stored choice, so it changes its own key alone and the other keys keep
  their stored values; a keyboard setting is stored through the keys module's `changeSettings`. It
  reads both settings again as it connects, as its dialog opens, and at each `change` in the
  document and each `storage` event; as its dialog opens it focuses the first row's checked radio,
  unless an element in the dialog has `autofocus`. Its shadow root adopts the foundation's meta and
  structure sheets too, for the preview card's blue button and field. `rows` adds an app's own rows
  after Code lines, as [An app's own settings](#an-apps-own-settings) says.

### An app's own settings

`sl-settings` takes `rows`, a list of `SettingRow`, `{ name, label, options, value }`, each option a
`SettingOption`, `{ value, label }`, whose `value` shows where it has no `label`. They stand after
Code lines in the order given, and look and step as the element's own rows do: the keys and the
arrows treat them all as one list. With none, the element shows its own rows alone.

```js
const settings = document.querySelector("sl-settings");
const show = (value) => {
  document.documentElement.dataset.layout = value;
  const options = [{ value: "standard" }, { value: "places" }];
  settings.rows = [{ name: "layout", label: "Layout", options, value }];
};
show(localStorage.getItem("layout") ?? "standard");
settings.addEventListener("row-choose", ({ detail }) => {
  localStorage.setItem(detail.name, detail.value);
  show(detail.value);
});
addEventListener("storage", ({ key, newValue }) => {
  if (key === "layout") show(newValue ?? "standard");
});
```

- A choice shows at once and fires a bubbling, composed `row-choose`, its detail a
  `RowChooseDetail`, `{ name, value }`. The element neither applies nor stores it; the app does
  both. The element's `change` never fires for an app's row, nor `row-choose` for its own.
- The choice shows until the app next sets `rows`, and then each row shows the `value` it is given.
  So an app sets `rows` to follow another tab, or to take a choice back, and needn't set it to
  confirm one. Setting it for one row sets them all, so give each the value that applies by then,
  not the one it had when the page loaded. Changing a row in place does nothing until `rows` is set
  again.
- A row may have the name of one of the element's own, such as `color`. Both show, and the event's
  type tells them apart.
- A `value` that isn't among the options shows as it is, or "not set" where it is blank, until an
  option is chosen: H then takes the last option, and L the first.
- A row with no options shows "No options" in place of its value, after the value if it has one.
- The second of two rows of one name shows "Another row is named …" in place of its value, since
  `row-choose` couldn't tell them apart; the first works.
- The keys, Tab among them, pass over a row that shows no options or a repeated name; a screen
  reader reads it as a group, its label and then what is wrong, as it reads the dialog through.
- An app needs no `autofocus` on a row: the dialog opens on the first row, Color.

## Rendering

- `./markdown.js`: `markdown(source, { breaks, codeLines })`, a Markdown string as a Lit template
  of plain elements, by marked's lexer: raw HTML shows as text, an image as its alt text, and a
  link is an anchor only to an http, https, or mailto URL or a relative one, which `linkable(url)`
  tells; with `breaks`, a paragraph's single line break is kept as a `br`, and with `codeLines`,
  each code block's `pre` takes the foundation's `.code-lines` class. It is the one module that
  imports marked, which an import map then maps too.
- `./code-lines.js`: `CodeLines`, a Lit controller a component constructs with itself as its host:
  from the host's connection to its disconnection it mirrors `document.documentElement`'s
  `data-code-lines`, `CODE_LINES_ATTRIBUTE`, onto the host and follows each change to it, made on
  the page or applied from another tab by the foundation's preferences module, so the
  `.code-lines` blocks in the host's shadow root, which adopts `utilities.css`, follow the reader's
  preference. One observer on the root serves every connected host.

## Inspection

- `./artifact-viewer.js`: `sl-artifact-viewer`, one artifact's content by its content type, text
  from a string and the types the browser renders natively from a Blob, under a header of its name
  and content type that `no-header` (`noHeader`) leaves out, for a page whose own header shows them.
  Every state, its content or its loading, error, invalid JSON, unsupported, or empty note, is in a
  region named `<name> content`, header or not. Valid JSON is formatted from its own tokens by the
  foundation's `format.js`, never parsed and printed again, so it shows its own keys, their order,
  and its numbers; JSON that doesn't parse shows as text under a note. `viewOf(contentType)` gives a
  type's `view` and the `content` it takes, `text` or `blob`, so a consumer knows what to fetch. A
  text view is always safe, never a URL and never a document, so the viewer shows text whenever the
  content is text: "can't be shown" is left for bytes that aren't. The `content-type` decides the
  view, never a Blob's own type, and the Blob's bytes are shown as that type. The viewer owns the
  object URL of the Blob it holds: it makes it while connected and revokes it as the content or its
  type changes and as it disconnects. It sends one event, a sound's `look-change`. It imports
  `./markdown.js`, so its page maps marked too. Text, source, and JSON wrap their long lines; while
  the root's `data-code-lines` is `scroll`, each line stays whole and the region scrolls sideways.
  The viewer follows the root's attribute through `./code-lines.js`. Markdown keeps its code blocks'
  lines whole. With `preview`, HTML and SVG render, as
  [Rendering HTML and SVG](#rendering-html-and-svg) says, and so does a `page` the host made from any
  text, as [A page the host makes](#a-page-the-host-makes) says.

  | Content type, its parameters and case aside     | View                                              | Content |
  | :---------------------------------------------- | :------------------------------------------------ | :------ |
  | text/markdown                                   | rendered Markdown, scrolling                      | string  |
  | application/json, or a subtype ending in +json  | JSON formatted from its tokens, scrolling         | string  |
  | any other text/ type, text/html included        | preformatted text, as it is, never run as a page  | string  |
  | a textual application type, `TEXT_TYPES`        | its source as preformatted text                   | string  |
  | a subtype ending in +xml or +yaml, SVG included | its source as preformatted text                   | string  |
  | application/pdf                                 | an iframe, the browser's own PDF viewer           | Blob    |
  | image/*, but image/svg+xml                      | an img, at its natural size or narrower, its alt  | Blob    |
  | audio/*                                         | [a picture over a strip that plays it](#a-sound)  | Blob    |
  | video/*                                         | a video with controls, the viewer's width         | Blob    |
  | anything else, `unknown`                        | text if its bytes are; else a note and a download | Blob    |

  `TEXT_TYPES` is application/xml, application/javascript, application/ecmascript,
  application/yaml, application/x-yaml, application/toml, application/csv, application/x-ndjson,
  application/sql, application/x-sh, and application/x-shellscript. A native type's type and
  subtype must each be an HTTP token, so `image/png,text/html` is anything else; a text/ type is
  text however it is written, `text/plain,x` included, since text never gets a URL. An unknown
  type's Blob is text when its first MiB, `SNIFF_BYTES`, decodes as UTF-8 and holds no C0 control
  character but tab, line feed, form feed, and carriage return; past the MiB it shows as decoded.
  Binary bytes show the note, with a link that downloads them typed `application/octet-stream`.
  The viewer reads the Blob itself, showing the loading note until it has, and its
  `updateComplete` waits for the read. A string given for an unknown type shows as text unless it
  holds such a control character. A native type with no Blob yet, a string included, shows the
  loading note; a text type given a Blob shows as empty, as `""` does.
- `./event-log.js`: `sl-event-log`, events as a log in the order given, each its type, its time by
  the foundation's `formatDateTime` when it has one, its source, subject, and id, each labelled on
  a line of its own, then its `extensions`, CloudEvents extension attributes given as a map of
  names to strings, each on a line of its own labelled by its name, in name order, so every event
  lists them alike whatever order its map was written in; a subject, an id, and an extension's
  name and value longer than the line are cut with an ellipsis, whole in their titles, and an
  extension whose value isn't a non-empty string, or an empty map, shows nothing. Its data shows
  pretty-printed in a native details, collapsed; events appended leave those shown in place, and a
  constrained log scrolls inside, following the newest only from its end. It exports its event
  type, a CloudEvents subset, and sends no event.
- `./search-results.js`: `sl-search-results`, a search's matches under a status line, each shown as
  [the row](#the-row). The whole row is a native button. It shows the icon the match's
  `content_type` gives, a plain file's without one; its document's name; "in name" after the name
  when the match is there, and nothing when it is in the content; and its snippet. The query the
  matches were set with is marked in the name and the snippet, case-insensitively and as text. The
  count names that query too, and says how many of a paged search's `total` it shows, while any are
  shown, and with none, "No matches" names the query the empty matches were set with; it dispatches
  `open` with a match's id, and has loading and error states. Held to a height, the matches scroll
  under the status line, which stays in view; unheld, the results are as tall as their content. Its
  rows run from edge to edge, and `--row-inset` moves their content and the status line together. It
  exports its match type and binds no key.
- `./document-list.js`: `sl-document-list`, a page of documents composed of the components above, an
  `sl-entry` per document inside one `sl-pagination`, whose properties it takes under the same names
  and hands through; it marks the selected document's entry, hands a document's `status_tone`,
  `type_label`, and `details` to its entry, and has empty, loading, and error states, said on the
  pagination's summary line when it shows one. The entry's `open` and the pagination's `page-change`
  and `page-size-change` reach its listener as their parts sent them; it dispatches none of its own.
  Its rows run from edge to edge, and `--row-inset` moves their content, the summary, the status
  line, and the controls together. Held to a height, the entries scroll inside the pagination while
  its summary, the status line, and its controls stay in view; unheld, it is as tall as its content.
  It exports its document type and binds no key.

### A sound

An `audio/*` Blob shows as a picture of the sound over a strip that plays it. An `audio` element
plays the sound, and the picture follows its place. The page sets nothing to get this.

- **The picture** has one of the five looks below. It follows the place heard, and stands still in a
  pause. With `prefers-reduced-motion`, whatever the look, the whole recording stands still and only
  a line moves.
- **The strip** holds Play, a slider named "Place in the recording", the time, Mute, and the look.
  The slider's track has the shape of the whole recording. It is a native range, and its value is
  told in words: "2:10 of 10:00". In a strip narrower than 28rem, Mute and the length go, and the
  controls are at least 44px tall. A sound muted before the strip narrowed keeps its Unmute, and
  a viewer stays muted from one sound to the next.
- **The shape** is read from the file, a few seconds at a time, while the sound can already play. A
  flat line stands for what isn't known. Bars come once the whole file or its first ten minutes are
  read, and a longer file may change height once more at its end. A quiet recording is drawn up to
  eight times as tall. Silence is a row of dots.
- **These files have a shape**, whatever their name or content type says after `audio/`:

  | File                | Its sound                                                                          |
  | ------------------- | ---------------------------------------------------------------------------------- |
  | WAV                 | 8, 16, 24, or 32 bits, or 32-bit floats                                            |
  | MP3                 | any, of a constant or a variable rate                                              |
  | FLAC                | any                                                                                |
  | Ogg                 | Vorbis or Opus: the first of several side by side, each of several joined in a row |
  | MP4, such as `.m4a` | AAC, HE-AAC too, with its table at either end or in fragments                      |

- **Any other sound the browser plays** keeps the flat line and a plain track, with no look to choose:
  another container, such as WebM or bare AAC; another coding in these, such as FLAC in Ogg or Opus
  in MP4; and an MP4 whose edit list joins several parts. What lies past twelve hours is a flat line
  too.
- **A damaged stretch** is a flat line between the parts that could be read. In an MP4 it may be as
  long as ten seconds, and an MP4 cut short has a shape only if its table comes first or it is in
  fragments.
- **Where the browser stops at damage**, as it may in a FLAC or an MP4, the sound pauses, and a line
  over the foot of the picture says "The recording is damaged here." and what to do. All else stays.
  It can stop some three seconds early, since the browser reads ahead. The slider goes to either side
  of the damage, and Play goes on from the next part that has a shape. Where none is known, Play stops
  there again and says so.
- **A sound the browser can't play** at all shows the note "This sound can't be played."
- **Colors** are `--color-accent` for what was heard, `--fg-3` for what comes, and `--fg` for the
  line. A change of theme redraws them, in a pause too. Forced colors use the system's.
- The picture is `min(24rem, 50svh)` tall. A viewer held to a height gives the strip its own and the
  picture the rest.

| `look`        | What it shows                                                                      |
| :------------ | :--------------------------------------------------------------------------------- |
| `wave`        | a wave that passes a line in the middle: left of it what was heard, then the rest  |
| `bars`        | how strong the tones are at the place heard, low at the left and high at the right |
| `line`        | the movement of the air at the place heard, a few hundredths of a second of it     |
| `ring`        | the bars round a ring, which swells with the low tones                             |
| `spectrogram` | the tones of the whole recording, low to high, under a line that moves             |

A person chooses a look from the strip's last button, which names the one shown, or goes to the next
with <kbd>V</kbd> while the focus is in the viewer, on the slider too. The viewer marks that key
handled, its repeats too while it is held, so a page's own <kbd>V</kbd> stays silent, and a held
<kbd>V</kbd> changes the look once. With Control, Alt, or Meta it is the browser's,
and it does nothing while the foundation's character keys are off.

The viewer keeps no choice from one page to the next. It sets its `look` and sends `look-change`,
whose detail is `{ look }`, and the page stores it:

```js
viewer.look = localStorage.getItem("look") ?? "wave";
viewer.addEventListener("look-change", ({ detail }) => localStorage.setItem("look", detail.look));
```

A `look` that the page sets sends no event, and a name that isn't one of the five shows the wave. The
viewer binds no key on the page. For one that works wherever the focus is, a page binds its own to
`nextLook()`, which does what <kbd>V</kbd> does, and nothing while no sound with looks shows.

The player loads when the viewer gets its first sound. A page with an import map maps its icons,
`broadcast-16`, `graph-bar-horizontal-16`, `graph-stacked-area-16`, `mute-16`, `pause-16`,
`play-16`, `pulse-16`, `sun-16`, and `unmute-16`, each under `@standards-lab/web-icons/octicon/`.
Where the player can't load, a sound has the browser's own controls, and all else shows as before.
The modules under `sound/` in `dist/` are the viewer's own, and change without notice.

### Rendering HTML and SVG

`preview`, a boolean attribute and property of `sl-artifact-viewer`, off by default, renders
text/html as a page and image/svg+xml as an image. Without it both show their source. A page that
sets it must first send the header below.

**What the host sends.** The page that holds the viewer sends a Content-Security-Policy, as a header
or in a `meta`, whose `frame-src` names no address a rendered page could go to:

- `frame-src 'none'`, when the page shows no frame but a rendered page. The rendered page needs
  nothing from `frame-src`, since a `srcdoc` frame isn't held to it.
- `frame-src blob:`, when the page also shows a PDF, whose frame is a `blob:` URL.

It is a condition of setting `preview`, not a precaution. No sandbox or policy of the frame's own
stops a page whose scripts run from loading another address in its frame, with whatever it holds,
such as what a person typed into it, in the URL. Only the host's `frame-src` does. Each address it
names is one a running page can reach: `'self'` lets it send a GET request to the host's own server.

An `img-src` that names no outside address, such as `img-src 'self' data: blob:`, is a second layer.
The viewer takes each outside address off a page's images before the frame has it, since Firefox may
ask for a `srcset` before it applies the page's own policy. The host's header applies from the start.

A `srcdoc` document inherits the policy of the page that holds it beside its own, so it loads only
what both allow. A host that sends `frame-src` alone needs nothing more. One that also limits
scripts, styles, fonts, images, or media, by these directives or by `default-src`, adds to each it
sends:

| Directive    | What a rendered page needs there                                  |
| :----------- | :---------------------------------------------------------------- |
| `script-src` | `'unsafe-inline' 'unsafe-eval'`, and each of `libraries`          |
| `style-src`  | `'unsafe-inline'`, and each of `libraries`                        |
| `font-src`   | `data: blob:`, and each of `libraries`                            |
| `img-src`    | `data: blob:`; an SVG's image is a `blob:` URL of the host's page |
| `media-src`  | `data: blob:`                                                     |

Without them the page shows without its scripts, styles, or libraries, and nothing says why but the
browser's console. Without `'unsafe-eval'` only a library that makes code from text fails, such as
Vue with a template in the page. A nonce or a hash beside `'unsafe-inline'` cancels it. These
directives loosen the host's own page as well, so a host that keeps a strict `script-src` gives up
Run scripts instead.

**The types.** Only text/html and image/svg+xml render, their case and parameters aside; a `charset`
changes nothing, since the content is already a string. application/xhtml+xml shows its source: a
`srcdoc` frame reads its document as HTML, which would misread XHTML's empty elements. `viewOf()`
gives both types as it did, `text` from a string.

**The switch.** A rendered type has a row over its frame, under the header or, with `no-header`, at
the top: a choice of Preview or Source, two native radios in a group named View, and, at the row's
end, Run scripts when the page has scripts. It opens on Preview, and new content or a new type opens
on Preview again. Source is the exact text. The row shows disabled while the state is `loading`, so
the content's arrival doesn't move the frame, and not at all for an error or empty content.

**A page** shows in a sandboxed iframe titled with the artifact's name, as tall as a PDF's, and
fills a taller host. It has an origin of its own, so it reaches none of the host's page, storage, or
cookies, opens no window or dialog, and submits no form.

- With its scripts off, nothing outside the file loads and opening it contacts no one: no image,
  style, font, script, or frame, and no host name looked up for a link. Inline styles apply, and
  `data:` and `blob:` images, fonts, and media show. The page's own policy can only tighten this,
  its `base` changes no address, and its `link` elements do nothing but load a listed library's
  stylesheet.
- An image, clip, script, or frame with an address outside the page loses that address before the
  frame has it, a relative address too, so an image shows its `alt` text alone.
- A link to a place in the page goes there. A plain click on any other link loads nothing, whatever
  its `target`, but the browser may open a connection to the link's host. A person can open its
  address in a tab or window of its own, by a middle click, a click with Ctrl, Cmd, or Shift, or the
  browser's menu; the sandbox doesn't cover that tab. MathML with an outside address isn't a link.
- It is drawn on white, with dark text by default, in a dark host too, since a page that sets no
  colors was designed for white. One that sets its own shows them. A dark host doesn't give the page
  a dark `prefers-color-scheme`, so a page with a dark scheme of its own shows its light one.
- It is always in standards mode, whatever its doctype.
- A page written so that it changes each time it is read can't be checked, so it has a note saying it
  can't be shown, and its source is under Source.

**Scripts are off** until a person presses Run scripts, which shows only when the page holds
something that would run: an inline script, an inline event handler, a `javascript:` URL, or a
script from one of `libraries`. Any other script from outside, or a data block such as JSON, isn't
one. Pressing it loads the page anew with its inline scripts allowed, code they make from text with
`eval` included, and the button, its size unchanged, becomes Stop scripts, which loads the page anew
with them off. New content, a new type or list, Source, a state other than `ready`, and a
disconnection each end the page, and it starts again with its scripts off.

- A form's `submit` handler runs. The form itself submits nothing, with a handler or without one.
- `localStorage`, `sessionStorage`, and `document.cookie` throw, since the page has no storage, so a
  script that reads one unguarded stops there.

**Libraries.** `libraries`, a property alone, lists the addresses a page may load scripts, styles,
and fonts from once Run scripts is pressed. It is empty by default:

```js
viewer.libraries = ["https://cdnjs.cloudflare.com/ajax/libs/"];
```

- Each is an https URL with a host and an optional path. A path that ends in `/`, or none, lists all
  under it; any other lists that one file. An entry in any other form is skipped: another scheme, a
  wildcard, a user name, a query, or a fragment, or a space, quote, comma, or semicolon anywhere in
  it.
- It opens scripts, styles, and fonts alone, and only after the press. An image, a clip, a frame, or
  a request to a listed site stays refused.
- A page that takes a stylesheet or font from a listed site and has nothing to run offers Load
  styles, which leaves the scripts off, and then Remove styles.
- A library that doesn't load, because the reader is offline or its site isn't listed, leaves the
  page without it.
- A listed site's code runs in the sealed frame, with the reach of the page's own scripts and no
  more.
- The browser ignores an entry's path once a request is redirected, so a listed site that redirects
  can serve a file from any path of a listed host.
- A listed site is sent no referrer and no cookies of the host's, so for a library it learns only
  which file was asked for, and by which network address. A running page can write anything into the
  address it asks for, though, such as a query, so list only sites trusted not to pass on what a
  page sends.

A new array with the same entries changes nothing; one with others starts the page again.

**What a running page can still do:**

- Send out whatever it holds, what a person typed into it included. The policy keeps an ordinary page
  from loading outside files, and every page from the host's page and data, but it doesn't keep a
  page written to leak from sending its own contents: by WebRTC, by a connection opened early, such
  as a `preconnect`, whose host name can carry data, or, in Chrome, by a `link` its script adds with
  `rel="prerender"`, which requests a whole address and which no policy stops. It can also put it in
  a link's address, which goes out if a person opens that link in a new tab. A person should run the
  scripts of a page they don't trust only if nothing they type into it is secret.
- Freeze the host's page, in Firefox, with a loop that never ends: the two share a process there, so
  Stop scripts can't be pressed, and only the browser or closing the tab ends it. Chrome gives the
  frame a process of its own, so Stop scripts works.
- Go to another address. The host's `frame-src` refuses it and the frame shows the browser's own
  error page, until Stop scripts, or another choice of Preview, loads the page again.
- Read the address of the page that holds it, though nothing on that page.
- Send the host's window a message. A host that listens for `message` ignores one whose `origin` is
  `"null"`.

**The keyboard.** Tab enters the page, moves through its links and fields, and leaves it, and
Shift+Tab goes back; a page with none is one stop, where the arrow and Page keys scroll it, and the
browser draws no focus ring around a frame. While the focus is in the page, its keys are its own:
Escape doesn't reach the host, so it closes no dialog, and the app's single keys do nothing. Escape
works again once Tab, or a click outside the frame, moves the focus out.

**An SVG** shows in an `img` from a `blob:` URL typed image/svg+xml, at its natural size and never
wider than the viewer, on white. One with no size of its own takes the viewer's width when it has a
`viewBox`, and the browser's 300 by 150 otherwise. As an image it runs no script and loads nothing.
The viewer revokes its URL once it has loaded, because an SVG opened on its own is a document of the
host's origin whose scripts run; "Open image in new tab" then opens nothing. One that can't be
shown, such as malformed XML, has a note saying so, and its source is under Source.

### A page the host makes

`page`, a property alone of `sl-artifact-viewer`, gives Preview what the host made from a file the
viewer can't render itself, such as a slide deck written in Markdown or a whiteboard in JSON. It is
exported as `ArtifactPage`, and null by default:

```js
Object.assign(viewer, { preview: true, contentType: "text/markdown", content, page: "loading" });
viewer.page = { html };
```

| `page`        | Preview                                                             |
| :------------ | :------------------------------------------------------------------ |
| `"loading"`   | the loading note, while the page is still to come                   |
| `{ html }`    | the page, as an HTML artifact's                                     |
| `{ message }` | "This artifact has no preview." and the message, as text, any length |
| anything else | as if it weren't set, for an `html` or `message` of `""` too        |

`html` wins over a `message` beside it. It needs `preview`, and so the host's `frame-src` above:
without `preview` nothing changes.

- It works for any content that shows as text, its type Markdown, JSON, HTML, or SVG included, and an
  unknown type's when its bytes are text. For any other content it changes nothing.
- The switch opens on Preview. Source is the file's exact text: Markdown isn't rendered there, and
  JSON isn't formatted.
- The page is held to all that [Rendering HTML and SVG](#rendering-html-and-svg) says of a page: its
  frame, policy, Run scripts, and `libraries`.
- Set `"loading"` with the content when a page is to come, then the page or the message. Preview is
  as tall for each, so nothing moves as it arrives, and Source can be chosen meanwhile. A page given
  with no `"loading"` before it adds the switch over content already shown, which moves it.
- A page that comes, changes, or goes keeps the choice of Preview or Source, and starts with its
  scripts off. One with the same text in a new object changes nothing.
- New content or a new type opens on Preview again, but `page` stays until it is set, so set it with
  each new artifact, to null for one with no page.
- A page given before its content shows, with a note under Source that the artifact is empty. While
  the state is `loading` the loading note shows, and the switch is disabled; an error shows alone.
- The message is announced when it replaces the loading note, and scrolls inside the viewer's height.

## Conversation

- `./chat-thread.js`: `sl-chat-thread`, a conversation's items in order, a structural subset of Open
  Responses: a user's text as rendered Markdown with its line breaks kept, the assistant's as
  rendered Markdown, a refusal labelled, and a streaming reply re-rendered in place; with `verbose`,
  reasoning, function calls, and their outputs too, each collapsed in a native details, a reasoning
  item's summary on its line and its content inside, and a call's arguments and its output that are
  valid JSON formatted from their own tokens by the foundation's `format.js`. A
  `function_call_output` item takes an optional `outcome`, a field the thread adds to Open
  Responses: a label its host sets, such as "Ran", "Denied", or "Refused", which shows on the
  output's line after the call's name, id, and status, kept to one line and cut with an ellipsis
  when longer; an outcome that isn't non-empty text shows nothing. A `subagent_result` item, which
  the thread adds to Open Responses, `{type, id?, name, status, href?, label?, content?, error?}`,
  shows in either mode as a collapsed line, "Sub-agent", its name, and its status as given, holding
  its link, `label` or else `href`, and none for a blank `href`, then its error or its Markdown
  content; one whose name or status isn't non-empty text, or whose other fields aren't text where
  given, is skipped. Children slotted as `after`, such as a form the conversation waits on, sit in
  the frame after the items and scroll with them. A thread its consumer holds to a height scrolls
  inside, opening at its end and following the newest item, its last item's growth, and the slotted
  children's, only from its end or on a user's message; unheld, it is as tall as its content and
  follows nothing, so a consumer that wants it followed holds it. Its code blocks, a call's
  arguments, an output, and a fenced or indented block in Markdown, take the foundation's
  `.code-lines` and follow the reader's code-lines preference through `./code-lines.js`: by default
  each long line wraps, so nothing scrolls sideways at any width; while the root's `data-code-lines`
  is `scroll`, each line stays whole and the block scrolls sideways in its own box. A Markdown table
  keeps its own sideways scroll either way. `actions`, a `Map` from a message's id to the actions
  the message offers, each `{name, label, accessibleName, icon?, disabled?}`, puts a button for each
  action at the end of that message's header row, after its role and status, always visible. An
  action with an `icon`, the svg a web-icons module exports, which the app imports and passes, is a
  glyph button that shows the icon alone, with no hover hint; an action without one is a quiet text
  button that shows its label. Each button's accessible name is the action's `accessibleName`,
  which begins with its label. A press sends `action`, bubbling and composed, whose detail is the
  item's id and the action's name; a disabled action is drawn disabled and sends nothing. The
  actions stay on the header row's line while it has room, and wrap together onto their own line
  when it hasn't. A message with no id, or none in the map, shows no actions, and an action whose
  name, label, or accessible name isn't non-empty text, or whose icon isn't text, is skipped. An
  `input_image` part, `{type, image_url, detail?}`, in a message or among a function output's
  parts, shows as an image in its place among the text, named "Image", or in a function output
  "Image from" its call's name. The thread shows it only when its `image_url` is a base64 data URL
  of a PNG, JPEG, GIF, or WebP image, or a URL of the page's own origin, and skips any other, such
  as another origin's URL or an SVG's data URL, as it skips an unknown part. An image is at most the
  thread's width and 24rem tall, and keeps its aspect. `captions`, a `Map` from an item's id to a
  caption, shows the caption under each of that item's images, such as "Not sent: a model cannot
  receive images". Each image reserves its caption's line, so a one-line caption set later moves
  nothing.

  A `message` item takes an optional `labels`, a list of texts the thread adds to Open Responses,
  such as the command a person sent the message with. Each shows beside the role, in order, after a
  middle dot and before the status: "User · /artifact-page". A label is plain text, never markup. A
  label too long for the rest of the line moves to the next line, and breaks inside only when longer
  than a line, so it always shows whole. An entry that isn't non-empty text is skipped, as is a
  `labels` that isn't a list.

  A `go-ai:input_audio` part, `{type, format, data?, audio_url?}`, shows as an audio clip in the
  same places. Open Responses has no audio input part; this one is an extension from go-ai, the Go
  model client. `audio_url` is the thread's own field: a clip that has one plays it and needs no
  `data`. The thread shows a clip only when its `format` is `wav` or `mp3` and its `audio_url` is a
  URL of the page's own origin or, with no `audio_url`, its `data` is the clip's bytes in non-empty,
  padded base64, and skips any other as it skips an unknown part. Each clip shows as the browser's
  native audio player, named "Clip", or in a function output "Clip from" its call's name. The player
  is the browser's own size, or narrower to fit the thread, and takes the same room before the clip
  loads as after. A clip plays only when the reader plays it, and keeps playing as items are added,
  text streams in, or a caption is set. `clipCaptions`, a `Map` like `captions`, shows a caption
  under each of an item's clips, while `captions` captions only its images. Each clip reserves its
  caption's line as an image does.

  An image's or a clip's URL may be relative or absolute. The thread resolves it against the
  document's base, and takes only an http or https URL of the page's own origin with no credentials;
  another origin's URL, or a `blob:`, `javascript:`, or `file:` URL, is skipped. It can't see a
  redirect: a page whose media must never load from another origin allows `'self'` alone in its
  Content-Security-Policy. A URL that fails to load, such as a file the server no longer has, shows
  "Image can't be shown" or "Clip can't be played" in its place, as text, with its caption kept. The
  thread tries again when the URL changes or the item shows anew. Nothing moves when a URL fails, or
  when a clip by URL loads. An image by URL reserves one line and its caption's until its size
  arrives, then takes its height. A reader partway up the thread keeps their place by the browser's
  scroll anchoring, so a browser without it moves them when an image by URL loads above them. Once
  an item that held data comes to hold a URL in the same part, its image stays until the new one
  loads, and its clip loads the URL, so a clip that is playing stops, back at its start. A host that
  wants it to play on keeps the data until it ends. A page whose Content-Security-Policy limits
  images or media must allow `'self'` in `img-src` and `media-src` for URLs, and needs `data:` only
  while it gives the thread data.

  A `function_call_output` item takes an optional `artifacts`, another field the thread adds: the
  files the call saved, each `{name, version, href}`, where `version` is a whole number from 1 and
  `href` is the artifact's own URL, relative or absolute, held to the same rule as an image's: an
  http or https URL of the page's own origin with no credentials. Each shows as a link with its name
  and its version, such as "report.md v2", which is its accessible name too. An output's links
  follow one another under its line, in a list named "Saved artifacts", and wrap when the line is
  full. They show while the output is folded and while it is open. With `verbose` unset the output's
  line is hidden and its artifacts still show, alone, in its place in the conversation, so a person
  who hides the calls still gets the files. A plain press, by pointer or Enter, sends `artifact`,
  bubbling, composed, and cancelable, whose detail is the item's `id`, undefined when it has none,
  and the artifact's `name` and `version`. A host that opens its own viewer calls `preventDefault()`
  on it; otherwise the browser follows the link. A press with a modifier key or the middle button is
  the browser's own, such as a new tab or a download, and sends nothing. A followed link opens the
  file on the page's own origin, where HTML or SVG can run script, so a host serves a file it
  doesn't trust, such as one a model wrote, as a download, or under a Content-Security-Policy with
  `sandbox`. A long name wraps inside the thread, and its version never breaks. An artifact whose
  name isn't non-empty text, whose version isn't a whole number of 1 or more, or whose `href` isn't
  such a URL, is skipped.

  A `compaction` item, `{type, id?, summary?, tokens_before?, tokens_after?}`, which the thread adds
  to Open Responses, marks the place in the conversation before which the model reads a summary in
  place of the messages, while the thread still shows them all. It shows in either mode as a line
  across the thread, "Earlier messages summarized". `tokens_before` and `tokens_after` are the
  host's estimates of the tokens the model read before and after, each a whole number of 0 or more.
  With both, the line shows them in the compact form of the browser's locale, "96k → 18k tokens",
  which assistive technology reads as "96k to 18k tokens"; with one or neither, it shows none. A
  narrow line breaks between the values and never inside one. `summary` is Markdown, rendered as a
  reply's is, so text a model wrote brings no HTML of its own, and it sits behind the line in a
  native details, closed at first, that stays as the reader left it while the item keeps its `id`.
  With no summary, or a blank one, the line stands alone, with nothing to expand. An item whose `id`
  or `summary` isn't text where given, or whose estimate isn't such a number where given, is
  skipped.

  Held to a height, the thread opens at its end and follows it. A host that opens a conversation at
  one of its turns, such as one found by a search, calls `showItem(index)` with the item's place in
  `items`, directly after setting `items` or at any time later. The item's start comes to the top of
  the thread's frame, or as near it as the end of the conversation allows, at once. A reply that
  then grows leaves the reader there, unless the frame is at its end, and a message they send brings
  the thread to its end. `showItem` answers whether it did. It answers false for an index with no
  item, an item that isn't shown, such as a function call without `verbose`, a thread that isn't in
  the document, and one whose frame is only as tall as its content, as one not held to a height is:
  there the page scrolls, so the host does. It moves no focus.

  The module exports its item types, `OutputArtifact`, `ItemAction`, `ActionDetail`, and
  `ArtifactDetail`. The thread holds no application state and binds no key. The module imports
  `./markdown.js`, so its page maps marked too.
- `./composer.js`: `sl-composer`, a multi-line text field that grows to eight lines, and its send
  control. `min-rows` (`minRows`), 1 by default, is the fewest lines the field shows, so a host that
  sets 2 keeps a two-line placeholder from shrinking to one line as typing begins. A value that
  isn't a whole number of one or more counts as one, and a value above eight counts as eight. A stop
  control replaces the send control while `busy`. The composer clears the field and the files, then
  dispatches `send` with them, and dispatches `stop` when the stop control is activated. Its
  `send()` does what activating send does, so an app that sends on a key calls it; the composer
  binds no key but those of its open list of commands. Its `focus()` puts the cursor in the field,
  also when called before the element's first render, and takes the browser's focus options, such as
  `preventScroll`; a disabled composer takes no focus. `label`, "Message" by default, names the
  field, and the optional `description` describes it, each in a visually hidden element, so a
  placeholder in glyphs, such as "↵ to send · ⇧↵ for a newline", can be said in words, such as
  "Enter to send, Shift+Enter for a newline"; empty, the field has no description. While `accept`, a
  comma-separated list of media types, where `type/*` matches every subtype, names one, the composer
  takes files of those types as attachments. An attach control before the field, a paperclip glyph
  button named "Attach files", opens the native file picker limited to those types, and files pasted
  into the field attach too. Each attached file is a chip in a strip above the field, with a remove
  control and its name, cut by an ellipsis when longer than the strip; the chips wrap as a row. A
  file of another type, larger than `max-file-size` (`maxFileSize`) bytes, or past `max-files`
  (`maxFiles`) files isn't attached. `maxFileSizes`, a property with no attribute, sets a limit per
  media type. It is an object that maps a media type or a `type/*`, matched as `accept` matches, to
  a limit in bytes, such as `{"audio/*": 10485760}`. An exact type wins over a `type/*`, and
  `maxFileSize` is the limit for a type that no entry matches. A type whose entry isn't a positive
  number has no limit, not even `maxFileSize`, and a `maxFileSize` that isn't a positive number is
  no limit either. A refused file's name and the reason, which for a size names the limit that
  refused the file, show under the strip until the next attachment or send, in a status region that
  a screen reader announces, a repeated refusal included. `send`'s detail carries the files, and
  sending clears the strip; files alone don't make the composer sendable without text. The app reads
  or sets the attached files through `files`. With no `accept`, the default, the composer shows and
  sends as it does without attachments, with `files` empty.

  Given `commands`, a list of `Command`s, `{id, name, source?, description?}`, the composer offers
  them in a list. A `/` typed as the field's first character opens it, as does the command control,
  a glyph button named "Choose a command" before the field. The list lies over what is above the
  field and moves nothing. It is as wide as the composer, shows about five rows, scrolls inside, and
  is never taller than what is visible above the field, so a host keeps room there. Each row shows
  the command's name, its source at the row's end, and its description, each cut to one line. An
  entry whose `id` or `name` isn't non-empty text, whose `source` or `description` is given and
  isn't text, or whose `id` an earlier one has, is left out.

  The text typed or pasted after the `/` narrows the list, ignoring case, to the commands whose
  names hold it, then those whose descriptions do. All of that text counts, wherever the caret is in
  it. With no match the list closes and the text stays, so a message that starts with a path, such
  as `/etc/hosts`, is ordinary text. A `/` that is pasted or set opens nothing.

  Focus stays in the field. The up and down arrows move the current row, Enter or Tab picks it, as a
  click on any row does, and Escape closes the list alone. Those keys, with the repeats of one held
  down, reach no listener on the composer, so an app's own Enter and Escape there don't act on them;
  only a capturing listener above the composer hears them. A key pressed with a modifier, or while an
  input method composes, is left alone, as is every key while the list is closed.
  Typing on after Escape opens nothing. The command control then opens the list again,
  narrowed by the `/` text when a command matches it.

  A pick clears the `/` text, which is the `/` and the text typed or pasted after it. A draft that
  the `/` was typed in front of isn't part of the `/` text: it doesn't narrow the list, and a pick
  leaves it. Text cut from the draft and pasted into the `/` text becomes part of the `/` text, so a
  pick clears it. An edit that reaches from the `/` text into the draft, such as typing over a
  selection of both, adds what it inserts to the `/` text, and what is left of the draft stays the
  draft. Typing in the draft closes the list, and typing in the `/` text again opens it.

  When the composer can't be certain where an edit fell, it closes the list, clears nothing, and
  counts the `/` text as part of the draft from then on. It does so after every undo and redo, a
  drag or a drop, a composition in the draft, and a change a script makes. Deleting the `/`, pasting
  over it, or setting `value` has the same effect. Typing on then opens nothing until a new `/` is
  typed first. The command control then lists every command, and a pick leaves all the text, the old
  `/` included.

  The command picked shows as a chip before the files', with a remove control that returns focus to
  the field; a second pick replaces it. A command can be picked while `busy`. `chosen` is the choice
  as a list of at most one, which the app reads or sets. A chosen command can be sent with no text.
  `send`'s detail carries it, `{text, files, chosen}`, and sending clears it.

  The composer dispatches `commands-open` each time the list opens, so an app can read its commands
  again. The app may set `commands` while the list is open, and the current row stays while its
  command is there. With no `commands`, the default, the composer shows no command control or list.
  The control comes with the first command and narrows the field, so an app sets `commands` before
  it shows the composer where it can.

  The module exports `Command` and its events' detail types. It imports the `command-palette-16`,
  `paperclip-16`, and `x-16` icons, so its page maps all three.
- `./call-decisions.js`: `sl-call-decisions`, the calls an agent waits on a person's decision for.
  Each call is a group named by its tool. An optional `warning`, a short text in the host's own
  words such as "Writes outside notes/drafts", marks a call that needs a closer look: the call's
  frame takes the danger color, and a filled tag beside the tool shows the text whole. A warning
  that doesn't fit one line breaks after a slash, between words, and after a hyphen, as the browser
  does, and inside a word only when that word alone is wider than the line. The warning is part of
  the call's accessible name. Its optional `conditions`, short labels such as "Network on", follow
  in order as chips in a row that wraps between them. Each chip stays on one line and is cut with an
  ellipsis, its whole text in its title, only when wider than the call; a call with no conditions
  shows no chip and reserves no room. An optional owner label, such as a sub-agent's name, follows
  on its own line, apart from the chips, then an optional summary above the arguments, such as the
  description a model wrote for the person approving. Arguments that are valid JSON show formatted
  from their own tokens by the foundation's `format.js`, and any other text shows as it is. Each
  call takes one choice from a radio group of Allow once, Always allow, and Deny. Always allow is
  offered only when the host gives the call an `always` label, which becomes the option's text, such
  as "Always allow run_command"; Deny opens a note field. The element holds no choice: the host sets
  `choices`, a map from each call's id to its `Choice`, `{decision?, always, note}`. Each change
  dispatches `choose` with the call's id and its choice as it now stands, and the controls keep
  showing the host's choices until the host sets the change. Under the calls, a polite status counts
  the chosen calls ("2 of 3 chosen"), and Send decisions, enabled once every call is chosen,
  dispatches `decide`; while `busy`, nothing can be changed or sent. A call without an id or a tool,
  or with an id an earlier call has, shows nothing, and neither does a blank warning, condition,
  owner, summary, or always label; an Always allow choice on a call without an always label counts
  as none. A long summary wraps inside the element. The arguments follow the reader's code-lines
  preference as the chat thread's code blocks do: by default they wrap, breaking a long unbroken
  command anywhere, and while the root's `data-code-lines` is `scroll`, each line stays whole and
  the block scrolls sideways in its own box. With no call to show, the element shows nothing. It
  exports its call, choice, and event detail types and its label text, and binds no key. The host
  places it, such as at the end of a chat thread in its `after` slot.

## Ingest

- `./upload-dropzone.js`: `sl-upload-dropzone`, a zone that takes files by drop or through its
  picker button, and the app's uploads below it, each with its progress and a cancel control or
  its finished state; it dispatches `files-select` with an array of the files, and
  `upload-cancel` with an upload's id. It exports its upload type and binds no key.
- `./stage-timeline.js`: `sl-stage-timeline`, a run's stages as a connected, ordered list of steps
  in their positions' order, each its name, its state's label and marker, and its time by the
  foundation's `formatDateTime`, a complete or an incomplete stage's `completedAt` or a failed one's
  `failedAt`. A stage's `state` is `pending`, `active`, `complete`, `incomplete`, for one that ended
  with only part of its work done, or `failed`. Given a `startedAt`, a complete, incomplete, or
  failed stage shows its duration to that time, and an active one the time elapsed, ticking each
  second, by the foundation's `formatDuration` in its digital style; a start that doesn't parse, or
  that comes after an ended stage's end, shows none. An `attempt` above 1 shows as "Attempt n". A
  `note` shows on its own row under the detail line, and a failed or an incomplete stage's `reason`
  under that; both are part of the step for assistive technology and wrap to the timeline's width
  without widening it. The active stage is the current step, and a stage that advances or ticks
  changes in place, moving nothing. It runs one timer, only while connected and an active stage has
  a valid start. It exports its stage type, holds nothing focusable, and sends no event.

## Sheets

- `./row.css`: [the row](#the-row), which a page may link.
- `./*.css`: each other sheet is a component's, which its module imports itself.

### The row

`row.css` gives a list of the page's own the row that the entry, the document list, and the search
results show. Link it after the foundation's entry; it is in the layer `components`, so a page's
later layers win over it. Its header documents every class.

```html
<ul class="list-bare" aria-label="Uploads">
  <li class="row">
    <button type="button" class="row-main">
      <span class="row-icon"><!-- contentIcon("application/pdf") --></span>
      <span class="row-words">
        <span class="row-name">annex.pdf</span>
        <span class="row-status row-status-failed">Not uploaded</span>
        <span class="row-quiet">
          <span class="row-part">3.1 MB</span>
          <span class="row-part">PDF</span>
        </span>
      </span>
    </button>
    <div class="row-actions"><button type="button">Try again</button></div>
    <div class="row-under">The connection was lost.</div>
  </li>
</ul>
```

- `.row-main` may be a button, a link, or a `div` for a row that opens nothing; only the first two
  tint the row when pointed at.
- The icon, the status, the quiet line, `.row-actions`, and `.row-under` are optional. Leave out the
  element of a blank status or part, or its dot shows.
- `.row-selected` on the row marks the selected one to the eye. Say it to assistive technology with
  `aria-current` on the item.
- `--row-inset`, set on the list or an ancestor, is the inline space between a row's edge and what
  it holds: `--space-xs` when unset. The line and the tint keep the row's whole width.

## Examples

`examples/components.html` puts the status badge, the entry, and the pagination on one page, with
its import map, and the [Settings and Help pattern](../README.md#settings-and-help) in its header,
which the settings and shortcuts pages carry too. `examples/glyphs.js` fills the pages' web-icons
markers. Each component has a specimen page, `examples/<name>.html`, for `status-badge`, `entry`,
`pagination`, `artifact-viewer`, `chat-thread`, `composer`, `call-decisions`, `upload-dropzone`,
`stage-timeline`, `event-log`, `search-results`, `document-list`, `drawer`, `settings`, and
`shortcuts`. A specimen page shows every state of its component, labelled, then again in a section
390px wide, the narrow case at text 100%, and, for a component that holds a control, one instance
reached by the keyboard to show its focus ring: the screenshot script focuses the focus section's
`[data-focus-start]` mark, which takes focus only by script, then presses Tab as many times as the
mark's value says, so `:focus-visible` matches. A page whose component draws its own frame drops the
dashed one, so a capture shows the component's frame alone. The drawer's mode is the viewport's, so
its page is an app's frame instead, its states the page's at two widths: docked, and docked and
frameless, at 1280px, and closed, open, open right to left, and frameless and open at 390px; its
Frameless checkbox sets the Documents drawer's `frameless`, and its `initial-focus` names the
filter, which the open drawer focuses. Its Outline drawer is `modal`, and its captures open it at
1280px, then reach its Close by Tab. The settings and shortcuts captures add each page's dialog,
opened by its key. The specimen pages link the foundation's `page-full.css` and import its
`register-full.js`, so a profile applies by its attribute on the root.
