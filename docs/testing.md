# Testing

Why the tests measure as they do, where a test's name and its assertions don't say.
[components.md](components.md) documents what each component promises, and the browser tests name
the behavior and layout each one holds to.

## The tiers

- The unit tier runs under Node on the lint and on a pack of the build: `layers.test.ts` lints the
  import cases `layers-tree.ts` writes as one tree, `marked.test.ts` holds marked to one importer,
  and `release.test.ts` checks a `pnpm pack` of the `dist/` that `mise run build` writes, as it
  stands and in scratch copies with one fault each.
- The browser tier runs on `dist/` in the pinned chrome-headless-shell, on the pages under
  `test/fixtures/` and the specimen pages under `examples/`. On Linux, web-tooling's `launch()` runs the
  browser in a network namespace of its own, reaching only the loopback servers, so the machine
  needs `unshare`, `ip`, and unprivileged user namespaces, as web-tooling's
  [README](https://github.com/standards-lab/web-tooling#readme) gives. `test/browser/support/served.ts` is
  what the browser tier, `mise run examples`, and the screenshots description all serve, so the
  list is kept once. Of the served packages, lit's own dependencies (lit-html, lit-element, and
  `@lit/reactive-element`) sit beside it in pnpm's store and the server brings them with it; the
  foundation and the icons are the installs the components' `dist/` imports by name, reached as a
  consumer reaches them.
- `test/browser/support/types.js` is run by no page: tsc checks it with the in-page modules against
  the same `dist/`, so a declaration that narrows what a consumer may write fails the check's
  browser type-check.

## Every browser case

- A headless page never has the window's focus. Each browser test that drives the keyboard turns on
  CDP focus emulation (`Emulation.setFocusEmulationEnabled`), so keys reach the focused element as
  a user's would and `:focus-visible` matches.
- Times and dates are checked in en-US at UTC, the locale and time zone web-tooling's `launch()`
  starts the browser in.
- A measure the page returns as JSON leaves out a missing box, `undefined`, so a part that isn't
  rendered is absent from the comparison rather than null.
- Under a CSS zoom of 0.9 or 1.1, a frame's end falls short of its scroll height by more than a
  pixel of rounding, so a one-pixel threshold would read the reader as scrolled up. The event log's
  and the chat thread's zoom cases check that the frame still follows; the thread's uses heights
  where such a threshold stopped the follow part way.
- Assistive-technology text is read from `Accessibility.getFullAXTree`: each node's descendants'
  static text in order, leaving out ignored text such as an `aria-hidden` marker.

## Profiles

- `test/browser/support/profiles.ts` reads the profiles from the installed foundation's registry
  rather than listing them, so a profile a later foundation adds is covered by every case and
  capture that reads them; the screenshots description's `--all` reads them too. Its full
  registration module, `register-full.js`, imports every built-in unit's module, each of which
  registers its name and loads no CSS, so Node imports it as a page does.
- Each case on `test/fixtures/components.html` runs once on the lean entry, `page.css` with no
  profile set, and once in each profile combination on the full entry, `page-full.css` with
  `register-full.js`.
- `themes.test.ts` reads the specimen pages from `examples/` as it reads the profiles, so a page a
  component adds is covered with no edit. One case pins that the registry lists at least the four
  built-in colors, so an empty read can't pass with nothing checked. `examples/components.html` is
  left out: it links only the lean entry, so it shows one profile.
- Text in a fully transparent color shows nothing, as a hidden mark does, so it takes no color
  token.
- The stage timeline and the shortcuts list hold no control, so the focus ring cases skip their
  pages; a case pins that each renders nothing focusable, so a control one gains must get a ring
  case.
- `shortcut-dialogs.test.ts` runs on the example pages that carry the Settings and Help pattern, so
  the README's markup is held to working with the components.
