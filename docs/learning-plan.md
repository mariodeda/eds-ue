# EDS + Universal Editor learning plan

A hands-on path through AEM Edge Delivery Services with Universal Editor (xwalk) authoring,
built on this repository. Each module ships real code to `main`, is verified on
`localhost:3000` and `main--eds-ue--mariodeda.aem.page`, and records what was learned below.

**Way of working:** the code is written for me, I follow and question everything. Every
module maps EDS ideas to their AEM (HTL, Sling, JCR, dialogs) and React equivalents, says
where the analogy breaks, and ends with a practice exercise.

**Companion docs:** [Local setup](local-setup.md) ·
[Content modeling cheatsheet](content-modeling-cheatsheet.md) (also as [PDF](content-modeling-cheatsheet.pdf)).

## Progress

| # | Module | Status | Main output |
|---|---|---|---|
| 0 | How a page renders | ✅ Done | Hide header / footer page toggles |
| 1 | First block and content modeling | ✅ Done (one test open) | Callout block, cheatsheet |
| 2 | Container blocks and variants | ✅ Done | Accordion block, `isInEditor()` |
| 3 | Styling and performance | ✅ Done (2 lessons deferred) | Tuned fallback fonts, section styles, hero images |
| 4 | External API with loading states | ✅ Done | Product List block (DummyJSON) |
| 5 | Pagination and URL state | 🟡 In progress (authoring check open) | Product Browser block (Preact + Signals + htm) |
| 6 | Detail pages | ⬜ To do | |
| 7 | Query index | ⬜ To do | |
| 8 | Authentication (DummyJSON) | ⬜ To do | |
| 9 | Gated /profile | ⬜ To do | |
| 10 | Production hardening | ⬜ To do | |

Legend: ✅ done · 🟡 in progress · ⬜ to do

---

## Module 0: How a page renders

**Goal:** understand the path from authored content to a decorated page, and the three
loading phases.

**Built**
- Page properties **Hide header** and **Hide footer** (`models/_page.json`), rendered as
  `<meta name="hide-header" content="true">`.
- `decoratePageChrome()` in `scripts/scripts.js` turns the metadata into body classes in the
  eager phase; `loadLazy` skips loading the header or footer when hidden; `styles.css` hides
  the empty element so no blank space is left.
- Test pages in `drafts/` (kept off the public site by `.hlxignore`).

**Findings**
- `aem up` serves code from the working copy and proxies content from the `aem.page`
  preview. Code goes live on push; content only when an author previews or publishes.
- A block is a table expressed as divs: `div.block > div (row) > div (cell)`. The same
  structure survives the HTML → Markdown → HTML round trip, so it is source-agnostic.
- `decorateMain` runs `decorateSections`, `decorateBlocks` and `decorateButtons`.
  `loadBlock` fetches `/blocks/<name>/<name>.css` and `.js`, then calls `decorate(block)`.
- Three phases:
  - **eager**: first section and the LCP image, nothing else;
  - **lazy**: header, remaining sections, footer, `lazy-styles.css`, fonts;
  - **delayed**: `delayed.js`, about 3 s after load (martech goes here).
- Header and footer are synthetic blocks built in `loadLazy`. They load the `/nav` and
  `/footer` pages as fragments, or the paths in the `nav` / `footer` metadata. Space for the
  header is reserved with `--nav-height` to avoid layout shift.
- Fragments are like Experience Fragments, but fetched and inlined client-side.
- Page properties in the Universal Editor come from the `page-metadata` model, not the Sites
  console `cq:dialog`. Each field becomes a `<meta>` tag.
- Metadata precedence: page level, then folder-mapped (deprecated), then bulk metadata sheets.
- "Chrome" means the UI around the content (header, footer), hence `decoratePageChrome`.

---

## Module 1: First block and content modeling

**Goal:** design a block's content model first, predict its markup, then decorate it.

**Built**
- **Callout** block (`blocks/callout/`): tone as a block option (`classes`), and title,
  title level, subtitle, subtitle level, rich text and link in one element group
  (`content_*`) that renders as a single semantic cell.
- Accessibility: `role="note"`, a visually hidden tone label (colour is not the only signal,
  WCAG 1.4.1), and a silent icon with CSS `content: x / ""`.
- The title is `required`, because the JS tells title and subtitle apart by position.
- The [content modeling cheatsheet](content-modeling-cheatsheet.md) and its PDF.

