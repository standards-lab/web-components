# Changelog

All notable changes to `@standards-lab/web-components` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.18.0] - 2026-12-31

This minor release shows a sound as a picture, in five looks, over a slider with the shape of the
whole recording, and `sl-settings` takes an app's own settings as rows among its own. A page that
shows sounds has new controls, more height, and maybe icons to map, so read "Changed" before taking
it.

### Added

- `sl-artifact-viewer` shows a sound as it plays, over a slider whose track has the shape of the
  whole recording. It has five looks: a wave that passes a line in the middle, bars, a line, a ring,
  and a spectrogram. WAV, MP3, FLAC, Ogg (Vorbis and Opus), and MP4 (AAC) have a shape. Any other
  sound shows a flat line and a plain track, and plays as before.
  [A sound](https://github.com/standards-lab/web-components/blob/main/docs/components.md#a-sound)
  says more.
- `sl-artifact-viewer` takes `look`, fires `look-change`, and has `nextLook()`. A person chooses the
  look from the strip or with V while the focus is in the viewer. The page stores what `look-change`
  tells it and sets `look`, or each viewer opens on the wave. `nextLook()` is for a key of the page's
  own. The module exports the types `SoundLook` and `LookChangeDetail`.
- `sl-settings` takes `rows`, an app's own settings, each `{ name, label, options, value }`, exported
  as `SettingRow` and `SettingOption`. They stand after Code lines in the order given, and look and
  step as the element's own rows do, by the same keys and arrows, in one list. Without `rows` the
  element shows its own rows alone.
- A choice in an app's row shows at once and fires `row-choose`, its detail exported as
  `RowChooseDetail`, `{ name, value }`. The app applies and stores it: the element does neither, and
  fires no `change` for it. Setting `rows` again shows the values given, in every row, as when
  another tab changed one, so give each row its current value.
- A value that isn't among its row's options shows as it is. A row with no options, or with an
  earlier row's name, says so in place of its value.
  [An app's own settings](https://github.com/standards-lab/web-components/blob/main/docs/components.md#an-apps-own-settings)
  shows a page that uses them.
- A page that drew its own row beside `sl-settings` can drop it, and the `autofocus` on it.

### Changed

- **Audio in `sl-artifact-viewer` has the viewer's own controls**, Play, the slider, the time, Mute,
  and the look, in place of the browser's, and is taller: `min(24rem, 50svh)` and its strip, unless
  the page holds the viewer to a height. A test that finds the `audio` element's `controls` must
  change.
- **A sound the browser can't play** shows the note "This sound can't be played." One that breaks off
  at damage keeps its player, pauses there, and says so. Play goes on after the damage where the
  viewer knows its end, and the slider goes to either side.
- **A page with an import map that shows sounds must map nine icons**: `broadcast-16`,
  `graph-bar-horizontal-16`, `graph-stacked-area-16`, `mute-16`, `pause-16`, `play-16`, `pulse-16`,
  `sun-16`, and `unmute-16`, each under `@standards-lab/web-icons/octicon/`. web-icons 0.1.0, the
  peer already required, has them. A map that lists lit's modules one by one also adds
  `lit/directives/unsafe-html.js`. Without them a sound keeps the browser's own controls. A page that
  shows no sound needs none, and neither does a bundled one.
- **The player is loaded by a dynamic `import()`** when the first sound comes. A bundler that splits
  code makes a file of its own for it, which the page's server must serve too.

### Fixed

- When another tab changes the `sl-settings` row that has the focus, the focus goes to the option
  now checked; it stayed on the one before.
- On a row whose value isn't registered on the page, H takes the last option; it took the one before
  the last.

## [0.17.0] - 2026-12-30

This minor release gives every list one row, which a page can use for its own lists too. A call that
waits on a decision can carry a warning, the chat thread can open at any of its items, the composer
takes the focus, and a stage can be partly done. Lists look different, so read "Changed" before
taking it.

### Added

- `row.css` gives a page's own lists the row that `sl-entry`, `sl-document-list`, and
  `sl-search-results` show, by documented classes, with places for controls at a row's end and for a
  line beneath.
  [The row](https://github.com/standards-lab/web-components/blob/main/docs/components.md#the-row)
  shows the markup.
- `--row-inset`, set on a list or an ancestor, is the inline space between a row's edge and what it
  holds, so rows line up with the page around them. In `sl-document-list` it moves the summary, the
  status line, and the controls too, and in `sl-search-results` the status line.
- A file in `sl-entry` and a document in `sl-document-list` take `type_label`, words shown in place
  of the content type, and `details`, a list of short texts shown before the date. A directory takes
  `details` too.
- A match in `sl-search-results` takes `content_type`, which chooses its icon. Without it, the icon
  is a plain file's.
- `content-icon.js` exports `contentIcon(contentType)`, the icon a file's row shows.
- `sl-pagination` takes `--pagination-inset`, the inline inset of its summary, `before` slot, and
  controls, and `--pagination-reach`, the room around its children for their focus rings.
- A call in `sl-call-decisions` may carry `warning`, a short text in the host's own words. The
  call's frame is then in the danger color, and a filled tag beside the tool's name shows the text
  whole, breaking after a slash, between words, and after a hyphen. The warning is part of the
  call's accessible name. A blank one, or none, shows the call as before.
- `sl-chat-thread` has `showItem(index)`, which opens a held thread at the item at that place in
  `items` instead of at its end. Called directly after `items` is set, it brings the item's start to
  the top of the thread's frame, or as near it as the end allows. It answers whether it did: false
  for an item that isn't there or isn't shown, or a thread not held to a height.
- `sl-composer`'s `focus()` puts the cursor in its field, also before the first render, and takes
  the browser's focus options. Before, it did nothing.
- `sl-stage-timeline` has the state `incomplete`, for a stage that ended with only part of its work
  done: orange, a dash as its marker, and "Incomplete" as its label. It shows its `completedAt`,
  duration, attempt, note, and `reason`, and isn't the current step.

### Changed

- **`sl-entry`, `sl-document-list`, and `sl-search-results` look different.** An entry or a match
  has an icon and no frame: a thin line ends it, from edge to edge, with no gap to the next. Its
  name is in regular weight and in the body font, and its status stands directly after the name with
  a dot before it. A selected entry has a tint and a bar at its start in place of the accent frame,
  and its focus ring is inside it. Check a layout that relied on the frames or on the space between
  them, and remove any gap a page sets between its own entries.
- **A match in the content no longer says "in content"**, on the screen or in its button's name. A
  match in the name says "in name" directly after it. A test that finds a match by "in content" must
  change.
- **An entry shows no time of day**, only its date, on the screen and in its button's name. The
  whole time is in the `time` element's `datetime`. A test that finds an entry by its time must
  change.
- **A page with an import map must map** `file-16`, `file-directory-16`, `image-16`, `table-16`,
  `unmute-16`, and `video-16`, each under `@standards-lab/web-icons/octicon/`, or `entry.js`,
  `document-list.js`, and `search-results.js` don't load. The last needs all but
  `file-directory-16`. web-icons 0.1.0, the peer already required, has them. A map that lists lit's
  modules one by one also adds `lit/directives/unsafe-html.js`.
- A page that puts entries in its own `sl-pagination` sets `--pagination-inset: var(--space-xs)` and
  `--pagination-reach: 0px` on it, so the entries' lines reach its edges and its summary and controls
  line up with their content.
- **A page that already calls `focus()` on `sl-composer`** now moves the focus to its field. Before,
  the call did nothing.
- `StageState` has a fifth member, `"incomplete"`. TypeScript that covers the type exhaustively, a
  `Record<StageState, …>` or a `switch` with a `never` default, must add it. A page that sets none of
  its stages to it needs nothing else.
- The package takes marked 18.4.5, which reads some Markdown more closely to GitHub's rules, so a
  few sources render differently. A bare URL's link leaves out an unmatched `]` at its end; a bare
  URL with an underscore in either of its host's last two segments stays text; a table takes tabs in
  its delimiter row and ends at a line that holds only an HTML tag; a task item takes a tab between
  its brackets; and a fenced code block in a list item keeps its leading tabs.

## [0.16.0] - 2026-12-15

This minor release lets the artifact viewer show a page that the host made from a file, such as a
slide deck written in Markdown, beside the file's own text. A consumer that doesn't set `page` sees
the viewer as before.

### Added

- `sl-artifact-viewer` takes `page`, a property exported as `ArtifactPage`: `{ html }`, a page made
  from the file; `{ message }`, why there is none; or `"loading"`, while the host is still making it.
  Any other value, one with empty text included, is read as `null`, the default, for none.
- With `preview` set, text of any type then opens on Preview, which shows the page, sealed as an HTML
  artifact is and with the same Run scripts and `libraries`, or the message, as text. Source shows the
  file's exact text, its Markdown not rendered and its JSON not formatted.
- A host that sets `"loading"` with the content sees nothing move when the page or the message comes.
  The viewer keeps a person's choice of Source as the page comes, changes, or goes.
- As for HTML, a page that sets `preview` must send the `frame-src` that "Rendering HTML and SVG" in
  `docs/components.md` gives.
- The viewer's specimen shows a page of a hundred sections, one still coming, a message, and a long
  message.

## [0.15.0] - 2026-12-15

This minor release lets a person choose one of the app's commands in the composer, and lets a
message in the chat thread show labels, such as the command it was sent with. A consumer that sets
neither sees both elements as before, but may have to add an icon to its import map or a field to
its TypeScript, as "Changed" says.

### Added

- `sl-composer` takes `commands`, a list of `{id, name, source?, description?}`, exported as
  `Command`, and offers them in a list over what is above the field. A `/` typed as the field's
  first character opens the list, as does a glyph button before the field, named "Choose a command".
  An entry is left out when its `id` or `name` isn't non-empty text, its `source` or `description`
  is given and isn't text, or an earlier one has its `id`.
- Text typed or pasted after the `/` narrows the list to the commands whose name or description
  holds it. The up and down arrows move in the list, Enter, Tab, or a click picks, and Escape closes
  it. While it is open, those keys reach no listener on the composer, so an app's own Enter and
  Escape there don't act on them.
- A pick clears the `/` and the text typed or pasted after it, and leaves a draft that the `/` was
  typed in front of. Text cut from that draft and pasted after the `/` is cleared too. An undo or a
  redo closes the list, and a pick then clears nothing until a new `/` is typed first.
- The command picked shows as a chip with a remove control. `chosen` holds it, as a list of at most
  one, which the app reads or sets. Sending clears it. A chosen command can be sent with no text, so
  an app that gives `commands` must accept a `send` whose `text` is empty.
- `sl-composer` sends `commands-open` each time the list opens, so an app can read its commands
  again. Its detail, exported as `CommandsOpenDetail`, is empty.
- A `message` item in `sl-chat-thread` takes `labels`, a list of texts shown beside its role, such as
  "User · /artifact-page". A label is plain text, never markup, and a long one wraps rather than
  being cut. An entry that isn't non-empty text is skipped.
- The composer's specimen shows a hundred commands, a chosen one, and one with a 64-character name.
  The chat thread's shows labels on a message and a reply, two on one message, and one of 129
  characters.

### Changed

- **A page whose import map lists each icon must add
  `@standards-lab/web-icons/octicon/command-palette-16`**, or `composer.js` doesn't load, whether or
  not the page sets `commands`. web-icons 0.1.0, the peer already required, has the icon.
- `send`'s detail, `SendDetail`, gains `chosen`, the chosen command as a list of at most one, which
  is empty when none is chosen. TypeScript code that builds a `SendDetail`, such as a test or a
  wrapper that sends its own, must add `chosen: []`. Code that only reads `text` and `files` needs
  no change.

## [0.14.0] - 2026-12-15

This minor release lets the chat thread show where a conversation's earlier messages were summarized
for the model, and what the summary kept. A consumer that gives no `compaction` item sees the thread
as before.

### Added

- `sl-chat-thread` takes a `compaction` item, `{type, id?, summary?, tokens_before?, tokens_after?}`,
  exported as `CompactionItem`, at the place in the items before which the model reads a summary in
  place of the messages. It shows, with `verbose` set or not, as a quiet line across the thread,
  "Earlier messages summarized".
- With both `tokens_before` and `tokens_after`, the estimated tokens the model read before and after,
  the line shows them too, such as "Earlier messages summarized · 96k → 18k tokens". The host gives
  whole numbers and the thread formats them. A narrow line breaks between the values, never inside
  one, and assistive technology reads the arrow as "to".
- The line opens to show the `summary`, Markdown rendered as a reply's is, and is closed at first.
  An item with no summary, or a blank one, shows the line with nothing to open. A malformed item is
  skipped.
- The specimen shows the line with and without estimates and a summary, a summary opened, one of 300
  lines, one with a 200-character word, and three compactions in one thread.

### Changed

- The package takes marked 18.4.2.

## [0.13.0] - 2026-12-14

This minor release lets the artifact viewer render HTML and SVG, off unless a page turns it on, and
wraps long lines in its text, source, and JSON, which every consumer sees.

### Added

- `sl-artifact-viewer` takes `preview`, a boolean attribute and property, off by default. With it,
  text/html shows as a page and image/svg+xml as an image, under a switch between Preview and Source
  that opens on Preview. Without it, both show their source as before, as application/xhtml+xml
  always does. `viewOf()` is unchanged: both are still text, given as a string.
- **A page that sets `preview` must send a Content-Security-Policy** with `frame-src 'none'`, or
  `frame-src blob:` if it also shows PDFs. Only that stops a page whose scripts run from loading
  another address in its frame, with what it holds in the URL. `img-src 'self' data: blob:` beside
  it is a second layer.
- An HTML page shows in a sandboxed frame under a policy of its own. It can't reach the host's page
  or storage, open a window, or submit a form, and opening it loads nothing from outside the file.
  Inline styles and `data:` and `blob:` images, fonts, and media show. A link to a place in the page
  works. A plain click on any other loads nothing but may open a connection to its host, and a
  person can open one in a new tab. The page is drawn on white in a dark host too.
- Run scripts shows for a page that holds scripts, which are off until it is pressed. It loads the
  page anew with them on, `eval` and forms' `submit` handlers included, and becomes Stop scripts. New
  content, Source, and a reconnection start with scripts off.
- A running page has no storage, so `localStorage` throws. One written to leak can still send out
  what it holds, what a person typed into it included, by WebRTC, a connection opened early, or a
  prerender in Chrome. In Firefox, one that loops for ever freezes the host's page too.
- `libraries` lists https addresses, such as `https://cdnjs.cloudflare.com/ajax/libs/`, that a page
  may load scripts, styles, and fonts from once Run scripts is pressed; none by default. Images and
  requests to a listed site stay refused, and a malformed entry is skipped. A page that takes only
  styles from one offers Load styles, its scripts still off.
- The frame is held to the host's policy too. A host that limits scripts, styles, fonts, images, or
  media adds what
  [Rendering HTML and SVG](https://github.com/standards-lab/web-components/blob/v0.13.0/docs/components.md#rendering-html-and-svg)
  lists.
- An SVG shows at its natural size, never wider than the viewer. An SVG or a page that can't be
  shown says so, with its source still under Source.
- The specimen shows a page, one with scripts, one with a library, one wider than the viewer, an
  SVG, a broken one, the switch while loading and with no header, and long lines of text.

### Changed

- **Every `sl-artifact-viewer` wraps long lines** in text, source, and JSON, where it scrolled
  sideways before. While the root's `data-code-lines` is `scroll`, the Code lines setting of
  `sl-settings`, it keeps each line whole and scrolls sideways as before. Markdown is unchanged.
- The repository's tooling takes eslint-plugin-import-x 4.20.2 and typescript-eslint 8.76.0.

## [0.12.0] - 2026-12-14

This minor release lets the chat thread show images and clips by URL, and the artifacts a call
saved. A consumer that gives images and clips as data and sets no `artifacts` sees the elements as
before, except that a thread at its end now stays there as an image loads above the last item.

### Added

- `sl-chat-thread` shows an image and a clip from a URL of the page's own origin, beside the base64
  data it takes. An `input_image` part's `image_url` may be one, and a `go-ai:input_audio` part
  takes one in `audio_url`, a field the thread adds, which plays in place of `data`; its `format` is
  still required. The URL may be relative or absolute. Resolved against the document's base, it must
  be an http or https URL of the page's own origin with no credentials, and the thread skips any
  other, such as another origin's or a `blob:` or `javascript:` URL, as it skips an unknown part.
- An image or a clip whose URL fails to load, such as a file the server no longer has, shows "Image
  can't be shown" or "Clip can't be played" in its place, as text, with its caption kept. The thread
  asks for it again when the URL changes or the item shows anew. A failure moves nothing on the
  page.
- An image by URL reserves one line until its size arrives. A thread at its end stays there as
  images load, in the last item or above it, and a reader who scrolled up keeps their place by the
  browser's scroll anchoring; a browser without it moves them when an image loads above them. An
  image given as data that comes to be given by URL, in the same part of an item with the same id,
  stays until the new one loads. A clip given by URL in place of its data loads anew, so one that is
  playing stops.
- `sl-chat-thread` shows the artifacts a call saved. A `function_call_output` item takes
  `artifacts`, a list of `{name, version, href}`, exported as `OutputArtifact`, where `version`
  counts from 1 and `href` is a URL of the page's own origin, by the rule an image's follows. Each
  shows as a link, such as "report.md v2", and an output's links share a line under its own, whether
  the output is folded or open. With `verbose` unset, the output is hidden and its artifacts show
  alone in its place. A plain press sends `artifact`, whose detail, `ArtifactDetail`, is the item's
  id and the artifact's name and version. A host that shows the artifact itself cancels the event;
  otherwise the browser follows the link. A press with a modifier key or the middle button is the
  browser's own and sends nothing. A malformed artifact is skipped.
- The specimen shows an image and a clip by URL, the same two failed, and saved artifacts folded,
  opened, alone with `verbose` unset, with 200-character names, and skipped.

### Changed

- A page whose Content-Security-Policy limits images or media allows `'self'` in `img-src` and
  `media-src` for URLs, and needs `data:` only while it gives the thread data.
- `sl-chat-thread` at its end stays there as an image given as data loads, in any item. Before, only
  an image in the last item was followed, and one above it left the thread short of its end.
- `InputAudioPart`'s `data` is optional in the type, since a clip by URL has none. TypeScript code
  that reads `data` from a part checks for it first.
- The repository's tooling takes eslint 10.17.0, eslint-plugin-import-x 4.20.1, prettier 3.10.3, and
  jdx/mise-action v5.6.1.

## [0.11.0] - 2026-12-11

This minor release adds audio clips to the chat thread and a size limit per media type to the
composer. A consumer that sends no audio part and sets neither `clipCaptions` nor `maxFileSizes`
sees the elements as before.

### Added

- `sl-chat-thread` shows an audio clip for each `go-ai:input_audio` part, `{type, data, format}`, in
  a message's content or among a function output's parts. Open Responses has no audio input part;
  this one is an extension from go-ai, the Go model client, and its type is exported as
  `InputAudioPart`. The thread shows a clip only when its `format` is `wav` or `mp3` and its `data`
  is non-empty, padded base64, and skips any other as it skips an unknown part. Each clip shows as
  the browser's native audio player, named "Clip", or in a function output "Clip from" its call's
  name. The player is never wider than the thread, or than its bubble in a user's message, and takes
  the same room before the clip loads as after. A clip plays only when the reader plays it, and
  keeps playing as items are added, text streams in, or a caption is set. The specimen shows clips
  in a user's message and a reply, a captioned clip in a function output, an image and a clip
  together under captions that wrap, and three skipped clips.
- `sl-chat-thread` gains `clipCaptions`, a `Map` from an item's id to a caption, which shows the
  caption under each of that item's clips. `captions` still captions only the item's images. Each
  clip reserves one line for its caption, so a one-line caption set later moves nothing.
- A clip plays from a `data:` URL, so a page whose Content-Security-Policy limits media must allow
  `media-src data:`.
- `sl-composer` gains `maxFileSizes`, a property with no attribute that limits size per media type.
  It is an object that maps a media type or a `type/*`, matched as `accept` matches, to a limit in
  bytes. An exact type wins over a `type/*`, and `maxFileSize` is the limit for a type that no entry
  matches. A type whose entry isn't a positive number has no limit, not even `maxFileSize`. The
  reason shown for a file refused for its size names the limit that refused it. The specimen shows
  an image refused by `maxFileSize`, a clip refused by the `audio/*` entry, and an attached clip
  larger than `maxFileSize`.

### Changed

- `sl-chat-thread` checks an image's data URL when it first shows the image and when the URL
  changes, not on every render, so large images no longer slow a reply streaming beside them.
- The repository's tooling returns to chrome-headless-shell 159.0.8154.59, Chrome for Testing's
  Stable release, from 160.0.8195.19, a release ahead of Stable.
- `pnpm-lock.yaml` takes cross-spawn 7.1.2 and minimatch 11.0.12, which clear the advisories
  published against 7.0.6 and 11.0.9. Only ESLint's tooling depends on either package, so neither
  reaches a consumer.

## [0.10.0] - 2026-12-11

This minor release adds image parts to the chat thread and attachments to the composer; a consumer
that sends no image part and sets neither `captions` nor `accept` sees the elements as before, and
one that reads only `send`'s `text` reads it as before.

### Added

- `sl-chat-thread` renders `input_image` parts, `{type, image_url, detail?}`, exported as
  `InputImagePart`, in a message's content and among a function output's parts. In a function
  output, each run of text parts between images joins into one block. The thread shows an image
  only when its `image_url` is a base64 data URL of a PNG, JPEG, GIF, or WebP image, and skips any
  other, such as an http URL, an SVG, or a text data URL, as it skips an unknown part. An image is
  at most the thread's width, or its bubble's in a user's message, and 24rem tall, and keeps its
  aspect, never cropped or stretched. It is named "Image", or in a function output "Image from" its
  call's name. `captions`, a `Map` from an item's id to a caption, shows the caption under each of
  that item's images. Each image reserves one line for its caption, so a one-line caption set later moves
  nothing.
  The specimen shows a 4000×300 and a 300×4000 image in a user's message and a reply, a captioned
  image in a function output and in a user's message, and three skipped images.
- `sl-composer` takes attachments while `accept`, a comma-separated list of media types, where
  `type/*` matches every subtype, names one.
  An attach control before the field, a paperclip glyph button named "Attach files", opens the
  native file picker limited to those types, and files pasted into the field attach too. Each file
  is a chip in a strip above the field, with its name cut by an ellipsis and a remove control named
  for the file; the chips wrap. A file of another type, larger than `max-file-size` (`maxFileSize`)
  bytes, or past `max-files` (`maxFiles`) files isn't attached. Its name and the reason show under
  the strip in a status region, which a screen reader announces, a repeated refusal included.
  `send`'s detail, `SendDetail`, gains `files`, the attached files in order, and sending clears the
  strip; files alone don't make the composer sendable without text. The app reads or sets the
  attached files through `files`. The composer binds no key. The specimen shows the attach control,
  three attachments, ten attachments with 200-character names, refused files, and a disabled
  composer with an attachment.

### Changed

- The repository's tooling takes pnpm 12.29.0, `@types/node` 26.6.12, and eslint-plugin-import-x
  4.20.0.

## [0.9.0] - 2026-12-09

This minor release adds one optional property and one event; a consumer that doesn't set the
property sees the elements as before.

### Added

- `sl-chat-thread` gains `actions`, a `Map` from a message's id to the actions the message offers,
  each `{name, label, accessibleName, icon?, disabled?}`. Each action is a button at the end of the
  message's header row, after its role and status, and is always visible. An action with an
  `icon`, the svg a web-icons module exports, which the app imports and passes, is a glyph button
  that shows the icon alone, with no hover hint; an action without one is a quiet text button that
  shows its label. Each button's accessible name is the action's `accessibleName`, which begins
  with its label, such as "Edit this message". A press sends `action`, bubbling and composed, whose
  detail, `ActionDetail`, carries the item's id and the action's name; a disabled action is drawn
  disabled and sends nothing. The actions stay on the header row's line while it has room, and
  wrap together onto their own line when it hasn't. A message with no entry shows no actions, and
  the thread binds no key. The specimen shows the actions as words and as glyphs, beside a long
  unbroken line, and on 200 items.

## [0.8.0] - 2026-12-09

This minor release adds one optional property; a consumer that sets none sees the elements as
before.

### Added

- `sl-composer` gains `description`, the field's accessible description, in a visually hidden
  element its `aria-describedby` names. It says in words what a placeholder shows only while the
  field is empty, or in glyphs a screen reader reads poorly, such as "↵ to send · ⇧↵ for a
  newline". Empty or absent, the field has no description and no `aria-describedby`. Nothing
  visible changes. The specimen shows a composer with that placeholder and the description "Enter
  to send, Shift+Enter for a newline".

### Changed

- Tooling: the marathon plugin pin is 0.27.0, and the browser tier runs on chrome-headless-shell
  160.0.8195.19.

## [0.7.0] - 2026-12-09

This minor release raises the foundation peer to `^0.6.0` for its code-lines preference and its
`.code-lines` utility. Every new field and attribute is optional, so a consumer that sets none sees
the elements as before, except for the changes listed under Changed.

### Added

- `sl-call-decisions`' `PendingCall` gains optional `conditions`, short labels such as "Network
  on", shown in order as chips after the tool and apart from the owner label, which says whose call
  it is. A chip never wraps inside itself; the chips wrap as a row, and a chip wider than the call
  is cut with an ellipsis, its whole text in its title. A call with no conditions shows no chip and
  reserves no room. The specimen shows a call with "Network on", and a call with an owner and
  three conditions.
- `sl-composer` gains `min-rows` (`minRows`), the fewest lines the field shows, 1 by default. A
  host that sets 2 keeps a two-line placeholder from shrinking to one line as typing begins. The
  field still grows to eight lines.
- `sl-settings` gains a "Code lines" row whose values, wrap or scroll, are the foundation's
  `CODE_LINES`; like the theme's rows, it applies to the root and is stored at once.
- Code blocks follow the reader's code-lines preference: in `sl-chat-thread`, a call's arguments,
  an output, and a fenced or indented Markdown block; in `sl-call-decisions`, a call's arguments.
  Each element mirrors the root's `data-code-lines` onto its host and follows its changes through
  `CodeLines`, the new controller in `./code-lines.js`. `markdown()` gains a `codeLines` option,
  which gives each code block's `pre` the `.code-lines` class.

### Changed

- `sl-chat-thread`'s code blocks wrap long lines by default, breaking an unbroken line anywhere,
  instead of scrolling sideways. Under the reader's `scroll` preference, each line stays whole and
  the block scrolls in its own box, as before. A Markdown table keeps its own sideways scroll.
- `sl-call-decisions` shows a call's owner label on its own line inside the frame, after the
  conditions, instead of beside the tool in the legend.
- `sl-call-decisions` breaks a tool name, in the legend and in an always label, only after an
  underscore, a dot, or a hyphen, rather than anywhere, so a long name wraps whole parts. A part
  wider than the line alone still breaks inside, so nothing scrolls sideways. The name's text, and
  so what a person copies and what assistive technology reads, is unchanged.
- In a `sl-call-decisions` call narrower than 30rem, each of the three choices takes its own line,
  whatever the length of the always label.
- The foundation's minimum is v0.6.0: the peer range is `^0.6.0`.

### Fixed

- `sl-settings` merges each step into the stored choice, so a step changes its own key alone. A
  theme profile that the page didn't register keeps its stored value instead of being reset to
  the default.

## [0.6.0] - 2026-12-09

This minor release breaks no consumer: the foundation peer stays `^0.5.0`, the new element is a
module of its own, and the field it adds is optional, so an output that leaves it out shows as it
did.

### Added

- `sl-call-decisions`, in `./call-decisions.js`, the calls an agent waits on a person's decision
  for. Each call is a group named by its tool, with an optional owner label, such as a sub-agent's
  name, and an optional summary above its arguments, such as the description a model wrote for the
  person approving. Its arguments show as formatted JSON, or as they are when they aren't JSON. Each
  call takes one choice: Allow once, Always allow, or Deny with an optional note. Always allow is
  offered only when the host gives the call an always label, which becomes the option's text. The
  element holds no choice: the host sets `choices`, and each change dispatches `choose`, bubbling
  and composed, with the call's id and its choice as it now stands. A polite count says how many
  calls are chosen, and Send decisions, enabled once every call is chosen, dispatches `decide`. A
  call without an id or a tool shows nothing, nor does a call whose id repeats an earlier call's,
  nor does a blank owner, summary, or always label. At 390px, long summaries and arguments wrap
  inside the element, and a long command breaks anywhere. The element binds no key. Its specimen is
  `examples/call-decisions.html`.
- `sl-chat-thread`'s `function_call_output` item gains an optional `outcome`, a label its host sets
  for what came of the call, such as "Ran", "Denied", or "Refused". Folded or opened, the output's
  line shows it last, past a middle dot after the call's name, id, and status, as a sub-agent
  result's line shows its status. The outcome never breaks inside itself: one longer than the line
  is cut with an ellipsis, with its whole text in its title. An outcome that isn't non-empty text
  shows nothing, so an output without one shows as it did and no consumer breaks. The chat thread
  specimen shows ran, denied, and refused outputs, one with a long label, and one with none.

### Changed

- The package takes marked 18.4.1, and the repository's tooling takes node 26.15.0, pnpm 12.28.0,
  shellcheck 0.12.0, chrome-headless-shell 159.0.8154.59, and jdx/mise-action v5.6.0.

## [0.5.0] - 2026-12-02

This minor release breaks no consumer: the foundation peer stays `^0.5.0`, and every field it adds
is optional, so a stage or an event that leaves them out shows as it did.

### Added

- `sl-stage-timeline`'s stage gains `startedAt`, `attempt`, and `note`. Given a `startedAt`, a
  complete or failed stage shows its duration to its `completedAt` or `failedAt`, and an active
  stage the time elapsed, ticking each second, by the foundation's `formatDuration` in its digital
  style; a start that doesn't parse, or a complete or failed stage's start after its end, shows
  none. An `attempt` above 1 shows as "Attempt n". A `note` shows on its own row under the detail
  line, above a failed stage's reason, and wraps to the timeline's width without widening it; a
  blank note shows nothing. The duration and the attempt each hold a slot in every stage, so a
  stage that ticks or reaches a later attempt moves nothing, and the timeline runs one timer, only
  while it is connected and an active stage has a valid start.
- `sl-event-log`'s event gains `extensions`, a map of CloudEvents extension attribute names to
  their string values. Each shows under the source, subject, and id, in name order, on a line of
  its own labelled by its name, the name and the value each cut with an ellipsis when longer than
  the line, as the subject and the id are, without widening the log. An extension whose value
  isn't a non-empty string shows nothing, nor does an empty map. The event log specimen shows an
  event with many long extensions.

### Changed

- The repository's tooling takes claude-plugins 0.26.0 and chrome-headless-shell 158.0.8127.91,
  the foundation's development pin is its v0.5.1 tag, and the workflows take jdx/mise-action
  v5.5.0.

## [0.4.0] - 2026-12-01

This minor release breaks a consumer on web-foundation 0.4: the foundation peer is `^0.5.0`. It
also changes how the frameless lists lay out: `sl-pagination`, `sl-document-list`, and
`sl-search-results` scroll their list inside a host whose height is held, where the page scrolled
past them, and `sl-pagination` insets its list and the rows around it by `--focus-reach`, so a page
that measured or padded around them checks its layout.

### Added

- `sl-drawer` gains the `initial-focus` attribute, the `initialFocus` property, which names the id
  of a child control for the modal drawer to focus as it opens, in place of its heading. With no
  child of that id, the drawer opens on its heading; docked, it focuses nothing. The drawer
  specimen's Documents drawer names its filter.
- A browser test opens every example page's dialogs and drawers and checks that each opens on its
  first control that edits or chooses, or else on its heading, and never on Close.
- The check gains a comments step, `scripts/check/comments.sh`, which fails on any comment line
  longer than 100 columns in the tracked TS, JS, CSS, shell, and TOML files, naming the file and
  line; it skips `#MISE` lines. The comment lines it found are rewrapped.
- `sl-pagination` gains a `before` slot, whose children sit on lines of their own between the
  summary and the entries, outside the page that scrolls.

### Changed

- **Breaking:** the foundation peer is `@standards-lab/web-foundation` at `^0.5.0`, up from
  `^0.4.0`, and the development pin is its v0.5.0 tag; a consumer on 0.4 takes 0.5 beside the
  components.
- The example pages' Help and Settings dialogs hold `sl-shortcuts` and `sl-settings` in the
  foundation's `.dialog-body`, which scrolls under the dialog's header, as the README's markup does.
- The repository's tooling takes pnpm 12.25.1 and globals 17.15.0.
- `sl-pagination`, `sl-document-list`, and `sl-search-results` fill a host whose height is held,
  by a size on the host or a sized flex or grid parent, and scroll their list inside it while the
  summary, the status line, and the pagination's controls stay in view. When the host's height
  isn't held, each is as tall as its content. Each is a flex column whose list, and the rows above
  and below it, are inset by the focus outline's reach, so a focused item's outline stays whole
  inside the scroller.
- `sl-document-list`'s status line, when it doesn't join the summary, sits in the pagination's
  `before` slot, so it stays in view as the entries scroll.
- The specimen pages' narrow section is 390px wide, the narrow case at text 100%, in place of
  20rem.

## [0.3.0] - 2026-11-30

### Added

- `sl-drawer`'s `frameless` attribute, which draws the docked aside with no border, radius, or
  padding and hides its heading visually, though the heading still names the aside; the modal
  drawer keeps its frame and visible heading.
- `sl-chat-thread`'s `after` slot: children slotted as `after`, such as a form the conversation
  waits on, sit in the thread's frame after its items and scroll with them, and the thread follows
  their growth as it follows the last item's, only while the reader is at the frame's end.
- `sl-chat-thread`'s `subagent_result` item, `{type, id?, name, status, href?, label?, content?,
  error?}`: a sub-agent's result, shown with verbose on or off as a collapsed line, "Sub-agent", its
  name, and its status, holding its link, then its error or its content rendered as Markdown; one
  whose name or status isn't non-empty text, or whose other fields aren't text where given, is
  skipped.
- `markdown()`'s `breaks` option, which keeps a paragraph's single line break, and `linkable(url)`,
  whether a URL may be a link's href, from `./markdown.js`.

### Changed

- `sl-chat-thread` renders a user's `input_text` as Markdown with its line breaks kept, HTML shown
  as its text, where it showed plain text; the assistant's Markdown still joins a paragraph's
  lines.
- The repository's tooling takes marathon 0.25.0, pnpm 12.23.0, typescript-eslint 8.74.0,
  chrome-headless-shell 158.0.8127.88, `@types/node` 26.6.11, ESLint 10.16.0,
  eslint-plugin-boundaries 7.4.5, and jdx/mise-action v5.4.0.
- `marked` is at 18.4.0, and the repository takes Node 26.14.0.
- The browser tier takes web-tooling 0.2.0, whose `launch()` runs the browser in a network
  namespace of its own, so a link or address change on the machine no longer aborts the tests'
  page loads with `ERR_NETWORK_CHANGED`. The machine now needs `unshare`, `ip`, and unprivileged
  user namespaces, and the CI and release workflows allow them on the Ubuntu runner before the
  check.
- The browser tier takes web-tooling 0.2.1, which adds macOS support to `launch()`, unisolated
  there; this repository's development stays Linux-only, its chrome-headless-shell pin linux-x64.
- The repository's tasks take the agent-separation layout: `check` is a file task in `mise-tasks/`
  that runs the step scripts in `scripts/check/` in order, stopping at the first failure; the
  `lint`, `types`, `test`, and `preflight` tasks are gone, and under `MISE_ENV=agent`, which the
  Claude settings set, `mise.agent.toml` adds a `check:<step>` task for each step. `.gitignore`
  lists `.agent/state/` in place of `.claude/briefs/`, and the tools check `.agent/`.
- The demo pages are the example pages: `demo/` is `examples/`, `mise run demo` is
  `mise run examples`, and their stylesheet is `examples/examples.css`, in the `examples` layer.

### Fixed

- `sl-chat-thread` goes on following when a delta arrives after content grew below the reader's
  place and before the thread followed that growth, where it read the reader as scrolled up.
- In `sl-chat-thread`, a Markdown table's cells keep their words whole, no longer breaking them
  mid-word, and a table wider than the thread scrolls sideways in its own box.

## [0.2.0] - 2026-11-22

### Removed

- **Breaking:** `./json.js`, with no re-export: import `formatJson` and `tryFormatJson` from the
  foundation's `format.js`.

### Changed

- **Breaking:** the foundation peer is `@standards-lab/web-foundation` at `^0.4.0`, up from
  `^0.3.0`, and `@standards-lab/web-icons` at `^0.1.0` is a second peer, whose glyphs the
  components import by package name; a consumer declares both beside the components.
- **Breaking:** the components read the foundation's `--color-accent` and `--color-primary`, which
  replace `--accent-color` and `--interaction-color`; a page that set the old names sets the new.
- **Breaking:** each shadow root adopts the foundation's utilities, glyph-button, dialog, and motion
  sheets where it uses them, and `sl-settings` its meta and structure sheets, in place of the
  components' own rules for the same, so the foundation's classes style the components' internals.
  The chat thread's streaming dot and the stage timeline's running ring are spans carrying the
  foundation's motion classes, no longer pseudo-elements.
- **Breaking:** `sl-drawer`'s Close is a glyph button showing web-icons' x-16; the `close` slot's
  text, "Close" by default, is its name and its hint on hover and keyboard focus, no longer its
  visible text.
- The repository's tooling takes marathon 0.23.0 and mise-action v5.3.0.

### Added

- `./settings.js`: `sl-settings`, the reader's theme and keyboard settings, applied and stored at
  once.
- `./shortcuts.js`: `sl-shortcuts`, the keyboard shortcuts of the dialog that holds it, as a
  plain-text table.
- `sl-drawer`'s `modal` attribute, which keeps the drawer modal at every width.
- The Settings and Help pattern, S and ? opening dialogs that hold `sl-settings` and
  `sl-shortcuts`, in the README and the demo, with specimen pages for both.

## [0.1.0] - 2026-11-18

### Added

- The components package, seeded by copy from spike-html-apps-components v0.10.3 (10dde51) and
  moved onto `@standards-lab/web-foundation` v0.3.0, its one peer at `^0.3.0`, and its four color
  themes: Zen (the default), GitHub, Catppuccin, and Everforest. It depends on lit 3.3.3 and
  marked 18.2.1, each pinned exactly; its sources are CSS and TypeScript, which tsc builds into
  `dist/`, each module's `.js` with its `.d.ts`, the sheets beside them. Each element's shadow root
  adopts the foundation's reset and elements sheets, then its own layout-only sheet.
- The controls: `sl-status-badge`, a label that dispatches `badge-select`; `sl-entry`, one
  directory or file of a document hierarchy, with its status tones and its selected frame;
  `sl-pagination`, a page of entries between its summary and its controls; and `sl-drawer`, docked
  as a complementary landmark at `dock` and wider and a modal drawer below it.
- The inspection components: `sl-event-log`, a CloudEvents subset as a log; `sl-search-results`,
  a search's matches with the query marked; `sl-artifact-viewer`, one artifact by its content type;
  and `sl-document-list`, a page of documents as entries inside one pagination.
- The conversation components: `sl-chat-thread`, a structural subset of Open Responses items, the
  assistant's rendered as Markdown; and `sl-composer`, a growing text field with its send and stop
  controls.
- The ingest components: `sl-upload-dropzone`, files by drop or picker and the app's uploads with
  their progress; and `sl-stage-timeline`, a run's stages, which the app gives, as ordered steps.
- `markdown.js`: `markdown(source)`, Markdown as a Lit template of plain elements by marked's
  lexer, the one module that imports marked; and `json.js`: `formatJson(text)`, JSON re-indented
  from its own tokens.
- A specimen page per component under `demo/`, each state labelled, and `mise run screenshots`
  capturing them light and dark in every theme the foundation registers.
- The browser tier on `@standards-lab/web-tooling` v0.1.0 in a pinned chrome-headless-shell, every
  component checked under every registered theme, light and dark.
- Releases by tag: each `v<version>` tag marks a pack commit whose tree is the pack, the build
  included, and whose one parent is main's merge commit; its GitHub release carries the tarball.

[0.18.0]: https://github.com/standards-lab/web-components/releases/tag/v0.18.0
[0.17.0]: https://github.com/standards-lab/web-components/releases/tag/v0.17.0
[0.16.0]: https://github.com/standards-lab/web-components/releases/tag/v0.16.0
[0.15.0]: https://github.com/standards-lab/web-components/releases/tag/v0.15.0
[0.14.0]: https://github.com/standards-lab/web-components/releases/tag/v0.14.0
[0.13.0]: https://github.com/standards-lab/web-components/releases/tag/v0.13.0
[0.12.0]: https://github.com/standards-lab/web-components/releases/tag/v0.12.0
[0.11.0]: https://github.com/standards-lab/web-components/releases/tag/v0.11.0
[0.10.0]: https://github.com/standards-lab/web-components/releases/tag/v0.10.0
[0.9.0]: https://github.com/standards-lab/web-components/releases/tag/v0.9.0
[0.8.0]: https://github.com/standards-lab/web-components/releases/tag/v0.8.0
[0.7.0]: https://github.com/standards-lab/web-components/releases/tag/v0.7.0
[0.6.0]: https://github.com/standards-lab/web-components/releases/tag/v0.6.0
[0.5.0]: https://github.com/standards-lab/web-components/releases/tag/v0.5.0
[0.4.0]: https://github.com/standards-lab/web-components/releases/tag/v0.4.0
[0.3.0]: https://github.com/standards-lab/web-components/releases/tag/v0.3.0
[0.2.0]: https://github.com/standards-lab/web-components/releases/tag/v0.2.0
[0.1.0]: https://github.com/standards-lab/web-components/releases/tag/v0.1.0