- `dialog-focus.test.ts` reads the example pages from `examples/`, as `themes.test.ts` does, and
  finds each page's `dialog` and `sl-drawer` elements, so a dialog a page gains is covered with no
  edit. It runs at 390px, where a drawer is modal. It opens each dialog by its opener, or by
  `showModal()` or `show()` when it has none, and finds the expected focus by walking the dialog's
  flat tree, through slotted children and shadow roots, to its first field, radio, or tree row. A
  last case checks that the pages hold both a native dialog and a drawer, so an empty read can't
  pass.

## Components

- The probe renders the pagination holding one entry per fixture item and drives it through its
  contract alone. Its overflow case measures every part the eye sees, leaving out the entry's
  visually hidden kind, which overflows its one-pixel box by design; its contract cases read what
  renders, since a value the element never took in still reads back from its field.
- The restyle case edits the elements sheet once and finds both shadow roots' buttons repainted, the
  entry's by its text color, since the row sheet sets its background. A CSS module script is one
  `CSSStyleSheet` per document. A `var()` with no token computes to transparent, so the opaque
  `rgb()` it reads first shows the tokens loaded.
- The adopted-sheets case compares each component's sheets by identity: a CSS module script is one
  sheet per URL, the foundation's as the page's import map resolves it and each component's own
  beside its module.
- The profiles case reads each component's look from a part the profiles change: a component's first
  button where it has one, whose font is the body's in an entry; the artifact viewer's scrolled
  content and its Markdown heading's font, since the region's body font is one the type profiles
  share; the chat thread's user message and its role label's font; the stage timeline's complete
  marker, its step's column gap, and its label's font; the event log's list and its time's font; and
  the docked drawer's aside, its body's padding, and its slotted button's font, since it sets none
  itself.
- A line count is the number of distinct tops among a Range's client rects over the element's text.
  The entry's quiet lines are read from its parts' boxes instead, which also say whether the dot
  before a part is drawn or cut away. The dropzone's bytes sent are an inline block whose box's top
  counts apart from its text's, so they are measured by height.
- The dropzone eases its border's color, so the hook case finishes that transition before reading
  it.
- Where a compaction's line wraps depends on the interface font's width, so its case takes the two
  narrow widths from the line as measured at 1280px: just short of its words, where the estimates
  move to the next row whole, and just short of the estimates, where they break between the values.
- Whether an event log id fits its line depends on the monospace font's width, so the specimen case
  reads each identifier's text and title, not its look. The narrow log case is 12rem wide, narrower
  than a UUID in any monospace font, so every subject and id is cut whatever the font; it leaves the
  times out, which keep whole and would scroll a log that narrow for the times alone.

## JSON shown as written

- The JSON cases use integer-like keys, 9007199254740993, `1.0` and `1e3`, and a duplicate key: a
  parse and print would move the integer keys first, round the big number, rewrite `1.0` and `1e3`,
  and drop the first duplicate, so these values show the output comes from the text's own tokens.
- `test/browser/support/deep.ts` writes out the formatter's output for deep nesting rather than
  reading it from `formatJson`, so a test that compares a view with it checks the formatter too.

## Artifact viewer

- The module `test/fixtures/media.js` holds the media fixtures, which the chat thread's clips also
  use, since the static server serves only `.html`, `.js`, and `.css`. `served.ts` answers
  `/media/chart.png` and `/media/clip.wav` from it, for the thread's media by URL. It stores their
  bytes as base64, each small enough to keep in source, and builds the WAV clips in code.
- The binary content is a PNG, since its signature holds U+001A, a control character text never
  holds.
- chrome-headless-shell has no PDF viewer plugin, so a PDF's pages never render under test; the PDF
  case checks the iframe, its `blob:` source, its title, and its box.
- The object-URL case opens each view's URL in a frame, as "Open image in new tab" or the download
  link would. Each URL is a Blob of a `text/html` page that would set `ran` on the frame's parent;
  a URL the test makes of the Blob itself first shows such a page would run.

