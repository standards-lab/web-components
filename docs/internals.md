# Internals

Why each module is built as it is, where its code and its exported documentation don't say.
[components.md](components.md) documents what each module provides, and [layout.md](layout.md) why
each sheet is laid out as it is.

## Every element

- An element declares its reactive properties in Lit's static `properties` map, in place of
  decorators. Each field is `declare`d, so the class emits no field to shadow Lit's accessor, and
  gets its default in the constructor. Lit's converters give the attribute contract: a removed
  number attribute is null, and an `Array` attribute is parsed as JSON, null when it isn't valid.
- A list that can hold focus or grow in place (the chat thread, the call decisions, the event log,
  the search results, the document list, the stage timeline, the upload dropzone) renders through
  Lit's keyed `repeat`, keyed by the item's identity, so an item keeps its nodes as the list
  changes around it: a focused control stays with its item, an opened details stays open, and a
  streaming item re-renders in place.
- A frame that scrolls when its consumer constrains it takes `tabindex="0"`, `role="region"`, and a
  name, so the keyboard reaches it by Tab and its arrow and page keys scroll it.
- The chat thread and the event log judge a frame to be at its end within two pixels, divided by the
  CSS zoom below 1: the integer heights and the scroll position, snapped to the device pixel, leave
  up to two pixels between, more where a device pixel is more than a CSS one, and within one CSS
  pixel the follow would stop by itself at a zoom of 0.9 or 1.1. A browser without `currentCSSZoom`
  is taken as unzoomed.
- Valid JSON is shown by the foundation's `tryFormatJson()`, formatted from its own tokens:
  `JSON.parse` decides validity alone and its value is thrown away, since printing it would move
  integer-like keys first, rewrite numbers, and drop duplicate keys. Text whose formatting would
  pass the longest string, a `RangeError`, shows as it is.

## Artifact viewer

- A native view's type and subtype must each be an HTTP token: an object URL's bytes carry the
  type, and a browser that can't parse it as one type sniffs the bytes, or reads it as a list and
  takes its last type, so `image/png,text/html` opened from an `img` would load as a page.
- The object URL is made of a slice of the Blob typed by the content type, so the browser renders
  the bytes as the view does, whatever the Blob says: a PDF's frame never loads them as a page. An
  unknown type's binary Blob gets a URL only for its download link, typed
  `application/octet-stream`, so the link, opened rather than downloaded, never renders the bytes.
  A URL no longer wanted is revoked before another is made.
- An unknown type's Blob is read only to its first MiB to decide, so a large binary Blob is never
  read whole; a read that ends after the content changed is dropped.
- A state that shows a note alone names the frame around it as the artifact's region, as the
  scrolling region is named in the states that show content, so no region nests in another.
- An `audio` element plays a sound, and never through Web Audio: a sound routed there falls silent
  where its context may not start. So the shape can't come from what plays, and the file is read a
  second time.
- The shape is read in pieces of some ten seconds, each made a complete stream for
  `decodeAudioData` of an `OfflineAudioContext`, which needs no press. An hour decoded whole would
  take over a gigabyte. A WAV's samples are read as they are.
- An MP3 is cut between frames. A frame may use bits of the ones before it, so each piece starts ten
  frames early and those are left out. The last second is never a piece of its own, since an MP3's
  last frame fails to decode alone. The delay that the file's `LAME` tag gives is taken off, as the
  browser takes it off when it plays, so the picture is at the place heard. The time that damaged
  bytes took is worked out from the bytes a second takes around them.
- MP3, Ogg, FLAC, and MP4 give their own parts, a page or a frame each, and `sound/parts.ts` cuts
  any run of parts into pieces. A part says where the decoder's first sample stands when it starts
  there, so a piece is placed by the file's own times and an encoder's delay never moves it. A piece
  keeps offsets and never bytes: an hour of MP4 keeps 310 KB, two bytes a frame, and any other keeps
  a few numbers a piece.
