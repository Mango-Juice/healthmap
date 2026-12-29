# 건강식 지도 Design System

A compact local food guide laid over a real city map: herb green for identity, grain orange for mixed-grain
options, and short Korean labels that answer where, what category, and what next. It is a consumer utility,
so it opens on the map and makes no medical, freshness, or availability promise.

Token names and values live in `app/globals.css`. Use a token instead of a raw value, and remove a token
when its last use goes; `tests/unit/design-tokens.test.ts` checks both directions.

## Layout and scroll

- The shell is bounded by `--hm-viewport-block` (`100dvb`); do not use `100vh` or `h-screen`. Shell and
  scroll children use `min-block-size: 0` and `min-inline-size: 0` so long Korean or URL text cannot force overflow.
- Below `900px` the map fills the shell under a result drawer with a `48px` peek and a `72%` expanded stop.
  Selecting a place shows a content-sized preview capped at `min(264px, 42dvb)`; full menus open only on request.
- From `900px` a fixed `--hm-pane-wide` pane beside the map holds the results. A selected place replaces the
  list in that pane; closing it brings back the list at the same scroll position.
- Below `768px` markers use the compact image and the masthead drops to a single tight row.
- Only the active result or detail body scrolls. The page and map never scroll behind it.
- Search and one horizontally scrollable category row stay above the map. The row doubles as the pin legend
  and has no card background. At `240px` and below it becomes a select.
- Viewport, filter, and map state stay mounted when detail opens or closes.

## Discovery

- Start around the user's location when allowed; otherwise use the fixed camera default, and never present
  that default as the user's location or as a distance origin.
- Search, categories, list, count, and markers share one bounded server query. Late or aborted responses
  cannot replace the latest query.
- A card reads place, distance, matching menu, then category tags. A category is an exploration aid, not a
  medical or availability claim.
- Detail lists at most three menus at first, with a button for the rest.
- Prices, sources, review status, evidence, and validity dates never reach consumers.
- Official media appears only when verified. Missing or failed media removes its region; never use a fake or
  stock photo.
- Loading shows concise Korean status text with a spinner. Failure is an alert with retry. Empty is a
  separate state that offers search or category recovery. Never merge them.

## Map and markers

- Only the provider adapter creates, positions, and destroys native NAVER SDK markers, with static SVG icons.
  Product CSS never positions or substitutes a marker.
- Marker instances survive selection and reordering. Only changed options update; retries and unmount remove
  listeners and markers.
- Salad is a bowl (`--hm-info`), cooking a grill (`--hm-error`), grain a stalk (`--hm-grain-700`), an explicit
  dietary label a leaf (`--hm-green-800`), rice a rice bowl (`--hm-ink-muted`), and unknown a neutral dot.
- Markers are 40×48 on desktop. On mobile a 36×43 image sits in a 44×48 target. Selection inverts the glyph on
  a ceramic disk and raises the z-index.
- Never substitute a synthetic basemap. Before tiles are ready the map shows a loading status; a missing key,
  authorization failure, or timeout shows the error alert and no markers. `내 위치` stays, because it also
  moves the list search.

## Drawer and focus

- The labelled drawer button toggles by tap, Enter, or Space and is the only drag start area. A primary
  pointer captures after 8px of vertical intent, follows between the two stops, then snaps to the nearest or
  the release direction. Cancel, a second pointer, selection, and resize restore the committed stop.
- Dragging never dismisses the sheet, and collapsed content cannot receive focus.
- Opening detail focuses its title. Back, Close, and Escape return focus to the invoking card or marker and
  restore the list scroll position.

## Analytics consent

- A first visit shows a bottom card with `허용`, `거부`, and `자세히`. It neither dims the map nor takes focus,
  and ignoring it or opening details grants nothing.
- A saved choice persists. A storage failure keeps the choice available with an error message.
- The masthead settings button opens the same preference in a native dialog and regains focus on close.

## Surface and motion

- Use solid tonal shifts, and shadows only for elements that float over the map. No gradients, glass, blur,
  or nested cards.
- Animate only `transform`, `opacity`, `filter`, and color tone, and only to show cause or state.
- With `prefers-reduced-motion: reduce`, transforms are removed and spinners stay still.
- Icons use Lucide outline geometry with a stroke width of 2. They are `aria-hidden` beside text; icon-only
  buttons need an accessible name.

## Accessibility

- Meet WCAG 2.2 AA contrast. Pointer targets are at least 44×44 CSS px.
- Body text is at least 16px. Labels and captions use the `14px` and `13px` tokens.
- Every control has a visible `:focus-visible` outline, and forced-colors mode keeps a system color.
- Every action works by keyboard in visual order, with no hover-only or drag-only path. The result list is
  the alternative to markers, and its count is announced.
- Color is never the only cue for a category or status.
- At 200% zoom and 375px width the layout reflows without page overflow, clipping, or hidden actions.