**Findings**
- Fields become rows in model order. `classes` and `classes_*` become block classes, not rows.
- Field collapse: `Alt`, `Text`, `Title`, `Type` and `MimeType` suffixes merge into their base
  field, but only if the base field exists (lint `no-orphan-collapsible-fields`).
- Element grouping (`group_field`) puts every field of the group into one cell. The markup
  keeps no field names, so each grouped field needs its own element type, and JS that reads
  order needs a `required` anchor field.
- The definition `template` holds the initial values written to the JCR when a block is
  inserted (like `cq:template`). It applies to new instances only. The model's `"value"` is
  only the form default.
- Adding a field to a group is safe for existing content: the group still renders into the
  same cell, and old instances just lack the new element.
- `required` is enforced by the Universal Editor form only. Content saved earlier is not
  re-validated, so the JS keeps a fallback.
- Lint (`eslint-plugin-xwalk`): `max-cells` (4, `classes` counts), `invalid-field-name`,
  `no-orphan-collapsible-fields`, `no-duplicate-fields`, `no-custom-resource-types`.
- Decorate in place where possible: the elements keep their `data-aue-*` attributes, so no
  `moveInstrumentation()` is needed.
- An empty collapsed field renders as an empty attribute: the hero's empty image alt gives
  `alt=""`.
- Placing a block above the hero makes the hero image lazy-loaded, because only the first
  section's image is treated as LCP (picked up again in module 3).

**Open**
- Empty-field test (callout cases A–D on a test page) postponed. See section 11 of the
  cheatsheet for the remaining questions.

---

## Module 2: Container blocks and variants

**Goal:** model a block whose children are authored items, offer block options as a select
and as toggles, and an option per item.

**Built**
- **Accordion** block (`blocks/accordion/`), built from native `<details>` / `<summary>`:
  - Style (`classes` select): lines (default) or boxed;
  - One open at a time (`classes_single` toggle), done with the native `<details name>`
    exclusive group, no JavaScript;
  - per item: question, answer, Open by default (`classes_open` toggle);
  - an empty accordion shows an "add items" placeholder in the Universal Editor and renders
    nothing for visitors.
- `isInEditor(element)` in `scripts/scripts.js`, reusable by any block.

**Findings**
- A container block = parent definition with a `filter` + item definition
  (`.../block/item`) + `filters[]` entry. AEM analogy: a component with a parsys and an
  allowed-components policy.
- Block model fields other than `classes*` render as rows *before* the item rows. Keeping
  the block model to options only means every row is an item.
- Replacing a row (here with `<details>`) needs `moveInstrumentation(row, newEl)`, or the
  Universal Editor can no longer select or reorder the item.
- Detecting the Universal Editor: only the author-side rendering carries `data-aue-*`
  instrumentation, so `element.closest('[data-aue-resource]')` is the signal. No URL,
  hostname or iframe checks. Check before instrumentation is moved off the element.
- Nested blocks inside accordion or tab panels need sections, not a container block (EDS
  allows one level of nesting).
- Item options (verified on aem.page): `classes_open` on an item renders as an extra cell,
  `<div>accordion-item, open</div>`: the item's name first, then the active options. The cell
  is always there, even with the toggle off (`<div>accordion-item</div>`). The first version
  of the JS expected only option names in that cell, so the name made it miss "open": that's
  the reason to verify predicted markup on a previewed page before trusting it.
- A plain `text` field renders as bare text in its cell, without `<p>`. `wrapTextNodes()` in
  aem.js adds the `<p>` before `decorate()` runs.
- Block options and item options differ only in where they land: a block's go into its class
  list (the table header), an item's into a value-list cell the block JS must read. The docs
  cover this in one sentence, so the previewed `.plain.html` is the source of truth.
- `<details name>` grouping is document-wide, so every "single" accordion needs a unique name.
  A module-level counter does it: an ES module runs once per page, so all `decorate()` calls
  share it (like a static field). Names only need to be unique, not stable, so re-decoration
  in the Universal Editor and fragments are fine; never use them as link targets.
- Exclusive open/close is HTML behaviour; CSS only styles the `[open]` state, and the browser's
  default styles hide the closed content.

**Verified** on aem.page: block toggle (`accordion single`, items grouped and exclusive) and
item toggle (item 2 open by default).

---

## Module 3: Styling and performance

**Goal:** global styles, fonts, CLS-free layouts, image handling, and a Lighthouse score of 100.