- An Ogg page tells the time at its end alone. Its start is worked out from its packets: an Opus
  packet's first byte tells its length, and a Vorbis packet's names a mode, whose block's size the
  setup packet holds at its very end, so that is read backward. The decoder gives nothing for the
  first Vorbis packet, and drops Opus's delay from each piece as it does from the file. The packets
  that a stream starts with are given again to each piece, their comments left out, since a cover
  picture may be among them.
- An Ogg page counts only if its checksum holds, and a page lost, or a time that its packets don't
  explain, ends the run. A seek in an Ogg file goes by the pages' times, so a file cut from a live
  stream, whose first page isn't at zero, has a flat line before it.
- A FLAC frame's start can turn up among its samples: the probe met one in an hour. So a cut counts
  only where the next frame's number stands and the frame's own checksum holds. The head given to
  each piece leaves out the length and the sum of the whole, which a piece hasn't.
- An MP4's frames get an ADTS head each, which makes any run of them a stream. The start that its
  edit list skips is taken off, as the browser takes it off. HE-AAC's delay, and an `iTunSMPB` tag,
  move nothing in the browser either. Damage inside a frame can't be told from the file, and the
  browser stops decoding at it, so the rest of that piece stays flat.
- A file is never trusted. A table's rows are counted by the bytes it has, a frame must lie past the
  one before and within the file, a piece ends at a fixed number of samples and of bytes, and a
  search that keeps meeting false starts ends when it has read four times the file.
- An `audio` element that met damage plays nothing more until `load()`. The player calls it with the
  next seek or Play and not at once, so the place stays and nothing is tried again by itself. The end
  of the damage is the start of the next stretch of the shape, which was decoded, so it is known to
  play. The gap may start up to four seconds after the place, since the browser fails when it reads
  the damage and not when it plays it.
- Each hundredth of a second keeps its loudest sample in one byte, 360 KB an hour, by its square
  root, so a quiet recording that is lifted keeps its detail. 0 is kept for what isn't known.
- The height is set by the level that 1 in 100 of the sounding hundredths pass, so one click doesn't
  keep a quiet recording low. It is set at most twice, as the bars would otherwise pump while the
  file is read.
- A container is a module under `sound/` that says whether a file is its own and cuts it. A piece
  holds no bytes, only how to read them, so any piece can be read again at once: a cut can only go
  from the file's start.
- A look is a function of the canvas, its size, the place, what is known, and the colors. Bars, ring,
  and line need the samples at the place, so the piece it is in and the nearer of its neighbors are
  decoded again, and only those two are kept. Until they are there, the canvas keeps what it showed.
- The bars rise quickly and fall slowly. That is worked out anew from the half second before the
  place, at sixty places a second, and not from the last picture, so one place has one picture. The
  two channels go through one transform and the stronger counts, since a sum would be silent where
  one is turned against the other.
- The spectrogram is gathered as the shape is read, in 360 to 720 columns: when the columns run out,
  each two become one. So it needs no length first, and 12 hours take as much as a minute. While only
  the place changes, only the strip between the old line and the new is painted.
- The player and its icons load with the first sound, so a page that shows none needs none of them.
- The canvas takes its colors from its own `fill`, `stroke`, and `color`, which the sheet sets from
  the tokens. The three have a transition of a millisecond, whose end tells the viewer of any change
  of theme, on whatever ancestor it was made.
- The player's text, slider, and pictures are written outside Lit's update, since they change with
  each frame. The controller asks for a frame only while the sound plays in view, or when something
  changed since the last picture.
- `preview` is off by default because its safety rests on a header only the host can send, so an
  upgrade never renders a page in a host that hasn't chosen to.
- `viewOf()` gives HTML and SVG as `text`, whether `preview` is set or not: both are rendered from
  the string their source shows, so a consumer fetches one thing, and one that lists the views it
  shows needs no new name.
- The frame's document is a `base` and the policy, written as text, then the page. Nothing in the
  page can come before them, whatever its doctype, prolog, or tags, and the policy's place rests on
  no reading of the page: where a document's named elements hide its own properties, as Firefox does
  in a parsed document, `<form name="head">` would take the place of `head`. A byte order mark is
  dropped, since it would open the body.
