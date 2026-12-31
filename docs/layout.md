# Layout

Why each component's sheet is laid out as it is, where the rule alone doesn't say.
[components.md](components.md) documents what each component shows, and the browser tests name the
layout each one promises.

## Every sheet

- Each component adopts its sheet into its shadow root after the foundation's `baseline/reset.css`
  and `baseline/elements.css`, which give the native controls, the pre, the rendered Markdown, the
  details and summary, and the focus outline their look. Between those and its own, it adopts the
  foundation's sheets whose classes it uses: `utilities.css` (every component but the status badge),
  `glyph-button.css` (the drawer's Close, the chat thread's glyph actions, and the artifact viewer's
  Play, Mute, and look), `dialog.css` (the drawer's header row), `motion.css` (the drawer's slide,
  the dropzone's drag-over change, the chat thread's pulse, and the stage timeline's ring), and
  `meta.css` and `structure.css` (the settings' preview card). A component that draws rows adopts
  `row.css` after those. Its own sheet is unlayered, so it sits above all of them, and it gives a
  native control no look of its own beyond its layout.
- A sheet reads only the foundation's baseline tokens, which a shadow root inherits from the page's
  entry. A component in progress takes `--color-accent`, the foundation's hook for what is current
  or in progress, falling back to `--magenta`; an interaction takes `--color-primary`, falling
  back to `--blue`.
- A component that draws one frame around content that scrolls (the artifact viewer, the event log,
  the chat thread) makes it a flex child of a flex-column host with `min-block-size: 0`, so a
  consumer that constrains the host's block size, by a size on the host or a sized flex or grid
  parent, holds it there and the content scrolls inside the one frame; unconstrained, it is as tall
  as its content.
- A frame or region that sizes to its content in a shrink-to-fit parent is a grid of one
  `minmax(0, 1fr)` column: under a min-content constraint the track is zero, and under a
  max-content one it is the content's widest line, so the component takes its content's width up
  to the parent's and a long line scrolls rather than widen it.
- Padding sits on the scrolled content, not on the scroller, so it scrolls with the content and
  shows past the content's end at the scroll's end, as at its start.
- No scroller reserves a scrollbar gutter: overflow is `auto`, so the browser's own scrollbar, in
  the scheme's colors, shows only on an axis that overflows. The size is settled as the content
  renders, so a scrollbar never appears later over content already shown, and a gutter kept on a
  region that fits would only narrow it.
- A component that draws no frame (the search results, the document list, the stage timeline) is a
  stack of rows or steps, each row ended by its own line. The stage timeline is as tall as its
  content with no cap, and a consumer that wants it held scrolls its own box.
- A frameless list that pages or searches (the pagination, the document list through it, and the
  search results) is a flex column with `min-block-size: 0`. Its list is the one region that
  scrolls, a flex child with `min-block-size: 0` and `overflow: auto`, and its summary, status
  line, and controls are its other rows. A consumer that constrains the host's block size, by a
  size on the host or a sized flex or grid parent, holds the component there, and the list scrolls
  between rows that stay in view; unconstrained, the component is as tall as its content.
- The pagination's region is padded by `--pagination-reach`, the foundation's `--focus-reach` when
  unset, and scroll-padded too, so a focused child's outline, which the scroller clips, stays whole
  at its edges and when focus scrolls it into view; the rows above and below take
  `--pagination-inset`, the same length when unset. A region that holds only the row sheet's rows
  needs none, since each draws its outline inside itself.
- A row whose label sits at the line's end (the artifact viewer's header) is a wrapping flex row:
  the name is `flex: 1 1 16ch` up to `max-content`, and the label's auto inline-start margin takes
  the space the name leaves, so the label leaves the name's line only when the two don't fit side by
  side, and a short name never wraps it in a parent sized to the content.
- A slot that must not change width as its text changes (the composer's action, the stage
  timeline's label, time, duration, and attempt) stacks every text it may show in one grid cell,
  the ones not shown `visibility: hidden`, so it is as wide as the widest.
- A visually hidden name (the composer's label, the entry's kind, the drawer's Close label) is a
  one-pixel absolute box clipped to nothing, so it takes no row and no gap.
- `field-sizing` is Baseline newly available, as the foundation's `.field-grow` notes. Without it
  the composer's field keeps one row and the native resize, and the pagination's page field keeps
  the browser's own width for a number input, wider and never clipped.

## Artifact viewer

- The header isn't rendered with `no-header`, its margin with it, so the frame starts at the host's
  top in every state.
- Every view and every state sits in the one frame, and the pre that is the region gives up its own
  border to it. Over the invalid JSON's region, a rule parts the note from the text.
- A code block or table in the Markdown keeps its whole lines and overflows the document's padding;
  each carries an empty box the padding's width past its inline end, which the region's scroll
  reaches, so the padding shows after its border at the scroll's end.
- The switch and the scripts' button share one row, as tall as a one-line select whether or not the
  button is there, so neither the button's coming nor its going moves the frame. In a viewer too
  narrow for both, about 300px, the button takes a line of its own. Its two labels share one cell,
  so it keeps its width.
- The text and JSON views' pre is the foundation's `.code-lines`, so the region itself is what
  scrolls sideways at `scroll`, its scrollbar at the viewer's foot rather than the text's end.
- A page and an SVG are drawn on `Canvas` in the light scheme, the browser's white, whatever the
  host's scheme, since the foundation has no token for a color that ignores the scheme.
- A native view's element sits in the frame unscrolled. The PDF's iframe scrolls its own document,
  as tall as a page shows readably, up to most of the viewport (`min(40rem, 80svh)`), and a
  constrained viewer shrinks it to the frame's share; an HTML page's is the same. The loading note
  and the message in place of a host's page take the page's height too, in a region that scrolls, so
  one gives way to another without moving what follows the viewer. The image is never
  upscaled and keeps its aspect; video takes the frame's width.
- A sound's picture has a height of its own, so nothing moves as the shape comes, and it is what
  gives way or grows in a viewer held to a height. The time holds room for its widest digits, so the
  slider keeps its width.
- The sound's player is an inline-size container, so its strip follows the viewer's width and not
  the page's. A container has no width of its own content, so `contain-intrinsic-inline-size` gives
  it one in a parent sized to its content.
- The slider is a native range with no look of its own, over the canvas that draws its track and its
  thumb. The native thumb is as wide as the drawn one, so the pointer and the picture agree.
- The choice of looks is a popover, so the viewer's edge doesn't cut it. It opens above or below its
  button, where there is more room, and scrolls in a page too short for its five rows.

## Upload dropzone

- Dragging files over the zone turns its dashes solid at the same width, on a tint of the
  interaction color, so nothing moves.
- Each upload's rows sit apart by the focus outline's reach, the elements sheet's `--line-m` outline
  at its fixed 2px offset, and the 3xs step beyond it, so a focused cancel control's whole outline
  clears the bar and the bytes. The gap is every state's, so an upload that finishes keeps its
  height.
- A strut in the name's cell, in the controls' font and as tall as the cancel control, holds the
  first line's height whether the control is there or not.
- The name keeps one line, cut with an ellipsis; its title and the controls' names hold it whole.
- The bytes sent hold the width of the widest count, "999 bytes", in tabular digits, so the bar
  keeps its length as they climb.

## Event log

- The list's inline padding is the small step, so an id of a run's UUID and its stage's position, as
  the emulator writes one, has most of its line in a log 20rem wide beside the frame's scrollbar.
- The metadata is an inline-size container, so it takes the width the type and the time give the log
  rather than set it. Narrower than a pair of a UUID and its label, each pair's label sits over its
  value, and the larger step between pairs keeps each label grouped with its own value.
- The step between pairs is each pair's margin, not the metadata's gap, because the metadata is the
  container the query reads, and a container query styles only what is inside its container.
- A subject, an id, or an extension's name or value longer than its line is cut with an ellipsis
  inside its own box, which neither scrolls nor takes focus; its whole text stays in the DOM for
  selection, copying, and a screen reader. Each label and value is held to the pair's width, so a
  label that sits over its value at a narrow width is cut too rather than widen the log.

## Chat thread

- A user's message sits at the inline end, short of the full width, on the first elevated surface;
  the assistant's spans the list. Neither has a border: the thread's frame is the one. A user's
  Markdown renders in the bubble as an answer's does, and a message of one paragraph renders as
  its plain text did, so the bubble keeps its layout.
- A message's labels follow its role and come before its status, so a status that ends moves none of
  them. A middle dot comes before each, as before an outcome. A label is never cut, since a touch
  screen shows no title to read the rest from: like a call's id, it moves to the next line whole and
  breaks only when longer than the line. The role then keeps a line of its own, as do the actions. A
  user's role sits at the bubble's end only when the message has no labels or actions; with either,
  it sits at the start, over a wrapped label and the text.
- A reasoning item with nothing to expand is a paragraph whose gutter is an inline list item with
  the summaries' own disclosure marker, undrawn, so its kind lines up with theirs. The gutter is
  hidden from the accessibility tree, so no marker is read for a disclosure that isn't one.
- A line's parts are inline blocks: the accessible name Chromium computes for a summary drops the
  spaces between inline parts that Lit renders around its markers, but keeps a space at an inline
  block's edge, so the name reads the parts a word apart.
- A function's name and a call's id, a `call_` id of 37 characters as a rule, move to the next line
  whole and break anywhere only when longer than the line, so a narrow thread shows them whole
  inside its frame. Inline code in a reply keeps whole the same way rather than break at a hyphen.
- A reply's word longer than its line breaks anywhere, except in a table: the table's cells keep
  their words whole, and a table wider than the thread scrolls sideways in its own box, so the
  thread never widens.
- A code block, whether a call's arguments, an output, or a Markdown block, takes the foundation's
  `.code-lines` class, which the thread's sheet doesn't override: by default it wraps each line and
  breaks an unbroken one anywhere, and under the reader's `scroll` preference it keeps each line
  whole and scrolls sideways in its own box, as the table does, so the thread still never widens.
- A refusal's rule is in the warning hue, so it reads apart from the answer and from a quotation's
  neutral rule; a sub-agent result's error takes the same rule in the failure hue.
- A sub-agent result's line is a summary like a verbose item's, its status an inline block after a
  middle dot, so the status never breaks inside itself and its name, like a function's, breaks only
  when longer than the line. Its content keeps the reply's color, not a verbose item's quieter one:
  it is the sub-agent's answer. Its link, error, and content stand a paragraph's space apart, as
  the elements sheet sets paragraphs.
- A function output's outcome takes the sub-agent status's place and look: an inline block after
  a middle dot, in the line's own color and size, and last on its line, so its arrival moves
  nothing before it. It is held to the line's width and cut with an ellipsis past it, so a long
  outcome never breaks inside itself or widens the thread. On a line too narrow for it beside the
  call's id, it moves to the next line whole, as the id does. It aligns to the line's top, which
  keeps its text on the line's baseline though its box clips.
- A compaction's line is a summary like the others, in the same place, size, and color, and a rule in
  the frame's border color runs from its words to the thread's edge, so it reads as a divider and not
  as a message. The rule is an inline block as wide as the line whose negative margin gives it no
  width of its own: it ends the last row however the words wrap, adds no row, and is clipped at the
  edge, and the line keeps the native disclosure marker, which a flex summary would lose. With no
  summary to expand, the line takes the reasoning line's undrawn gutter.
- A compaction's estimates are an inline block after a middle dot, as an outcome is, so they move to
  the next row whole, and in a line narrower than they are they break between the two values. An
  opened summary is set in behind a quotation's neutral rule, in a verbose item's quieter color, so a
  long one reads apart from the messages at any point of its length.
- The `after` slot's box takes the list's inline padding and its block-end padding, the list's own
  block-end padding standing as the gap between the last item and the slotted children, the same
  as between items; it is hidden while nothing is slotted, so an empty slot adds nothing to the
  frame.
- A streaming status's dot pulses unless motion is reduced.
- An image keeps the reset's block display and automatic height, held by a maximum inline size of
  its content's width and a maximum block size of 24rem, so the browser scales it within both,
  keeping its aspect, and never crops or stretches it. In a user's message it is held to the bubble.
  Its caption is the elements sheet's figcaption, its line reserved by a minimum block size of one
  line, so a one-line caption set later moves nothing below it. An image stands a paragraph's space
  from the text beside it.
- An image by URL sits in a box at least one line tall, the room "Image can't be shown" takes, so a
  URL that fails moves nothing. The thread can't know the image's height before its size arrives, so
  an image that loads moves what follows it, once.
- A failed clip's text is centered in the foundation's `.alternatives` cell over an undrawn player
  with no source, hidden from assistive technology, so the text takes the player's own room at any
  width with no literal height.
- A function output's artifacts are a wrapping row of plain links in the line's small type, so one
  costs one line of text. They sit against a folded output's line, and a small step below an open
  one's content. They are indented by the space step that sets them under the line's kind; alone,
  with the calls hidden, they start at the thread's edge.
- An artifact's version is joined to its name by a no-break space and never wraps, so it stays with
  the name's end wherever the two fit. A name longer than the line breaks anywhere only where it has
  no break of its own, so nothing is cut and no title is needed.
- A clip's player is a block at the browser's own size, which it has before its metadata loads. Its
  maximum inline size is its content's width, so in a user's bubble at 390px it narrows rather than
  widening the thread. It reserves its caption's line and stands apart from the text beside it as an
  image does.

## Drawer

- `--drawer-from` is the edge the drawer hides past, by the writing direction.
- A `frameless` docked aside drops its border, its radius, and the header's and body's padding, so
  the children sit flush in the host's box; its header is visually hidden, a one-pixel clipped box
  that takes no row, and its heading still names the aside.
- The label takes the step the foundation gives an `h4`, `--text-l`: the heading of a contained
  surface, one above the body text and the entries' names it heads and two below a page's section
  `h2`, so it never competes with the page's `h1` or `h2`.
- The drawer's heading takes focus as the dialog opens but is no control, so it draws no focus
  outline, not even the elements sheet's `:focus-visible` one.
- The body scrolls in its padding box with a scroll padding of its padding, so a control that focus
  scrolls into view stops short of the clip edge and its focus outline stays whole.
- The slide is a translate, which moves nothing else, and the dialog stays rendered in the top layer
  until the slide out ends. A mode switch creates or removes a closed dialog, so it never slides.

## Stage timeline

- Each step is a grid of the marker's column and the text's, its rows the name, the detail line, a
  note, a reason, and a gap; the connector spans the last four in the marker's column, so it runs
  past a step's note and reason. The last step has no connector and no gap.
- A pending stage's name recedes by color alone, so it keeps its width.
- The active marker's ring is painted, never laid out, so it moves nothing; under reduced motion the
  tinted marker alone reads as in progress.
- A note and a reason each contain their inline size, so they wrap to the column the names and
  detail lines set and never widen the timeline. Their muted color leaves the state's hue to the
  label.
- The detail line wraps between its slots, never inside one: every stage reserves the duration and
  attempt slots, so at a narrow width the line may take a second row before either fills, and a
  stage that ticks or reaches a later attempt moves nothing.

## The row

- A row's line is its own block-end border, so the last row has one too, and two rows need no rule
  between them. The line, the tint, and the bar are the row's, whose width is the list's; the inset
  is the padding of what is in it.
- The bar is painted over the row's start and laid out nowhere, so selecting a row moves nothing.
  `.row-main` is positioned after it, so the focus ring is drawn over the bar and stays whole.
- The outline's offset is its own width, inward, so a scroller that clips at the rows' edges cuts
  nothing off it.
- The words flow: the name, then the status as an inline block, so a status that doesn't fit after
  the name's last word moves to the next line whole, its dot with it, and wraps only when wider than
  the line.
- Each part of the quiet line holds the dot before it, in its own inline-start padding. The line is
  drawn that padding's width too far to the start and clipped there, so the dot of the first part on
  each wrapped line is cut away, and no line begins or ends with one.
- The icon's tile is a control's height, so it keeps to the density, and stands at the name's first
  line however long the name is.
- The controls at a row's end move under its `.row-main` where that, its icon and inset included,
  would have less than 22rem.

## Entry

- The layout is intrinsic, with no container query, so the entry sizes to its content in any parent,
  a shrink-to-fit one too. Its supported minimum width is 16rem.
- The content type breaks at the `wbr` the module puts after each slash, dot, hyphen, and plus, and
  inside a segment only when that alone is wider than the line. The size and the date never break.

## Document list

- The status line and the list are the list's own, slotted into the pagination, so this sheet
  styles them; the entries and the pagination style themselves. It hands the pagination the rows'
  inset and no room for a ring, so the rows reach the list's edges and the summary and the controls
  line up with their content.
- With no summary to join, and in the error state, the status sits in the pagination's `before`
  slot, a row above the scrolling page, so it stays in view as the entries scroll.
- In the pagination's status slot, the status runs on after the summary's text, inheriting its type
  and color. Its label opens with a middle dot the content's empty alternative keeps from being
  read, and keeps whole, so a narrow line wraps the label, dot and all.
- As a line of its own, the status is a line tall even when blank, so its text, coming or going,
  moves nothing below it.

## Composer

- The field and the control are siblings in a row, each its own native frame, never one inside
  another; the control sits at the row's block end, beside the field's last line.
- The field's bound is eight lines inside its padding and border; past it the field scrolls. Its
  floor is `--min-rows` lines inside the same padding and border, so an empty field and a field of
  one short line are one height.
- A disabled field takes the elements sheet's disabled look: the first elevated surface, a
  divider's border, and text a tier quieter, still apart from the placeholder's `--fg-3`.
- The attach and command controls are glyph buttons held to a control's height, so they line up with
  the send control beside the field's last line.
- The strip of chips and the refusals under it are contained inline, so a long name never
  widens the composer in a parent that sizes it to its content; each chip is held to the strip's
  width, its name cut with an ellipsis, and the chips wrap between them. A refusal's name is an
  inline block held to the line and cut the same way, and its reason flows after it, each media
  type and size whole.
- The list of commands is a manual popover, so no scrolling or clipping ancestor cuts it. It is
  anchored to the field's row: its block end to the row's top, its sides to the row's. It covers the
  strip of chips, so a short viewport keeps that room for rows. Every row is two lines tall, with a
  description or without, and the list is at most five and a half rows tall, the half showing that
  it scrolls.
- The list is also never taller than the room from the visual viewport's top to the field's row. The
  composer measures that room as the list opens, on each change, and as either viewport resizes or
  scrolls, because an on-screen keyboard shrinks the visual viewport alone, and CSS has no length
  for it.
- A row's name and source share its first line. Where both don't fit, the source gives way faster
  than the name, and each is cut with an ellipsis.

## Call decisions

- Each call is a native fieldset, which takes the elements sheet's frame, and its legend, the tool,
  sits on the frame's top border. The conditions' row and the owner are the first lines inside the
  frame, in that order. The calls stack in a grid of one `minmax(0, 1fr)` column, as the fieldset's
  own parts do, so a long line wraps to the frame rather than widen it.
- A warned call's frame takes the danger color, and an inset shadow a line wide makes it heavier
  without moving anything. Its legend floats, which takes it off the border, so the frame is
  unbroken around the tool and the warning's tag however many lines the tag takes. The two are a
  flex row that wraps, so the tag moves under the tool whole before it breaks; it breaks at its
  spaces, after its hyphens, as the browser breaks any text, and at the `wbr` the module puts after
  each slash. It breaks inside a word only when that word alone is wider than the line.
- The arguments are a pre with the foundation's `.code-lines` class, which the element's sheet
  doesn't override: by default it wraps its lines and breaks a long unbroken command anywhere, so
  it never scrolls sideways, and under the reader's `scroll` preference it keeps each line whole
  and scrolls sideways in its own box. The summary is a paragraph, which the reset breaks the same
  way. The owner takes the utilities' `.text-break`, so it moves to its own line whole before it
  breaks. The tool, and the always label, break at the `wbr` the module puts after each
  underscore, dot, and hyphen, with `overflow-wrap: break-word` rather than `anywhere`, so a long
  name wraps between its parts and breaks inside a part only when that part alone is wider than
  the line; the label's span may shrink below its longest part, so it never widens the row.
- The conditions are a flex row that wraps between its chips, never inside one: each chip is one
  line, by the utilities' `.text-truncate`, its box held to the row's width, so only a chip wider
  than the call is cut short, its whole text in its title. A chip is pill-shaped, with the quiet
  text color on the first elevated surface, and smaller than the owner, so it reads as a property
  of the call rather than as whose it is.
- The choices are a wrapping row of native radios, each label beside its radio, so a long always
  label wraps under its own text. The row is an inline-size container, so it takes the width the
  frame gives it rather than setting it. In a row narrower than 30rem, each choice takes its own
  line, so the three lay out alike whatever the always label's length.
- The footer is a grid of two tracks, the count's `minmax(0, 1fr)` and the control's `auto`, and
  the count takes the utilities' `.status-line` and `.text-numeric`, so a changing count never
  moves the control.

## Pagination

- The summary, the `before` slot, the page of the default slot's children, and the controls' row
  are the column's rows; only the page scrolls, and the controls' rule spans the host's width.
- The inset and the reach are two properties, since a page whose children draw their rings outside
  needs the room whatever its inset is.
- The page size label and the page count never break; a narrow pagination wraps its groups instead.
- The page field is `content-box`, so the elements sheet's padding and border add to its `3ch`
  minimum rather than come out of it: up to page 999 it keeps one width, and past it the field grows
  with the page rather than clip it.