**Baseline** (Lighthouse 12, mobile, run locally in headless Edge: the anonymous PageSpeed
API quota was used up)

| | Perf | A11y | Best pr. | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| aem.page (callout + accordion first) | 100 | 98 | 100 | 69 | 1.1 s | 0.0005 |
| aem.live (older content, hero first) | 99 | 100 | 100 | 69 | 1.1 s | 0.065 |
| aem.live after the font fix (2 runs) | **100** | 100 | 100 | 69 | 1.0–1.1 s | **0** |

**Built**
- Fallback fonts tuned per weight in `styles/styles.css`: real Arial Bold for bold (no faux
  bold), `size-adjust` from measured widths, `ascent-` / `descent-` / `line-gap-override` from
  the web fonts' metrics. Whole-page reflow test, fallback vs real fonts: 0 elements moved at
  412, 768 and 1280 px (the old values moved 31–111); one knife-edge heading at 360 px.
- Accordion open/close animation with `::details-content` + `interpolate-size`, as progressive
  enhancement inside `prefers-reduced-motion: no-preference`.
- Section styles **Dark** and **Narrow** (`models/_section.json`, `styles/styles.css`). Dark
  re-declares the colour tokens; the callout background (`color-mix` of accent and section
  background) and the accordion border (`color-mix` of `currentcolor`) now derive from tokens,
  so both adapt to any section. Test page: `drafts/section-styles.html`.

- `blocks/hero/hero.js` (was an empty file): replaces the authored picture with one whose
  breakpoints fit the cover-cropped hero (2000 px from 600 px wide, 1500 px on ≥1.5x screens,
  750 px otherwise). A hero in the first section is loaded `eager` with
  `fetchpriority="high"`; anywhere else it stays lazy. Width/height and the Universal Editor
  instrumentation move to the new `<img>`. Test page: `drafts/hero.html`.

**Findings**
- The waterfall shows the three phases: eager (~270 ms: `aem.js`, `scripts.js`,
  `styles.css`, first section's blocks), lazy (330–760 ms: header, other blocks), then
  `lazy-styles.css` and fonts last (~890 ms).
- Fonts load lazily, so first paint uses the fallback, and a fallback with different metrics
  reflows text when the web font swaps in: that was the 0.065 CLS. On desktop (≥ 900 px) and on
  repeat visits (`sessionStorage` flag `fonts-loaded`), `scripts.js` loads fonts in the eager
  phase instead.
- `size-adjust` matches *average* width; single words differ by ±1–4% (Arial capitals run
  wider), so calibrate on text like the real content (Title Case for headings). A heading that
  fills its line to the pixel can still wrap differently: zero CLS at every width is not
  achievable with a metric-matched fallback, only at the widths that matter.
- `size-adjust` also scales the ascent / descent overrides: override = real metric / size-adjust.
- Canvas `measureText` ignores faux bold; measure layout in the DOM.
- A faux bold of Arial Regular has the same advance widths as regular, so bold text with a
  single-face fallback was ~1% narrower than Roboto Bold.
- React analogy: `next/font` generates exactly these fallback overrides at build time; EDS has
  no build, so they are hand-tuned once.
- Colour tokens as CSS custom properties cascade: re-declaring them on a section re-themes
  every block inside that reads them. Hard-coded colours in blocks don't adapt (the boilerplate
  cards border is one).
- Custom properties resolve per element, so `--callout-background` built from
  `--callout-accent` follows each tone variant without repeating it.
- Section styles belong in `styles.css` (eager), not `lazy-styles.css`: any section can be first.
- SEO 69 is by design: `*.aem.page` and `*.aem.live` send `X-Robots-Tag: noindex, nofollow`;
  only the production domain is indexed.
- Render-blocking `styles.css` (2 KB) and unminified JS are by design (no build step).

**Images**
- Authored images are served by the media bus as `./media_<hash>.<ext>`: content-addressed,
  so cacheable forever. Query parameters pick the rendition: `width`, `format` (`webply` =
  lossy WebP, or the original format) and `optimize`.
- The server already outputs a `<picture>`: WebP and original-format `<source>`s at 2000 px
  from 600 px wide and 750 px below, `loading="lazy"`, and the intrinsic `width` / `height`
  (so the browser reserves space). `createOptimizedPicture(src, alt, eager, breakpoints)` in
  aem.js builds the same structure in block JS, with your own breakpoints.