- `DOMParser`, which runs and loads nothing, reads the page as the frame will, to find what it holds
  and to hold back what the policy can't. It reads by the element prototype's methods where a form's
  fields could hide the form's own, and reaches the first element through an iterator of the host's
  document. The element's own frame is the only place the text is ever a page; Source shows the text
  itself.
- A page with nothing to hold back goes to the frame as it is written. One changed is written out and
  read again until a reading changes nothing, since HTML written out and read again can give other
  elements than it was written from. After five readings that each change it, it isn't shown.
- The policy alone doesn't keep a page from outside: Firefox asks for a `srcset` before it applies a
  `meta` policy, even one that leads the page, and Chrome connects to a frame's address before it
  refuses it. So `src`, `srcset`, `poster`, `background`, an `object`'s `data`, and an SVG or MathML
  element's `href` are dropped unless their address is `data:`, `blob:`, `about:`, `javascript:`, or
  a place in the page. A `srcset` stays only when it is a plain list of `data:` and `blob:` images
  with no comma inside one, since a browser can end an address or a descriptor at a comma. A
  relative address goes too, since Firefox asks for `//host/x`. A script from outside is removed
  whole, since one left without its address would run the text inside it. An address in CSS stays,
  and the policy refuses it.
- A listed library's script and sheet are outside addresses until the press, so the page is read
  twice when there are `libraries`: for none, and for those listed.
- MathML's `href` is a link in Firefox, which ignores its `target`, so it is dropped and not aimed.
- `x-dns-prefetch-control` set to `off` follows the policy, since Firefox otherwise looks up the host
  of each link as a page opens. Each nested page leads with it too, as it isn't inherited.
- A nested `srcdoc` page inherits the policy, and all that a page is held to holds for it.
- The page's `base` is `about:srcdoc`. Without it, a `srcdoc` document takes its host's base, so a
  link to `#stages` would load the host's page in the frame. With it, such a link stays in the page
  and a relative one has no address.
- Each form, and each link to anywhere but the page, gets the target `_blank`, which the sandbox
  refuses in silence. One left to its own target would load in the frame, where the host's
  `frame-src` puts the browser's error page over the artifact; Chrome does so for a form before
  `form-action` refuses it. A button's `formtarget` is dropped for the same reason, and so is an SVG
  animation of a link's address or target, which runs with the scripts off. A link in the page gets
  `_self`, against a target the page's own `base` sets.
- A `link` element is removed unless it is a listed library's stylesheet: the policy refuses all the
  others could load, but doesn't govern a connection opened early, as `preconnect` asks.
- An entry of `libraries` is held to a pattern before the URL parser reads it, since the parser
  would accept and rewrite what the policy would read as another source or directive. The policy
  takes the parser's form, with its dots resolved.
- `libraries` compares by its entries, not by its array, so a host that writes the list inline in
  its template doesn't restart a running page each time it renders.
- The policies are `default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src
  data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'`, and, once Run scripts is
  pressed, the same with `; script-src 'unsafe-inline' 'unsafe-eval'`. Each listed library then
  follows `'unsafe-inline'` in `style-src`, `'unsafe-eval'` in `script-src`, and `blob:` in
  `font-src`. `'unsafe-eval'` opens nothing that an inline script doesn't have, and Vue needs it for a
  template in the page. The sandbox is empty, then `allow-scripts allow-forms`: without
  `allow-forms` a form's `submit` handler never runs, and `form-action 'none'` still refuses the
  submission. With `allow-same-origin` a page could reach its host and drop its own sandbox.
- A prerender that a script asks for in Chrome isn't stopped by the frame's policy, by the host's, or
  by the sandbox, so it is a documented limit, as WebRTC is.
- Firefox runs the frame in its host's process however it is made: from `srcdoc`, a `data:` URL, or a
  `blob:` URL.
- The viewer builds the iframe itself, its sandbox set before its `srcdoc`, and a new one for each
  change, since a frame keeps the sandbox it loaded under until it navigates. It takes the frame out
  as it disconnects, so a viewer moved in one task doesn't load a running page again.
- A page whose only scripts are from unlisted sites offers no Run scripts, since the policy refuses
  them and a press would change nothing.