- `sound.test.ts` reads the canvases' pixels, column by column, by the color nearest to each and how
  tall it stands. It counts pictures by the canvas's `clearRect`, and holds the reading by holding
  `Blob.arrayBuffer`, whose calls it counts. The place heard is set by `currentTime` in a pause. A
  test that waits for a picture to settle waits until nothing was read, decoded, or drawn for a
  quarter second, however slow the machine.
- The hidden page is a `document.hidden` the test sets, since the page of a headless browser is never
  hidden. The length not known is a `duration` it sets, since the browser finds one for every WAV
  and MP3 Blob.
- The damaged sounds are a FLAC of 30 seconds and the 13 of `table-first.m4a`, with one twenty-fifth
  of the bytes replaced in a row. Where the browser stops in the MP4 is found by a bare `audio` element.
- The looks that show tones are tested with 200 Hz and then 3 kHz, so a tone's place in the picture
  can be told. The spectrogram's strips are compared with the same picture painted whole.
- The player that can't load is one whose icon the browser is told to block.
- The MP3 is one pulse, half tone and half silence, whose frames lean on none before them, so any
  number of them in a row is a valid file, and a piece out of place shows as a pulse out of place.
- `sound-formats.test.ts` reads the files of `test/fixtures/sounds/`, which `served.ts` answers for
  under `/media/sounds/`: 13 seconds each, since a sound under 11 is one piece and has no cut. Each
  second holds one tone, a little later than in the second before, so a piece out of place shows. The
  expected places come from the browser's own decoding of the whole file, and in all but HE-AAC they
  are also the places the tones were made at. The commands, after
  `S="aevalsrc='if(between(mod(t,1),0.1+0.05*floor(t),0.2+0.05*floor(t)),0.8,0)*sin(2*PI*1000*t)':s=32000:d=13"`
  and `ffmpeg -f lavfi -i "$S" -bitexact s.wav`, are `ffmpeg -i s.wav -map_metadata -1 -bitexact` with:

  | File              | Options                                                                          |
  | ----------------- | -------------------------------------------------------------------------------- |
  | `vorbis.ogg`      | `-c:a libvorbis -q:a -1`                                                         |
  | `opus.ogg`        | `-c:a libopus -b:a 16k`                                                          |
  | `frames.flac`     | `-c:a flac -ar 16000`                                                            |
  | `table-last.m4a`  | `-c:a aac -b:a 24k`                                                              |
  | `table-first.m4a` | `-c:a aac -b:a 24k -movflags faststart`                                          |
  | `fragments.m4a`   | `-c:a aac -b:a 24k -movflags empty_moov+delay_moov -frag_duration 2000000`       |

  ffmpeg here makes no HE-AAC: `he-aac.m4a` is `s.wav` through libfdk-aac's encoder, object type 5 at
  12 kbit/s in ADTS, then `ffmpeg -c copy -bitexact`.
- `test/fixtures/sounds.js` writes a FLAC with samples as they are, which lets a frame's head be
  placed among them, and numbers its blocks both ways, since neither `flac` nor ffmpeg varies them.
- The random damage is tested on the cuts alone, without decoding, which takes most of the time. Its
  seed is fixed, and a cut without an end is what the suite's timeout stops.
- Twelve hours are tested at 100 samples a second through `sound/shape.js` alone, which no browser
  plays, since a file it plays would be over 100 MB.

- A rendered page is tested in a host served with `frame-src 'none'` and in one with no policy,
  since the difference between them is what the host's header does. A second server is the outside
  address, and counts what reaches it. The same loads in an unsealed frame all reach it, which shows
  that its silence for a sealed page means something.
- A frame's document has an origin of its own, so a test reads it through an isolated world made
  over CDP, which runs in a frame whose own scripts are off.
- The listed library's site is a name no server answers: CDP's `Fetch` holds each request the
  browser sends to it and answers with a fixture, so the https URLs need no certificate. A request
  the policy refuses never gets that far, and the same requests from an unsealed frame all do.