- Breakpoints are `<source media>` queries, first match wins: they choose by viewport (and
  can add `min-resolution`), not by the rendered size like `srcset` + `sizes` would.
- Size the rendition from how the image is *drawn*: `object-fit: cover` in a box taller than
  the image's ratio scales it up. The phone hero was drawn ~745 CSS px wide from a 750 px file
  on a 2x screen (~2x upscaled). Now 1500 px: 31 KB instead of 11 KB, and sharp. Cards
  (`aspect-ratio: 4/3` + cover) are drawn ~960 device px from 750 px: mild, left as is.
- Only the first section's first image is the LCP candidate: `waitForFirstImage` makes it
  eager and the page waits for it. Images are not in the initial HTML as eager, so the LCP
  request can only start after `scripts.js` runs (Lighthouse "request discoverable": by design).
- `fetchpriority` must be set before the request starts. `createOptimizedPicture` sets `src`
  immediately, and an eager `<img>` downloads even while detached, so setting the priority
  afterwards was too late (Lighthouse still saw it at Low). Create it lazy, set
  `fetchPriority = 'high'`, then `loading = 'eager'`.
- Measured trade-off on aem.live (Lighthouse, 3 runs each, simulated slow 4G, 1.75x phone):

  | Hero | File | Priority | LCP | Perf |
  |---|---|---|---|---|
  | Before | 750 px, 11 KB | Low | 948–959 ms | 100 |
  | After | 1500 px, 31 KB | High | 1169–1240 ms | 100 |

  A sharp hero costs ~250 ms of LCP on a slow connection and stays well inside the score.
  It's a choice, not a free win: an image that is upscaled 2x would be the alternative.
- `createOptimizedPicture` doesn't set `width` / `height`: copy them, or give the image a CSS
  `aspect-ratio` (cards), or it will shift the layout when it loads.
- Replacing an authored `<img>` needs `moveInstrumentation(img, newImg)` for the Universal
  Editor (same as rows in module 2).
- A block without JS still gets `blocks/<name>/<name>.js` requested: the boilerplate keeps
  an empty file so it loads instead of 404ing.
- *Hero in a Dark or Highlight section* (found later, fixed in `hero.css`, test cases in
  `drafts/section-styles.html`): the image and heading disappeared. `z-index: -1` sends an
  element behind its nearest stacking context; `.hero` wasn't one, so the picture went behind
  the section's background colour. `isolation: isolate` makes the hero its own stacking
  context. The heading used `--background-color` as "white", and Dark re-declares that token:
  re-theming through tokens only works when a token means what the block uses it for, so
  text on an image gets its own `--hero-text-color`.

**Deferred** (authoring lessons, documented, not fixed)
- *Heading order:* the callout title is `h2` and its subtitle `h4`, skipping `h3`
  (Lighthouse a11y 98). Fix in content (subtitle level h3), or derive the subtitle level from
  the title level in code so authors can't skip one.
- *LCP and content order:* with the callout and accordion above the hero, the hero is not in
  the first section, so its image is lazy-loaded and the LCP element became the accordion's
  answer text. Rule: the first section should hold the LCP element; `waitForFirstImage` only
  makes the first section's image eager.

## Module 4: External API with loading states

**Goal:** a block that fetches data client-side, with skeleton loading, error and empty states.

**Built**
- **Product List** block (`blocks/product-list/`): products from `dummyjson.com/products`
  (or `/products/category/<category>`), asking only for the fields the card shows (`select`).
  - Model: a **key-value** block with two settings, Category (select of the 24 DummyJSON
    categories, or all) and Number of products (1–30, default 8), read by name with
    `readBlockConfig()`. Added to the section filter.
  - States in `data-state` on the block: `loading` (placeholder cards, `aria-busy`),
    `loaded`, `empty` ("No products found.") and `error` (message and a "Try again" button).
    A `role="status"` live region announces each state to screen readers.
  - Product titles are a fixed `h3`. The author owns the outline by placing an `h2` above the
    list (see the finding under *Verified* for why the level is not derived).
- Test page: `drafts/product-list.html` (default, category, empty, dark section).

**Findings**
- `loadBlock()` awaits `decorate()`, and sections load one after another. A `decorate()` that
  awaited the API would hold back every section below it, and LCP if the block is in the first
  section. So `decorate()` draws the placeholders synchronously and starts the fetch without
  awaiting it. React analogy: render the loading UI, fetch in an effect; the difference is that
  here *not* awaiting is a deliberate choice, because the page loader would wait.