- `page` is one property of a word or an object, so the page or the message that comes replaces
  `"loading"`, with no second property to clear. It compares by its text, so a host that writes the
  object inline in its template doesn't restart a running page each time it renders.
- A host's page takes the place of the content only where the page is sealed, so a page has one path
  to the frame whoever wrote it.
- A host's page is offered for an unknown type's Blob while it is read, the switch disabled, so the
  switch doesn't come late; bytes that prove binary take it away.
- The loading note and the message over a host's page are one paragraph, a status that stays as its
  text changes, so a screen reader reads the message.
- `no-header` names the departure from the default, the header shown, because a boolean attribute
  is true by its presence, as the platform's `novalidate` and `nomodule` do.

## Call decisions

- The calls render through Lit's keyed `repeat`, keyed by the call's id, so a focused radio or a
  note being typed stays with its call. A call whose id an earlier call has is skipped, because a
  key must be unique.
- The controls always show the host's `choices`. Each change sends `choose` and then renders
  again, and the controls bind `checked` and the note's value through Lit's `live`, so a host that
  sets the change in its listener sees it, and one that doesn't sees the controls return to its
  choices.
- `choices` is a `Map`, so a call id such as `constructor` or `__proto__` reads no inherited value.
- The count is a `role="status"` paragraph, announced politely as it changes.
- The legend holds the tool and the warning; the conditions and the owner follow it inside the
  frame. The fieldset's `aria-labelledby` names the group by the tool, the warning, the conditions,
  and the owner, in that order, so each stays in the call's group name. The conditions sit in a box
  of their own, apart from the owner, which names whose call it is; a call with no condition
  renders no box.

## Chat thread

- An update follows the newest item when the frame was at its end before it, showed no items yet,
  or the update adds a user's message, the newest or the one before the reply's first text when the
  consumer adds both at once. The frame is at its end when it is at the end of either the scroll
  height now or the one last seen. Measured against the height now alone, content that grew since
  the last update and that the observer hasn't followed yet, such as the slotted children or an
  image, would make a delta arriving before the observer's callback read the reader as scrolled
  up, and the thread would stop following.
- An image that loads grows its item after the update that added it, and a reply may have begun
  below it by then, so the follow takes an image's growth in any item. Each time the thread records
  its heights it records the natural size of each image the reader can see, and a natural size that
  changed since is an image that loaded. An image in a closed details isn't recorded, so opening the
  details later isn't read as one.
- The browser's scroll anchoring moves the scroll position down by the height of an image that
  loads above the view. Against the old scroll height that reads as at the end for a reader who was
  short of it by less than the image. The thread therefore keeps whether the reader was at the end,
  from each `scroll` event and each record of the heights, and trusts the old height only when they
  were. It sets no scroll position for a reader short of the end, whom anchoring serves.
- `showItem` performs the pending update itself, so it can place the frame and answer in the same
  call, and the opening at the end that the update brings is over before it. It also shows the
  `after` box at once, which `slotchange` would show later, so the room under the item counts.
- An element slotted after the items, such as the call decisions, may render after `showItem` was
  called. When the item is held short of the top by the end, that growth would read as growth at the
  end and take the thread there. Until the next frame is drawn, the thread therefore answers a
  growth by placing the item again.
- The thread can't read whether its consumer holds it to a height, so `showItem` compares the frame
  with its content: a frame as tall as its content has nothing to scroll.
- An update that isn't of the items, such as a caption or a failed URL, records the heights anew, so
  it first follows any growth the observer hasn't seen.
- The last item growing with no update, a details opened in it or an image that loads, is watched by
  a `ResizeObserver` on the frame's content rather than the details' `toggle` event: it sees every
  cause and leaves the details toggling natively. Its callback runs after layout, so the reader's
  place is measured against the scroll height last seen; a scroll listener could read the grown
  height. Every resize records the heights it leaves, so a growth above the end, which leaves the
  reader short of the new end, measures the next growth of the last item against the end as it now
  is. The scroll leaves the content's size alone, so it never loops the observer.