- The check runs no Firefox and no full Chrome. chrome-headless-shell neither preloads nor connects
  early as they do, so the cases for that read the document the frame is given, and find no `link`
  and no attribute with an outside address in it or a page nested in it. Firefox lets a parsed
  document's named elements hide its own properties, so a test wraps the host's `DOMParser` to do
  the same.
- No test covers three limits: WebRTC, Chrome's `prerender`, and a page that loops for ever, which
  hangs chrome-headless-shell, since it gives a sandboxed frame no process of its own.

## Chat thread

- The follow cases read the frame's place the moment the update completes, and the details cases two
  frames after the click; a smooth scroll still under way would read short of the end, so these
  reads show the scroll is instant. Reduced motion only makes a scroll less smooth, so the
  instant-scroll cases run with motion allowed.
- The cases of media by URL hold a response at the server until the test releases it, by the name in
  the URL's `gate`, so the thread is measured while the image is on its way and after it arrives.
  They count the server's requests to show that a refused or a failed URL isn't asked for.
- The case of a reader scrolled up by 40px loads two images of 90px above the view: the growth must
  pass the reader's distance from the end, since scroll anchoring then puts the scroll position past
  the old end.
- The browser refuses `play()` until a page has had a user's gesture, so the test of playing clips
  grants one over CDP first. Its clips are a minute long, so none ends during the test.

## Drawer

- The media query's change event lags a resize by a frame, a race a test can't win reliably, so the
  "show() just after a resize" case holds back the drawer's listener while the viewport narrows: the
  drawer is still docked by the last event it heard, though the query matches.

## Markdown

- The compared HTML has Lit's marker comments stripped; a comment in the source renders as escaped
  text, so the strip removes none of it.
- The marked-loading case imports every other module of `dist/` and sees no request for marked, then
  imports the renderer and sees the request, which shows the case can see one at all.
- `marked.test.ts` holds the modules that render Markdown through `markdown.ts`, the artifact
  viewer's, to that one path, which the browser case can't. TypeScript's `preProcessFile` reads each
  module's specifiers as the compiler does, so no import form passes by its spelling.

## Document list

- A listener on the list's shadow root keeps each event its parts send before the event leaves the
  root, and a listener on the list records each event it hears and whether the root kept that same
  event, so a re-dispatch would show as a second, unkept event.

## Search results

- The total is assigned inside the page rather than passed through JSON, which writes NaN as null.
- Lowercasing "İ" gives two code points, so marks found on a lowercased copy would land two places
  off; the case finds them against the original text.
- A word joiner shows as "+" in the read-out, so a case sees where a snippet's ellipses join the
  text.

## Upload dropzone

- The native picker opens as a protocol event, `Page.fileChooserOpened`, not a dialog, and the case
  answers it with files on disk.
- Entering the zone fires a dragover too, so the document hears one or more before the drop.
- The focus outline's box is the control's grown by the outline's width and offset, as the
  foundation's `:focus-visible` draws it, and it must clear the bar and the bytes by a pixel.

## Layer imports

- `layers-tree.ts` writes every case into one tree, so each is judged beside the others, as the
  package's files are. A fatal message has no rule, so no watched rule matches it; the before hook
  asserts every file parses.
- A package the manifest doesn't declare draws both the layer table and
  `no-extraneous-dependencies`: lit-html, which lit depends on, is installed beside it; the SDK is
  the sibling layer's and the app sits above every layer; a devDependency ships nothing.
- The package's own name resolves to its build, not its `src/`, and the table alone catches it:
  `no-extraneous-dependencies` passes a self-import in a package whose manifest has an `exports`
  field, as Node resolves one.
- A value import of a declaration file is caught in each value form, an inline `type` specifier
  among them, since `verbatimModuleSyntax` keeps that import.
- The allowed imports use names that hold dots, which a rule must tell from `.` and `..` segments.
- The check's ESLint step runs ESLint with `-c` on the repository's config, whose patterns then
  match from the tree, the working directory, and whose plugins load from the repository's
  `node_modules`.