- Placeholders only prevent layout shift if they are exactly as tall as the result. Same
  elements and classes as a real card, and every text line has a fixed height (`2lh` for the
  title, `1lh` for the others, cut with `overflow: hidden`): measured 661 px loading and loaded.
  The bars are backgrounds drawn inside those lines, so they add no height of their own.
  Shifts can still happen when the API returns fewer products than placeholders, or on
  error / empty (the message is shorter than the grid).
- `fetch()` only rejects on network failure. A 404 or 500 resolves, so check `response.ok`;
  `AbortSignal.timeout()` turns a hanging request into an error too. An unknown category is
  `200` with `products: []`: that is the empty state, not an error.
- API data is untrusted input: text goes in with `textContent`, never `innerHTML`, and image
  URLs are accepted only if they are `https:`.
- External images don't go through the media bus, so `createOptimizedPicture` can't resize
  them (no `width` / `format` parameters). DummyJSON thumbnails are already small (300 × 300
  WebP, ~10 KB): plain `<img>` with `width` / `height`, `loading="lazy"`.
- A `.button` sets `display: inline-flex`, which beats the browser's `[hidden] { display: none }`:
  a hidden button stays visible unless the block's CSS restores `[hidden]`.
- The key-value rows can be replaced freely: the settings are edited in the properties panel
  and the instrumentation is on the block element, so no `moveInstrumentation()`.
- CORS: DummyJSON echoes the request origin in `access-control-allow-origin`, so it works from
  `localhost`, `aem.page` and `aem.live`. The CSP in `head.html` restricts scripts only, not
  `fetch` or images.
- Testing states without changing the code: block `dummyjson.com` in DevTools (Network →
  Block request domain) for the error state, throttle to "Slow 3G" to watch the placeholders.

**Verified** on aem.page (home page, Category left on All, Number of products 20):
- The markup is the predicted key-value table, and **an empty setting renders no row at all**:
  `<div class="product-list"><div><div>limit</div><div>20</div></div></div>`. In the
  Markdown it is a two-column table under the block name. The JS defaults cover both cases.
- *Deriving the heading level was over-engineering, removed.* The first version made the
  titles one level below the closest heading before the block. On the real page that heading
  was the callout's h4 subtitle, so the products became h5; patching the rule ("ignore
  headings in blocks, except h1") only added more rules. The level depended on whatever sat
  above the block, which authors can't see or control in the Universal Editor, and block
  code shouldn't interpret the page around it. Now a fixed `h3`: predictable, and the author
  owns the outline with the heading they place above the list. If a page needs another level,
  add a "Title level" setting like the callout's: safe for existing blocks, which have no row
  for it and keep the default.
  Same lesson as module 2: a rule that works on a draft page can fail on the real page.
  And in EDS, when in doubt, keep the block simple and leave structure to the author.

## Module 5: Pagination and URL state

**Goal:** paginate and filter API results, keeping state in the URL (shareable, back button works).

**Approach:** an experiment with **Preact + Signals + htm** for one application-like block,
while every other block stays vanilla JS. The aem.live FAQ supports frameworks "within
application-centric blocks", keeping simple blocks plain.

**Built**
- `scripts/vendor/preact.min.js`: Preact 11.3, hooks, Signals 2.11 and htm 3.1 in one ES
  module (22.5 KB minified, 9.1 KB gzipped). Built by `npm run build:vendor` (esbuild) from
  `tools/build/preact-entry.js` and the pinned devDependencies, then committed, like
  `dompurify.min.js`. Rebuild only when upgrading. Only pages with the block load it.
- **Product Browser** block (`blocks/product-browser/`): search, category, sort and pages over
  the DummyJSON products, state in the URL (`?q=`, `?category=`, `?sort=`, `?page=`).
  - Model: key-value, with UE `tab` fields grouping the properties panel into Settings,
    Search and filters, Pagination and Messages. Products per page plus **21 authorable
    labels**: everything visible or announced that doesn't come from the API. Labels with
    values use placeholders: `{from}–{to} of {count} products`, `Page {page}`,
    `Rated {rating} out of 5`. The definition template stores the default texts, so authors
    see and edit them; the JS has the same defaults for labels without a row.
  - Category names come from the API (`/products/categories`), fetched once per page.
- Test page: `drafts/product-browser.html` (custom labels, some left to the defaults).

