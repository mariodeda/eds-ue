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
| 5 | Pagination and URL state | ⬜ To do | |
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