- The `after` slot sits in a box of its own after the list, which the same observer watches, and
  the growth it follows is the last item's and that box's together. The thread hides the box while
  no element is assigned to the slot, setting `hidden` on `slotchange` rather than in its render,
  so an empty box's padding takes no room and the first child slotted reaches the observer as a
  growth it follows.
- Connected again, the frame is measured and observed anew, so the observer's first callback finds
  the content as the reader does and scrolls nothing on its own. Detached, the frame has no layout
  to follow or measure.
- A sub-agent result is checked before it renders, and one that fails the check
  ([Components](components.md#conversation)) is skipped as an unknown item is. Its status is text
  to show, not an `ItemStatus`, so an app passes its own states through.
- A compaction is checked the same way. Its estimates go through `Intl.NumberFormat`'s compact
  notation, whose English thousand is "K"; the thread writes the SI prefix, "k", as the foundation's
  byte sizes do.
- A reasoning item's summary parts join into one run; a part with no text yet, as one just begun
  streaming, is no summary. The standalone line puts no whitespace before its kind, which would
  widen it past the summaries' marker.
- A clip given as data plays from a data URL rather than an object URL, so the thread has no URL to
  revoke.
- The thread shows a checked URL as it resolved it, so what it checked is what loads, even if the
  document's base changes.
- The `error` event of a URL marks its record failed, and the record lasts while the part's URL is
  the same, so a failed URL is asked for once, not on every render. Data that doesn't decode isn't
  marked: the browser shows it as before.
- The thread dispatches `artifact` itself, since the foundation's `emit` sends an event that can't be
  canceled. A middle press is an `auxclick`, not a `click`, so only the modifier keys are checked.
- An image's element is the same whether its source is data or a URL, so a stored item that replaces
  a provisional one with the same id sets `src` on the image shown, and the browser keeps drawing
  the old image until the new one is complete. Setting `src` on a player resets it, so a playing
  clip can't carry over.
- An image's or a clip's base64 can run to many megabytes, so the thread checks it once, and builds
  a clip's URL once, rather than on each render of a reply streaming beside it. For each part, by
  the item's key and the part's index, the thread keeps which field it read, its string, the format,
  and the URL they gave, or none for a part it skips. The next render uses that URL while all three
  are the same. The thread compares the strings rather than the part objects, so a part changed in
  place is checked again, and one copied into a new object isn't.
- Comparing two references to one string is immediate, but comparing equal copies reads every
  character. Each render therefore keeps the strings it read, so a new copy is compared in full only
  on the first render that reads it. The thread gives Lit the URL it first kept, which is the string
  Lit last committed, so Lit's own comparison is immediate too.
- Each render keeps only the parts it read, so the thread doesn't hold a removed item's strings.
- A playing clip stops when its element is removed or moved, or its `src` is set again, so an update
  keeps each clip's element in its place. The items render through the keyed `repeat`, and an
  output's blank text keeps its position among the parts, so text arriving in it doesn't move a clip
  after it. An item whose id changes renders as a new item, so its clips load again and a playing
  one stops.

## Code lines

- The controller mirrors the root's attribute rather than reading it in a selector, because a
  shadow root's sheet can't select on an ancestor outside it; `:host([data-code-lines])` can.
- It names the attribute itself rather than importing it from the foundation's `preferences.js`,
  which applies the stored choice to the root as it loads: a page that uses a chat thread without
  the preferences module keeps whatever it set on its root.
- One `MutationObserver` on the root, filtered to the attribute, serves every connected host, and
  disconnects when the last host does, so a page of many threads watches the root once and a page
  that removed them all watches nothing.

## Composer

- `send()` clears the field, the files, and the chosen command before `send` goes out, so a listener
  that sets `value`, `files`, or `chosen`, restoring the draft when its send fails, keeps what it
  set.
- `focus()` performs a pending update first, so the field is there before the first render, and
  `disabled` set just before it holds.
- `min-rows` sets a custom property on the field that its sheet's `min-block-size` reads, so the
  field still sizes to its content above it. The native `rows` stays 1: under
  `field-sizing: content` it sizes nothing, and a placeholder counts as content, so without the
  minimum a two-line placeholder would shrink to one line as typing begins.
- Send and stop are one button, so focus stays across the swap; both labels sit in its one cell.
- A disabled control keeps focus and takes no keys, so when the button turns disabled while it holds
  focus, focus moves to the field; while the composer is disabled the field takes no focus either,
  and focus is left where it is.
- A paste that carries files attaches them and prevents the default only when it carries no plain
  text, so a paste of a spreadsheet cell, which carries both, still pastes its text.
- A refusal for size keeps the limit that refused its file, so each refusal shown names its own
  file's limit, and a limit changed later doesn't change it.
- The composer empties the file picker's input after each pick, so picking the same file again
  fires `change`.
- While attachments are offered, the composer always renders the refusals' status region, empty
  and zero height until a refusal, so the region is in the accessibility tree before its first
  announcement. A refusal that follows a shown one empties the region for a frame, held at its
  height, then fills it, so a screen reader announces the refusal even when its text repeats, and
  nothing below moves. `updateComplete` waits for the fill.
- A capturing listener that the constructor puts on the host handles the command list's keys and
  stops their events. It runs before any listener a page adds to the element once it is defined; a
  bubbling listener in the shadow root would run after a page's capturing one.
- The composer remembers the key that picked or closed until the next fresh press, so the repeats of
  that key, which come once the list is closed, don't send the message or stop the answer.
- The composer reads whether a `/` was typed first from the input event's type and data, since the
  text alone can't tell a typed `/` from one that was pasted, set, or left by a deletion.
- The composer keeps the position where the `/` text ends, and moves it with each edit. The caret
  after an edit doesn't tell where the edit fell, so `beforeinput` records the selection before it.
  The recorded selection and the change in length give the stretch that was edited. When replacing
  that stretch doesn't turn the old text into the new, the composer drops the position, and the `/`
  text counts as a draft.
- A composition replaces its own earlier text, which the selection doesn't cover. The composer keeps
  the position through a composition only when the selection before it was in the `/` text and the
  whole draft still follows after it.
- An undo, a redo, a drag, and a drop don't say where they fall, so each drops the position. With no
  position kept, the command control treats nothing in the field as `/` text.
- Escape keeps the position, so the command control opened after it still leaves the draft.
- A textarea may not take the role `combobox`, nor `aria-expanded`, so the field names its list by
  `aria-controls` and its current row by `aria-activedescendant`, and a status region gives the
  count of commands.
- A press on the command control or a row prevents the mousedown's default, so the field keeps
  focus; the list closes when the field loses it.
- A row's id comes from its command's place among the commands offered, not the rows shown, so when
  narrowing the list changes its first row, `aria-activedescendant` changes too, and a screen reader
  says the new row.

## Document list

- Each document maps to its entry's item once, in a `WeakMap`, while the app holds it, so an entry
  is handed the same item across renders and updates only when its document changes.
- The paging properties are the pagination's own declarations, so each attribute converts as the
  pagination's does.
- The selected item holds `aria-current`: the entry's button is inside its own shadow root, out of
  the list's reach.
- The one status element moves between the pagination's slots, so the live region is never
  replaced.
- The composed parts' events, an entry's `open` and the pagination's `page-change` and
  `page-size-change`, are dispatched bubbling and composed by the foundation's `emit`, so each
  reaches the list's listener as it was sent; the list re-dispatches none, which would send each
  twice.

## Drawer

- The mode is null until the element connects, and again once it is removed, so a reconnected
  element reapplies its mode; the first mode on connecting is no switch, so `open` from the markup
  stands.
- A removed modal dialog leaves the top layer but keeps its `open` attribute, which a reconnect
  would show non-modally, so removing the element closes it.
- The element tracks whether it has opened the dialog modally, so a close it caused itself, one
  queued before a later open, or one from a dialog a switch has since replaced is never reported.
- The media query's `change` event lags a resize by a frame, while its `matches` is current, so
  `show()` reads the mode first and runs the update at once: the dialog is rendered and shown before
  `show()` returns.
- The heading takes focus as the dialog opens, by its `tabindex="-1"` and `autofocus`, because
  `autofocus` on the dialog itself does nothing in Chromium.
- The `initial-focus` control is focused just after `showModal()`, not marked `autofocus`: the
  dialog's search for `autofocus` runs in flat-tree order and meets the heading before the slot,
  and `autofocus` in the page's own markup would take focus as the page loads, docked too.

## Entry

- Each `wbr` in the content type is `aria-hidden`: Chrome's accessibility tree reads a `wbr` as a
  space, so the button's name would say "text/ plain".

## Event log

- The time shows to the second, as the stage timeline's does, since a run's events arrive seconds
  apart.
- Extensions sort by name, compared by UTF-16 code unit rather than by locale, so the order is the
  same on every page and whichever producer wrote the map.
- A string datum shows as it is, since text data reads as text; a bigint as its digits; and a value
  JSON can't write, a circular object or a function, as its `String()`.

## Markdown

- Each call lexes on a fresh copy of marked's defaults, so no `marked.use()` or `setOptions()`
  elsewhere on the page reaches this renderer. `breaks` is off unless the caller asks: the chat
  thread asks for a user's text, typed with its line breaks meant, and not for an answer, whose
  Markdown wraps its paragraphs' lines as it pleases.
- `codeLines` is off unless the caller asks, since a code block that follows the preference needs
  a host that mirrors it: the chat thread asks; the artifact viewer, whose document is as wide as
  its longest line and scrolls as a whole, doesn't.
- The lexer leaves named character references in text, link destinations, and titles for its own
  renderer's HTML to resolve, and text inside a raw block as written. They are resolved by the HTML
  parser in a `textarea`'s RCDATA, where no markup is parsed, of a document with no browsing
  context, which loads and runs nothing.
- A link's destination is checked by the URL parser, which reads it as an anchor's `href` would be
  read, trimming spaces and controls, dropping tabs and newlines, and folding case, so
  `JAVASCRIPT:` and `java\tscript:` are the scheme they spell. A link has no target, and
  `noreferrer`, which implies `noopener`, keeps the page's URL from a destination that text named.
- A table cell's alignment is its own style, since the elements sheet aligns cells to start, which
  an `align` attribute, a presentational hint, can't override. The table's templates hold no
  whitespace between the elements, which a table would carry as text.

## Pagination

- The page field goes back to the current page after any entry: it shows `page` until the host sets
  another.

## Search results

- Two code points match case-insensitively when they are the same, or the same in lower or upper
  case, each compared alone: the rune-by-rune simple case folding a search does, near enough to mark
  what such a search matched. Marks are found on the text as given, never on a lowered copy, so
  their offsets are the text's own even where a letter's other case is longer.
- A snippet's ellipses are joined to their text by a word joiner (U+2060), so a narrow line leaves
  no ellipsis alone.
- A `total` that is NaN, from an attribute that doesn't parse, counts as none.

## Stage timeline

- The time slot holds hidden a time as wide as any the format writes in the page's locale, a
  two-digit day and hour, so a stage that completes shows its time in space already there.
- The duration slot holds hidden the longest duration under a day, `23:59:59` in the digital
  style, and the attempt slot `Attempt 99`; a duration of a day or more, or an attempt past 99,
  widens its own slot. Every stage reserves both slots, so a narrow timeline's detail line may
  wrap to a second line before either fills.
- An active stage's elapsed time is clamped at zero, so a start a little ahead of the page's clock
  shows `0:00:00`; a stage whose start comes after its end shows no duration.
- The timer is one `setInterval` of a second that requests an update; `updated` and
  `connectedCallback` start it when an active stage has a valid start and it isn't running, and
  `updated` and `disconnectedCallback` stop it otherwise. Each render reads the clock once, so every
  active stage ticks together.
- The stages sort by position with a stable sort, so equal positions keep the given order, and each
  step is keyed by its name.

## Upload dropzone

- The drag counts the zone's boxes it is over: `dragenter` on a child comes before `dragleave` on
  the box it left, so the mark clears only when the count returns to zero.
- Every drag that carries files has its default cancelled, disabled or not, so a drop never opens
  the file in the page; disabled, the drop effect is `none`, so the pointer shows the zone refuses.
- The picker's input clears once its files go out, so choosing the same file again still sends them.