**Findings**
- *Labels: key-value, not element grouping.* A group renders as one cell with no field names:
  21 plain text labels would be a run of identical `<p>`s read by position, and one empty
  label shifts every later one. Key-value rows are read by name, an empty label has no row
  (verified in module 4) and falls back, and the xwalk lint exempts key-value models from the
  4-cell limit (`max-cells` checks for `key-value` in the definition). UE `tab` fields only
  organise the panel: the lint skips them (`base-rule.js`: "ignore tabs").
- *No build step for project code.* htm parses tagged templates (`` html`<li>${x}</li>` ``)
  in the browser, without `eval`, so the CSP in `head.html` needs no `unsafe-eval`. Block
  code is imported by a trusted script, so `strict-dynamic` allows its imports. JSX would need
  a build step. The vendored bundle is a one-time artifact, not part of the daily loop.
- *Why one bundle:* a CDN means a second origin (discouraged before LCP, and a third party in
  the critical path); separate files + an import map means a chain of requests
  (signals → signals-core → preact) and a change to every page's `<head>`.
- *Signals vs React state.* Components read `signal.value` and re-render only when a signal
  they read changes. The root component reads none, so it renders once. Passing a signal
  itself as a child (`${store.summary}`) makes Preact update that text node directly, without
  re-rendering any component (measured in the spike: 2 updates, 1 render). `computed` is
  `useMemo` and `effect` is `useEffect`, without dependency arrays: dependencies are whatever
  the function reads.
- *State outside components.* `createStore()` holds the signals, the actions and the data
  effect; components only read and call them. Testable without rendering, and the same
  shape as a small store in React.
- *Race conditions:* the data effect's cleanup aborts the previous request (`AbortController`),
  so a slow old response can't overwrite newer results. Verified: a slow page 2 is aborted
  when page 3 is requested.
- *History:* push for deliberate steps (page, sort, category, Enter), replace for refinements.
  The first version replaced on every pause while typing, which silently dropped the previous
  step from history (Back skipped the sort). Now the first search of a typing session pushes,
  later pauses replace: typing "phone" leaves one entry, not "p", "ph", "pho"…
- *Links, not buttons, for pages:* `<a href="?page=3">` with a click handler. Plain clicks
  stay in the page; Ctrl/⌘/middle clicks are left to the browser (new tab), and the links
  work for copy and share.
- *Invalid URL state is corrected, not trusted:* unknown sort → default; a category with
  a search → the search wins (DummyJSON can't combine them); `?page=99` → the last page, with
  `replaceState` so Back doesn't return to the broken URL.
- *Universal Editor:* Preact owns the block's content, which only works because the block has
  no inline-editable content (settings live in the properties panel, the instrumentation on
  the block element). In the editor the state stays in memory (`isInEditor`), so the editor
  frame's URL is never changed. The editor replaces a block after each change without
  unmounting it: the block notices on the next `popstate` (`block.isConnected` is false),
  then unmounts (`render(null, block)`), disposes the effect and removes its listener.
- *Layout:* Preact's first render is synchronous, so toolbar and placeholders are in place
  before the section is shown. The summary line and pagination keep a fixed height while
  empty, and placeholders match the cards (1003.6 px for both in the test).
- *Paging feedback:* on the first load, placeholders; when paging, the old results stay,
  dimmed with `aria-busy`, until the new ones arrive (no flash). Focus moves to the summary
  line and the block scrolls into view, so keyboard users continue from the top of the
  results. A `role="status"` region announces loading, results, empty and error states.
- *Limits accepted:* one Product Browser per page drives the URL (two would share the same
  parameters); two code styles in one repo; ~9 KB more on pages with the block, so keep it
  out of the first section.

**Open**
- Add the block in the Universal Editor, *Publish → Preview*, and check: the key-value markup
  with all labels, that tab fields render no rows, and how the labels look in the panel tabs.

## Module 6: Detail pages

**Goal:** list → detail navigation, one template page that renders different items.

## Module 7: Query index

**Goal:** index authored pages with `helix-query.yaml` and build listings from `query-index.json`.

## Module 8: Authentication (DummyJSON)

**Goal:** client-side login against DummyJSON, token handling and a session-aware header.

## Module 9: Gated /profile

**Goal:** a page that only renders for signed-in users, and what "gated" can and can't mean on
a public CDN.

## Module 10: Production hardening

**Goal:** redirects, 404, headers, CSP, error monitoring, SEO and caching review before go-live.
