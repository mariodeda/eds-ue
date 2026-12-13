# EDS + Universal Editor learning plan

A hands-on path through AEM Edge Delivery Services with Universal Editor (xwalk) authoring,
built on this repository. Each module ships real code to `main`, is verified on
`localhost:3000` and `main--eds-ue--mariodeda.aem.page`, and records what was learned below.

**Way of working:** the code is written for me, I follow and question everything. Every
module maps EDS ideas to their AEM (HTL, Sling, JCR, dialogs) and React equivalents, says
where the analogy breaks, and ends with a practice exercise. The exercises are mine to do,
the same way: content model and test page first, predicted markup checked on aem.page, the
editor and the request timeline as the proof.

**Companion docs:** [Local setup](local-setup.md) ·
[Content modeling cheatsheet](content-modeling-cheatsheet.md) (a [PDF](content-modeling-cheatsheet.pdf) snapshot of 2026-12-06; the Markdown is current) ·
[Universal Editor reference](universal-editor-reference.md) (what the editor verifiably does, collected from the findings below) ·
[Configuration service reference](configuration-service.md) (what it adds over `fstab.yaml`, and this site's state and remaining steps).

## Progress

| # | Module | Status | Main output |
|---|---|---|---|
| 0 | How a page renders | ✅ Done | Hide header / footer page toggles |
| 1 | First block and content modeling | ✅ Done (one test open) | Callout block, cheatsheet |
| 2 | Container blocks and variants | ✅ Done | Accordion block, `isInEditor()` |
| 3 | Styling and performance | ✅ Done (2 lessons deferred) | Tuned fallback fonts, section styles, hero images |
| 4 | External API with loading states | ✅ Done | Product List block (DummyJSON) |
| 5 | Pagination and URL state | ✅ Done | Product Browser block (Preact + Signals + htm), page-wide required-field check, Field Lab |
| 6 | Detail pages | ✅ Done (practice exercise optional) | Product Detail block (htm without Preact, full-screen view), page templates with an authored layout, 194 generated product pages and an all products page (JSON2HTML), on Live |
| 7 | Query index | ✅ Done ([Query index reference](query-index.md)) | Page and product indexes, Index List block (listing, related products, search), `scripts/query-index.js` |
| 8 | Authentication (DummyJSON) | ✅ Done (real expiry test optional) | `scripts/auth.js` (localStorage session, shared refresh, tab sync), Sign In block on `/login`, account link in the header ([Authentication reference](authentication.md)) |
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

**Practice exercise: a "Hide from search engines" page property**

Make a page property that puts `<meta name="robots" content="noindex">` on the page, with no
JavaScript at all.
- Add the field to `models/_page.json` and run `npm run build:json`. The field name becomes the
  meta name and its value the content, verbatim: choose the field type that can store exactly
  `noindex` (what would a boolean store?).
- Switch it on for a test page in the editor and publish to **Preview**.
- Then open that page with DevTools' Network panel and mark every request as eager, lazy or
  delayed.

Done when:
- `curl -s https://main--eds-ue--mariodeda.aem.page/<page> | grep robots` shows `noindex`, and a
  page with the property off has no robots meta at all (not an empty one).
- Every request in your list has a phase, and you can say which ones disappear when the page
  also hides its header.

Stretch: module 6's open item, a noindex for every page under `/fragments/` without editing
each page (bulk metadata).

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

**Practice exercise: a Quote block**

Design, predict and build a **Quote** block: the quote (rich text), who said it, their role
and an optional portrait.
- Content model first ([cheatsheet](content-modeling-cheatsheet.md)): semantic elements in as
  few cells as make sense, not one cell per field. Then `blocks/quote/_quote.json` with element
  grouping, add it to the section filter, `npm run build:json`, `npm run lint`.
- **Before you preview**, write down the exact `.plain.html` you expect for one quote with a
  portrait and one without.
- Decorate in place into `<figure>`, `<blockquote>` and `<figcaption>`, keeping the
  instrumentation where it is.

Done when:
- The markup on aem.page matches your prediction, or you can explain each difference.
- No role and no portrait leave no empty elements behind.
- In the editor the quote text is still editable inline after decoration.

Hint: which field needs `required` because your code tells two elements of the same type
apart by position?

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

**Practice exercise: a Timeline block**

A container block whose items are milestones, built like the Accordion.
- Block options: a `classes` select (vertical, horizontal) and a toggle (`classes_compact`).
- Item: a date (`date-time`), a title, text and an item toggle **Milestone**
  (`classes_milestone`).
- Render an `<ol>` with one `<li>` per item and the date in `<time datetime="…">`.

Done when:
- In the editor you can add, select and reorder items after decoration
  (`moveInstrumentation()`).
- On aem.page the Milestone toggle is read correctly both on and off (remember
  `accordion-item, open`).
- An empty timeline shows a placeholder in the editor and nothing on the site.

Hint: how a `date-time` field renders in a cell is already in the Field Lab (module 5): look
before you write the parser.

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

**Practice exercise: Cards that adapt and stay sharp**

The boilerplate Cards block still has two of this module's findings in it: a hard-coded border
colour (`#dadada` in `cards.css`) and a single 750 px rendition (`cards.js`) for images drawn
with `aspect-ratio: 4 / 3` and `object-fit: cover`.
- Derive the border from the colour tokens, so a Dark section re-themes it.
- Choose breakpoints from how wide the images are drawn at 412 px and 1280 px, on 1x and 2x
  screens, then measure instead of guessing.
- Keep the box sized before the image arrives.

Done when:
- Cards added to a Dark section of `drafts/section-styles.html` have a visible border and
  readable text.
- At 412 px on a 2x screen no card image is upscaled more than ~1.2x (`naturalWidth` against
  the drawn width × `devicePixelRatio`, in the console).
- Lighthouse on aem.page: CLS 0, performance still 100, and you can say how many KB the
  sharper images cost.

Stretch: the deferred heading-order lesson, deriving the callout subtitle's level from the
title's so authors can't skip one.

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

**Practice exercise: a Recipe List block**

Write a **Recipe List** from `dummyjson.com/recipes` (or `/recipes/tag/<tag>`) yourself, with
Product List closed.
- Key-value settings: Tag (text) and Number of recipes (1–30).
- States in `data-state`: loading (placeholders exactly as tall as the result), loaded, empty,
  and error with a retry button, each announced by a `role="status"` region.
- Before coding, predict and then check with `curl`: what does an unknown tag return? An
  unknown recipe id?

Done when:
- The block is equally tall loading and loaded (`getBoundingClientRect().height` in both).
- Blocking `dummyjson.com` in DevTools gives the error state and retry recovers; the tag `Nope`
  gives the empty state, not an error.
- With Slow 3G a section below the block shows before the API answers (`decorate()` doesn't
  await the fetch).
- API text goes in as text only, and only `https:` image URLs are used.

## Module 5: Pagination and URL state

**Goal:** paginate and filter API results, keeping state in the URL (shareable, back button works).

**Approach:** an experiment with **Preact + Signals + htm** for one application-like block,
while every other block stays vanilla JS (module 6 later gives Product Detail htm's templates
without Preact: "htm without Preact" there). The aem.live FAQ supports frameworks "within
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
    `Rated {rating} out of 5`. The definition template stores the default texts, so new
    blocks start filled in and authors edit real text. Every label except the search
    placeholder is `"required": true`; the JS has **no fallback texts**.
  - Category names come from the API (`/products/categories`), fetched once per page.
- **Required-field check** `scripts/authoring.js` (`checkRequiredFields()`, styles in
  `styles/authoring.css`), for **every component**, with no code in any block. In the
  Universal Editor only (`editor-support.js` runs it; the author loads that file only into
  the editor), it compares each component's required fields with what is stored for it,
  and lists the empty ones in a box at the top of the page, section or block they belong
  to: "Tab › Field" for the component itself, "Card 2 › Image" for an item or default
  content inside it. It reads "required" from the models the editor loads, and the values
  from one `<page>/jcr:content.infinity.json` request. It runs once the page is decorated
  and again after each change the editor applies.
- **Field Lab** block (`blocks/field-lab/`): a learning tool that prints the markup each
  field produces (cells' HTML without the editor attributes, plus the field names), used
  to answer the last open questions. Kept on the home page's last section, with examples
  of every case; see the [Universal Editor reference](universal-editor-reference.md#11-the-field-lab-block).
- Test pages: `drafts/product-browser.html` (every label, some customised; a block in editor
  mode with labels left out) and `drafts/required-check.html` (the check, with fixtures).

**Findings**
- *Labels: key-value, not element grouping.* A group renders as one cell with no field names:
  21 plain text labels would be a run of identical `<p>`s read by position, and one empty
  label shifts every later one. Key-value rows are read by name, an empty label has no row
  (verified in module 4), and the xwalk lint exempts key-value models from the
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
- *Required fields instead of hidden defaults.* The first version filled a label without a
  row from defaults in the JS: an author who cleared "Previous" still saw "Previous" on the
  page, the defaults lived in two places (template and JS), and a missing label on a
  non-English site came out in English. Now the model marks labels required and the block
  has no fallbacks. `required` stops an author from saving an empty text in the panel (not
  reliably: see round 4 below), but it can't fill fields that never got one (blocks created before a field existed, or
  without a template default) and doesn't stop publishing, so the editor also shows the
  warning box on the block. On the site, a missing label leaves out what it would
  have filled: no `<label>` (the search input then takes the placeholder as `aria-label`),
  no empty message, and no Previous / Next link or retry button without text (an empty link
  is a nameless tab stop). The page size keeps its default in the JS: it's a setting
  checked against 1–30, not text.
- *The warning box and Preact:* the box is prepended to the block after Preact's first render;
  Preact only diffs the nodes it created, so the box survives re-renders (paging verified).
  It sits in the block's flow (pushes the content down) rather than floating over it: the
  editor's selection outline still wraps the whole block, and nothing is covered.
- *From a per-block helper to a page-wide check.* The first version,
  `warnMissingFields(block, values)`, was called by the block with the values it read from
  its rows. That only works for key-value blocks: other blocks have no field names in the
  markup (positions only), items and grouped or `classes` fields can't be read that way,
  and `readBlockConfig` changes names (`imageAlt` → `imagealt`). The stored content has
  none of those problems (verified below), so the check now reads that instead, for every
  component, from one place.
- *How the page-wide check works* (`scripts/authoring.js`):
  - **Which components:** every element with `data-aue-model` and `data-aue-resource`:
    `<body>` (page properties), sections, blocks, items, default content.
  - **Where the warnings go:** a block or section gets its own box; the page's go to the top
    of `<main>`; an item or default content is listed in its block's box (or its
    section's), named by its `data-aue-label` and numbered among its kind ("Card 2").
  - **Empty** means absent, blank, rich text without text (`<p></p>`, `<p><br></p>`,
    `&nbsp;`) or a list of empty values. `false` and `0` are answers, and rich text with
    only an image isn't empty.
  - **Conditions:** a field whose `condition` (JSON Logic) is false is hidden, so it isn't
    missing. A small evaluator covers `var`, `==`, `===`, `!=`, `!==`, `!`, `!!`,
    `<`…`>=`, `and`, `or`, `in`; an unknown operator counts as shown (better a warning
    too many than a gap missed).
  - **Timing:** `editor-support.js` may run before the blocks are decorated (the author adds
    it to the page, not our code), so the check waits until every section and block says
    `loaded`: a box added earlier would be decorated as a block row. It runs again after
    every change `editor-support.js` applies (the block or section was just replaced, so its
    box is gone). A newer run supersedes an older one still waiting for its fetch.
  - **Safety:** it never throws into the editor; if the content can't be read (login page,
    "too large", offline) it logs a warning and shows nothing.
- *Testing the check locally:* `drafts/required-check.html` mimics the editor page: editor
  instrumentation, the model script in the head (pointing to a fixture copy of the models
  with extra required fields, one with a `condition`), `editor-support.js` loaded by the
  page, and a small `fetch` stand-in that answers the `jcr:content.infinity.json` request
  from `drafts/required-check/content.json`. Verified: the six expected boxes (page,
  conditional section field, absent and `""` labels, unnamed section, `<p><br></p>` answer,
  missing card image, `&nbsp;` card text), no box where everything is filled or the
  condition hides the field, entries disappearing when the fixture is filled in, only the
  newer of two quick runs rendering, and the box returning on a replaced block. Fixture
  JSON in `drafts/` is excluded from ESLint (`.eslintignore`): the xwalk rules would lint
  the models copy without its definitions.
- *Universal Editor facts* (from the AEMCoder agent, checked against aem.live, Adobe's
  Universal Editor field-types and events references and the xwalk boilerplate source;
  **?** = not in those sources, to verify in the editor):
  - `required` is a properties-panel validator; it runs before the other checks, and
    `validation.customErrorMsg` replaces its message. It does **not** block *Publish →
    Preview / Live*: Adobe's list of the checks that run before publishing doesn't include
    it. Documented on text, number, multiselect and date-time fields. (Tested below: it
    blocks **saving** an empty value, on text and on rich text.)
  - A field added to a model later leaves **existing components empty**. The definition
    `template` is written once, when a component is created. A model field's `value` is the
    form's default: the editor writes it the first time the component is **saved from the
    panel** (any edit), together with `modelFields`. Until then it's absent: a new Accordion
    Item had no `classes_open`, while an item saved through the panel has
    `classes_open: false`, the model's `value` (verified below).
  - `data-aue-model` is on blocks, on each item of a container block and on sections
    (`section`). Its value is the definition's `template.model`, not necessarily the block
    name.
  - `<html>` gets the class `adobe-ue-edit` in Edit mode and `adobe-ue-preview` in Preview
    mode. `styles/authoring.css` hides the box in Preview mode (not "show only in Edit",
    so local drafts, which have neither class, still show it).
  - Events: `aue:content-details` fires when a component is loaded in the properties panel,
    with its content (and optionally its model), but only for the selected component.
    `aue:content-patch` carries only the changed property (`patch.name`, `patch.value`).
  - `editor-support.js` re-decorates the whole parent block when a container item changes,
    the section when a section changes, and reloads the page when it can't match the
    element or the response has no content.
  - **Boilerplate bug, fixed here:** `applyChanges` read `updates.length` without checking
    that `updates` exists, so a response without updates threw instead of reloading, and
    the canvas stayed stale. Now `updates?.length`. Worth reporting upstream
    (adobe-rnd/aem-boilerplate-xwalk).
  - The editor canvas page is served by the **author** instance, with the author's
    session: Adobe's "Authoring Governance" example (aem-boilerplate-xwalk PR #81, open)
    fetches `/libs/granite/security/currentuser.json` from the canvas and hooks its own
    editor-only script into `editor-support.js`. So reading a component's stored properties
    with `<path>.json` (Sling's default GET servlet, a GET, no CSRF token) should work. It's
    Sling behaviour, not a supported API, and fields never authored are simply absent.
  - Both left-over **?** items are answered below ("Verified in the editor, round 2"),
    except `condition`, which no model here uses yet.
- *Verified in the editor canvas (2026-12-06, page `/content/aem-eds-test/index`):*
  - **Three nested frames.** The editor app (`/ui#/…`) holds a shell frame (`/canvas/…`),
    which holds the page itself ("Editable app frame", `/content/aem-eds-test/index.html`).
    All three are on the author origin. Code run in the outer two builds wrong URLs
    (`location.pathname` is `/ui` there): a request then returns the editor's HTML with
    status 200, which is why the first try failed with `Unexpected token '<'`.
  - **Model script:** the head has `application/vnd.adobe.aue.model+json` →
    `/content/aem-eds-test.resource/component-models.json` (also component-definition and
    component-filters, and the `urn:adobe:aue:system:aemconnection` meta). That copy was
    current right after the push (20 required fields in `product-browser`).
  - **`window.hlx.codeBasePath`** is `/content/aem-eds-test.resource`: in the editor, code
    and the component JSON are served by the author under `<site>.resource`, so the
    fallback in `authoring.js` points at the same file.
  - `<html class="adobe-ue-edit">` in Edit mode, as documented.
  - **`data-aue-model`** is on `<body>` (`page-metadata`), every section (`section`),
    every block, every container item (`card`, `accordion-item`) and default content
    (`title`, with `data-aue-type="text"`).
  - **Stored content, one request:** `/content/aem-eds-test/index/jcr:content.infinity.json`
    returns the whole page (16.8 KB) with the author's session: page properties, then
    `root` → sections → blocks → items, nested as in the content tree. `.1.json` returns
    one level. The same paths are in `data-aue-resource` (`urn:aemconnection:<path>`).
  - **Property names are the model's field names, exactly:** `content_title`,
    `content_titleType`, `classes`, `classes_single`, `page-size`, … No `toClassName`,
    no positions, groups and suffixes kept apart. Types are kept (`page-size: 12`,
    `classes_single: true`). A field never authored is **absent** (the hero has no
    `imageAlt`).
  - Each node also stores its `model` id and, when saved through the editor, a
    `modelFields` snapshot (`"page-size@number"`, …). Nodes created from a template and
    never edited (the cards) have no `modelFields`, so the model JSON stays the reference.
  - Default content (`title`) has no `model` property in the JCR; its model comes from
    `data-aue-model` in the page.
- *Clearing a required field, tested in the editor (2026-12-06):* in the Product Browser's
  Pagination tab, every required field shows an asterisk. Clearing "Next link" and leaving
  the field turns it red with "Please fill out this field", and the tab title gets a
  warning icon (the tabs collapse into a menu). **The empty value is never saved:** the
  stored `next-label` stayed `"Next"`, the node's `jcr:lastModified` didn't change, and the
  canvas kept showing "Next". The editor keeps the invalid field in the panel (even after
  the canvas reloads) until it gets a value; typing "Next" back saved nothing either,
  because nothing had changed.
  - So an author can't *blank out* a required field through the panel. The risk is the
    opposite: they believe it's cleared while the old text stays on the page.
  - Empty required fields come from elsewhere: a required field added to a model after
    components exist, a component created without a template default for it, and content
    written by other routes (imports, APIs, copies). That's what the warning box and the
    generic check are for. They still treat `""`, whitespace, empty lists and empty
    richtext as missing, in case another route stores an empty value.
  - Publishing wasn't tested: with nothing changed, it would have tested nothing.
  - What the editor renders for a key-value field that is really empty: see round 2 below
    (no row).
- *Verified in the editor, round 2 (2026-12-06, same page, all changes undone afterwards):*
  - **Clearing an optional field deletes the property.** The panel sends
    `aue:content-patch` with `value: ""`; the property is then **absent** in the JCR, not
    stored as `""`. So "cleared" and "never filled" are the same state.
  - **What an empty field renders, by block shape:**
    - *key-value*: the row disappears (cleared `search-placeholder`, then typed it back),
      the same as on aem.page.
    - *grouped cell*: the element disappears. Clearing the Callout's Subtitle removed the
      whole `<h4>` from the cell; its `content_subtitleType` (`h4`) stayed stored but
      renders nothing. An empty grouped field leaves nothing to click in the canvas: it
      can only be refilled from the panel.
    - *one field per cell* (container items): the cell stays, empty. A new Accordion Item
      renders `<div></div><div></div><div>accordion-item</div>`, so positions don't move.
      The accordion then shows a `<details>` with an empty `<summary>` (an accessibility
      gap in that block until the Question is filled; the required box flags it).
  - **Where `data-aue-*` sits:** on the elements, not the cells. In a grouped cell each
    element carries its own: `<h2 data-aue-prop="content_title" …>`,
    `<p data-richtext-prop="content_text" …>` on every paragraph of the rich text, and
    `data-aue-prop="content_linkText"` on the `<a>`. The cell `<div>`s have none. In a cell
    holding one text field, the cell `<div>` itself has `data-aue-prop="title"`. Key-value
    rows have none at all. After `decorateRichtext()` (editor-support-rte.js) the canvas
    wraps the rich-text paragraphs in one `<div data-aue-prop="content_text"
    data-aue-type="richtext">`.
  - **Numbers** are stored typed (`page-size: 12`, a JCR Long) and render as plain digits
    (`<div>page-size</div><div>12</div>`).
  - **Booleans** with `value: false` are absent until the first panel save, then stored as
    `false` (see the `value` default above). Rendering of a plain boolean field inside a
    block is still untested: every boolean here is a `classes_…` option.
  - **The required panel check also runs on selection:** selecting the new Accordion Item
    showed both empty required fields in red ("Please fill out this field") before anything
    was typed. So the panel and the box agree on what's missing.
  - **The page-wide check re-runs after every applied change:** filling the new item's
    Question shrank its box from "Accordion Item 3 › Question, Accordion Item 3 › Answer"
    to "Accordion Item 3 › Answer"; deleting the item (`aue:content-remove`) removed the
    box. Clicking the box keeps the block selected.
  - **Selection is lost after a block re-renders:** after a panel edit, `editor-support.js`
    replaces the block element, and the panel shows "No component selected". Keys typed
    then go to the editor's own keyboard shortcuts (one opened the page in a new tab). Select
    the component again before the next edit.
- *`condition`* (on a model field): a [JSON Logic](https://jsonlogic.com) rule on the
  component's other values, e.g. `{ "===": [{ "var": "variant" }, "link"] }`. The panel
  shows the field only while the rule is true (like `{variant === 'link' && <Field/>}` in
  React, declared instead of coded). A required field hidden by its condition is not
  missing, so a generic check has to evaluate conditions first. No model here uses one yet.
- *Adobe's guidance* (the `ue-component-model` skill): `"key-value": true` "only for
  configuration-style blocks, never for content", and prefer block options (`classes`) to
  key-value rows. The Product Browser's labels are interface strings, configuration of the
  UI rather than page content, so key-value fits; a block's real content still belongs in
  grouped cells.
- *Adobe's agent skills:* Adobe publishes official skills at
  [adobe/skills](https://github.com/adobe/skills) (marketplace `adobe-skills`). Installed
  user-wide for Claude Code: `aem-edge-delivery-services` (`ue-component-model`,
  `content-modeling`, `building-blocks`, `testing-blocks`, `code-review`,
  `content-driven-development`, `aem-cli`, …), `aem-eds-content-ops` (accessibility,
  Core Web Vitals, performance budget, structured data, …), `aem-forms-edge-delivery-services`,
  `aem-eds-personalization` (Document Authoring sites only) and `aem-project-management`
  (its hooks only touch `project-guides/*-GUIDE.md`). They assume a pull-request workflow;
  this repository's "straight to `main`" rule still applies.
- *Limits accepted:* one Product Browser per page drives the URL (two would share the same
  parameters); two code styles in one repo; ~9 KB more on pages with the block, so keep it
  out of the first section.

- *Verified in the editor, round 3 (2026-12-06), with the Field Lab block:*
  - **Publishing isn't blocked by an empty required field:** Publish → Preview went
    through with the Note in red, and aem.page got the empty row. The dialog preselects
    **Live**: pick Preview deliberately.
  - **Preview mode** sets `adobe-ue-preview`; the warning box stays in the DOM with
    `display: none`.
  - **`condition`:** hidden fields aren't flagged (no asterisk, no red); shown and empty,
    they're red at once, and the page-wide box lists them too. **Hiding doesn't clear:** a
    note typed in Advanced mode stays stored and still renders after switching to Basic.
  - **Rendering:** a select renders its value (not its label); a multiselect, with
    multi-field on, a `<ul>` of values; a boolean `true` / `false` / empty when never set;
    a number its digits (`0` too); a date ISO 8601 at midnight UTC. These cells have no
    `data-aue-prop`: they're edited in the panel only.
  - **Block class = template `name`:** a second definition (`field-lab-alias`) with the
    same name renders `class="field-lab"`; its id only shows as `data-aue-component`.
  - **Empty fields of a container block's own model** keep their rows (empty cells), so
    item rows always follow at the same position.
  - **Selecting the `""` option** (Basic) deletes the property, like clearing a text field.
  - The Product Browser on aem.page: 22 key-value rows (page size + 21 labels), none for
    the tabs.
  - Full details: [Universal Editor reference](universal-editor-reference.md).

- *Verified in the editor, round 4 (2026-12-06), `required` per field type (Field Lab's
  Required Types A and B):*
  - **Refused when emptied:** text, rich text, number ("Please enter a number"), link
    (`aem-content`). A select can't be emptied once set (no empty option). A required
    **boolean must be on**: "This is a mandatory switch", off is refused.
  - **Saved when emptied:** image (`reference`, red "at least one item" but the property is
    deleted), multiselect and multi-field container (asterisk only, no red).
  - **The bypass:** a refused empty value stays in the panel's form and is saved with the
    next change to another field of the same component (count, boolean and title all went
    this way); the panel then shows the old value, no red. The page-wide box caught it.
  - **The content tree shows no warnings** for empty required fields: only the panel does,
    for the selected component.
  - **Storage and rendering:** an image stores its DAM path and renders a Dynamic Media
    `<picture>`; a link renders `<a>` with `linkText` (or the URL); a multi-field container
    is stored as child nodes (`entries/item0`) and renders a `<ul>`, each `<li>` editable on
    the canvas. One quirk: the link `https://www.aem.live/` rendered as the site's home page.
  - **Events:** `detail.request.patch` (JSON Patch ops) is what was sent; `detail.patch` can
    show a stale value.
  - **Gaps in our check, fixed:** it missed a required boolean set to `false` and a
    multi-field whose entries are all empty. Now a required boolean must be `true`, and a
    stored node counts as empty when all its own values are; `drafts/required-check.html`
    has both cases.

- *Verified in the editor, round 5 (2026-12-06), Field Types C, D and E plus aem.page:*
  - **Dates with a time and times are strings without a timezone** (`2026-12-06T09:30:00`,
    `14:30:00`), unlike date-only fields (JCR Date, midnight UTC).
  - **Textarea** loses its line breaks in the markup (collapsed to spaces) and escapes HTML;
    **checkbox-group** renders a `<ul>` of values, **radio-group** its value.
  - **Validation** (`regExp`, length, number range, custom messages) works in the panel,
    but like `required` a refused value slips through with the next edit, and **editing on
    the canvas skips every check**: emptying a required Title inline was saved.
  - **`readOnly`** blocks typing; a field's `value` default is written when the panel opens
    the component.
  - **Undo after delete** re-creates the component with its values, as a new node.
  - **aem.page vs editor:** images become `./media_<hash>` files with the alt text; the
    aem.live link rewrite is editor-only; a PDF reference publishes a `/content/dam/…` link
    that 404s.
  - Untested: `aem-tag` (no tags on the instance), multi-field off (site-wide switch).

**Open**
- Nothing open from this module's editor checks (the reference's section 10 lists ideas). Ideas for later rounds are in the
  [Universal Editor reference](universal-editor-reference.md), section 10 (date with time,
  checkbox/radio groups, validation rules, …): add them to the Field Lab.
- To inspect the canvas yourself: open the devtools console, switch its context to the
  innermost frame (`/content/…`, not `/ui` or `/canvas`), and run:

  ```js
  ({
    modelScript: document.querySelector('script[type="application/vnd.adobe.aue.model+json"]')?.src,
    codeBasePath: window.hlx?.codeBasePath,
    htmlClass: document.documentElement.className,
    blockAttrs: { ...document.querySelector('.product-browser')?.dataset },
    stored: await fetch(document.querySelector('.product-browser[data-aue-resource]')
      .dataset.aueResource.replace(/^urn:aemconnection:/, '') + '.json').then((r) => r.status === 200 ? r.json() : r.status),
    rawRows: new DOMParser().parseFromString(await (await fetch(location.href)).text(), 'text/html')
      .querySelector('.product-browser')?.children.length,
  })
  ```

- ~~Check the page-wide required-field check in the real editor~~: done (round 2 above).
  No box on `/content/aem-eds-test/index` as it stands; a new Accordion Item gets one at
  once, it shrinks as fields are filled and goes when the item is deleted.

**Practice exercise: products per page in the URL**

Add a **Products per page** select to the Product Browser's toolbar, kept in the URL as
`?limit=`. The authored "Products per page" setting becomes its default.
- The value is a signal in `createStore()`; the select's label is authorable and required,
  with a default in the definition template.
- Invalid values (`?limit=0`, `999`, `abc`) are corrected with `replaceState`. Changing the
  limit goes back to page 1. Decide between push and replace for the change itself.
- In the editor the state stays in memory, as for the other filters.

Done when:
- Back returns to the previous limit, and a copied URL opens the same page of results.
- `?limit=999` is corrected without adding a history entry.
- Changing the limit while a slow request runs never shows the old results.
- Emptying the label in the editor makes the required-field check list it.

Hint: decide what `?page=5&limit=30` should do when there are only two pages.

## Module 6: Detail pages

**Goal:** list → detail navigation, one template page that renders different items.

### Two ways to make a page per product

| | Template page (step 1) | JSON2HTML (step 2) |
|---|---|---|
| URL | `/products/product?id=12` | `/products/12` (one URL per product) |
| Where the HTML is made | in the browser: the block fetches the product | at preview time: a Mustache template turns the API's JSON into a page |
| What a crawler sees | the template page's HTML; the product arrives by JavaScript | the product's own text, title and description in the HTML |
| Authoring | one layout page in the Universal Editor, `/fragments/product-page`: labels, messages, the back link | the same layout page; the Mustache template in the repo carries only product data |
| Needs | nothing beyond the block | the configuration service (not `fstab.yaml`) and an admin token to set the overlay |

They combine rather than compete: the same `Product({ product, labels })` component draws the
product from a fetch (step 1) and from the rows JSON2HTML writes (step 2). JSON2HTML supersedes `?id=` for public pages;
the template page stays useful in the editor and for previews.

React analogy: the template page is a client-rendered route (`/product/:id` with a
`useEffect` fetch); JSON2HTML is static generation (`getStaticPaths` + `getStaticProps`),
except EDS generates on preview, not at build.

### Built (step 1)

- **Product Detail** block (`blocks/product-detail/`): reads the product id from a fixed
  "Product id" setting or the page URL (`?id=12`), fetches
  `dummyjson.com/products/{id}?select=…` and renders a gallery (image buttons with
  `aria-pressed`), the title as the page's `h1`, brand · category, price, rating, stock,
  description and a details list (SKU, warranty, shipping, returns). The main image opens
  full screen. Templates in htm without Preact (see "htm without Preact" below).
  - Model: key-value. Settings tab (Product id, optional, minimum 1), Messages and Labels tabs
    (all required, defaults in the template). No label falls back to text in the code: a
    missing label leaves its element out (no image buttons without "Image button", no retry
    button without "Retry button").
  - States in `data-state`: `loading` (skeleton), `loaded`, `not-found` (no id, a non-numeric
    id, or DummyJSON's 404) and `error` (network, timeout, 5xx, with retry). The fetch is not
    awaited in `decorate()`, as in module 4.
  - Outside the editor it sets `document.title`, the meta description and a canonical with
    `?id=`; a not-found product adds `<meta name="robots" content="noindex">`.
  - In the editor, with no id in the URL, it previews product 1 and shows a note saying so
    (hidden in the editor's preview mode). The head is never changed in the editor.
- **Product List** and **Product Browser** get an optional **Detail page** setting
  (`aem-content`). When set, each product title links to it with `?id=`; the link is
  stretched over the whole card with `::after` (one link and one tab stop per card) and the
  focus ring is drawn on the card with `:has(:focus-visible)`. Same-origin links stay
  relative, so they work on localhost, aem.page, aem.live and in the editor. Step 2 adds a
  site-wide **product pages folder** (Metadata sheet) that wins on the site (`/products/12`);
  see its checklist.
- The back link ("← All products") is **default content**, not a block label: authors edit
  it like any link and can point it anywhere. Since the template layout (below) it lives on
  `/fragments/product-page` with the labels.
- Test pages: `drafts/product-detail.html` (try `?id=12`, `?id=1`, no id, `?id=99999`,
  `?id=abc`), `drafts/product-detail-edge.html` (fixed id beats `?id=`, labels left out), and
  the `detail-page` row in `drafts/product-list.html` and `drafts/product-browser.html`.
- AEM pages: `/content/aem-eds-test/products` (for the Product Browser) and
  `/content/aem-eds-test/products/product` (the `?id=` page), created from the `page` template
  that the home page uses. Since the template layout, `/products/product` has no content of
  its own and `/content/aem-eds-test/fragments/product-page` holds the back link and labels.

### Findings

- **Don't noindex the template page.** All products share one document, so a page-level
  `robots: noindex` would hide every `?id=` URL. The block marks noindex only when the product
  is missing, and only in the browser.
- **SEO limits of the template page**, and the reason for step 2: the HTML a crawler fetches
  is the same for every id (title "Product", no description), and an unknown id answers
  `200` with a "not found" message (a soft 404). Google renders JavaScript and usually sees
  the title, canonical and noindex set by the block; other crawlers and AI agents often don't.
- **The product image is the LCP element**, so it gets `fetchpriority="high"` and no lazy
  loading, and its box is square before the image arrives (no layout shift). The
  `preconnect` to `dummyjson.com` and `cdn.dummyjson.com` saves a connection setup on the
  critical path, if its mode matches the request: `fetch()` to another origin uses a CORS
  connection (`crossorigin` on the hint), a plain `<img>` one without it. The first version
  had them the wrong way round, so both hints opened connections nothing used.
- **Ids from the URL are untrusted:** only 1–9 digits pass (`/^\d{1,9}$/`), and the response
  must carry the same id. DummyJSON answers an unknown id with `404` and
  `{"message":"Product with id 'x' not found"}`, which is the not-found state, not an error.
- **Creating pages without the wizard:** the Sites console's Create Page wizard posts to
  `/bin/wcmcommand` with `cmd=createPage`, `parentPath`, `label`, `title` and `template`
  (`/libs/core/franklin/templates/page`). The same request from the author's own session,
  with a CSRF token from `/libs/granite/csrf/token.json`, creates the page.

### Page templates: which blocks a page allows

AEM's editable templates (structure, policies, locked components) don't exist in EDS. What the
Universal Editor offers in its Add menu comes from **filters** (`component-filters.json`),
and those are global: `main` lists the section types, `section` the blocks, container blocks
their items. Built here: a per-page-type restriction on top of them.

- **"Page template"** select in page properties (`template`): *CMS Page* (`cms-page`, the
  default) or *Product Page* (`product-page`). It renders as `<meta name="template">`, so
  `aem.js` adds it as a class on `<body>`.
- **Two section filters** in `models/_section.json`: `section` (CMS pages: every block except
  Product Detail) and `product-page-section` (text, title, image, button, Product Detail).
- **`scripts/template-filters.js`** (editor only, run from `editor-support.js` on load and
  after each applied change): on a product page it swaps each section's
  `data-aue-filter="section"` to `product-page-section`.
- **Three page models with one field list.** The editor picks the page-properties model from
  the template value: `<template>-metadata`. A page set to `product-page` is rendered with
  `data-aue-model="product-page-metadata"`, so `page-metadata`, `cms-page-metadata` and
  `product-page-metadata` all exist, sharing `models/_page.json#/fields` through a
  `"..."` reference (merge-json-cli resolves references inside a model's `fields` too).
  Without that model, switching the template would leave the page with no properties.

Verified in the editor ✅ (`/content/aem-eds-test/products/product`):
- Opening page properties on a new page stores the default: `template: cms-page`.
- On a CMS page the Add menu has 14 entries (4 default content, 10 blocks), no Product Detail.
- Switching to Product Page reloads the canvas: the meta, the body class `product-page`,
  `data-aue-model="product-page-metadata"` on `<body>` and the panel still shows every field.
- On the product page the Add menu has exactly 5 entries: Text, Title, Image, Button,
  Product Detail. **The editor reads `data-aue-filter` from the live DOM**, so a value set by
  editor-only code is honoured.
- It survives edits: after adding a block and editing a button (sections re-rendered), the
  filter is still `product-page-section` and the menu still has 5 entries.

Limits: guidance, not enforcement. A block added before the template changed, a copied page
or an import still renders. Adobe's "Authoring Governance" example
(adobe-rnd/aem-boilerplate-xwalk#81) uses the same attribute trick to restrict editing by
path and user group (an empty filter, `data-aue-*` removed from what a user may not edit).

| AEM | EDS + Universal Editor |
|---|---|
| Template policy: allowed components | Filters, global by default |
| Policies per template | `data-aue-filter` swapped per page type in editor-only code |
| Locked structure | Remove `data-aue-*` attributes (example PR #81) |
| Page properties per template | `<template>-metadata` models |
| Initial content | A block definition's `template` defaults; whole-page initial content not checked |
| Template structure | A layout page per template (`scripts/template-layout.js`, below) |

### Template layout: one authored page around every product page

Step 2's generated pages (`/products/12`) carry only product data, yet every label must stay
authorable. Options weighed:

| Option | Labels and layout live on | Verdict |
|---|---|---|
| A. Labels only, read from the `?id=` page | `/products/product` | The back link would move into the Mustache template (developer-owned) |
| A+. The whole `?id=` page as the layout | `/products/product` | Works, but a real product URL doubles as the template, under the overlay's `/products/` path |
| B. Labels only, on a fragment page | `/fragments/product-labels` | Same limits as A |
| **B+. A layout page under `/fragments/`** | `/fragments/product-page` | **Built**: a page that is only a template, outside `/products/`, and the home for future templates |
| Placeholders spreadsheet | `/placeholders.json` | Later, for strings shared across blocks or languages; edited in AEM's sheet editor, not the Universal Editor |
| Labels in the Mustache template | the repo | Not authorable; a label change means re-previewing every product |

Built:
- **`TEMPLATES` in `scripts/scripts.js`**: one config per template value, read with
  `getTemplate()`. `product-page` has `layout: '/fragments/product-page'` and the editor
  filters (`template-filters.js` reads them from here). First a module of its own
  (`scripts/templates.js`); moved into `scripts.js` after measuring (see below).
- **`applyTemplateLayout()` in `scripts/scripts.js`**, run in `loadEager()` before
  `decorateMain()`: on a page whose template has a layout (and that isn't the layout itself),
  it requests `<layout>.plain.html` and imports **`scripts/template-layout.js`** at the same
  time; that module puts the layout in front of the page's content. Other pages load neither.
  - **Slots:** a block on the page fills the layout's block of the same name. Its rows are
    appended, so with `readBlockConfig()` a page row wins over the layout row of the same name.
    That is where JSON2HTML's product rows meet the authored labels.
  - Everything else on the page follows the layout; empty sections are dropped.
  - If the layout can't be loaded, the page shows its own content (and a console warning).
  - Eager on purpose: layout and content are decorated and shown together, no layout shift.
    The cost: one round trip before the page shows (three before the fix in "Cost of the
    layout, measured").
- **In the editor** the layout shows read-only: a page's `.plain.html` carries no
  `data-aue-*` attributes, so nothing in it can be selected. A note at the top (hidden in the
  editor's preview mode, styled in `styles/authoring.css`) says where it is edited. The page's
  own sections stay after it, unmerged and editable, with the Product Page filter.
  `editor-support.js` re-applies the layout when the editor re-renders the whole `main`.
- **Authored:** `/content/aem-eds-test/fragments/product-page` (a copy of the old template page,
  `template=product-page`, so its Add menu is the product page's), under a new `fragments`
  page. `/products/product` keeps `template=product-page` and no content.
- Test pages: `drafts/template-layout.html?id=12` (a page with no content of its own) and
  `drafts/template-layout-slot.html` (its Product Detail rows fill the layout's block: product 7,
  a "Specifications (from the page)" heading; its own section follows the layout).

Verified ✅:
- Locally: both drafts as described; `/fragments/product-page` itself is not wrapped (one
  section, not found + noindex without an id); `drafts/product-detail.html`, which has no
  template, is unchanged.
- Editor, `/products/product`: note, then the layout (product 1 preview), then the page's own
  empty section, the only instrumented one, with `data-aue-filter="product-page-section"`.
- aem.page `/products/product?id=12`: back link, product, labels, one section, body class
  `product-page`, no note.
- **One publish updates every product page:** a label changed on the layout page and published
  to Preview showed on `/products/product?id=5` with no other page touched (then reverted).
  aem.page serves `.plain.html` with `cache-control: max-age=60`, so a browser that fetched the
  layout in the last minute shows the old text until then.

Crawlers that don't run JavaScript would see `/fragments/product-page` as an empty Product
Detail block (the block's noindex is client-side). Closed in step 2: the site config sends
`x-robots-tag: noindex` on `/fragments/**` and the index excludes it (discoverability config).

AEM to EDS, for reusable content:

| AEM | EDS |
|---|---|
| Editable template structure | A layout page (this section) |
| Experience Fragment | A page under `/fragments/` and the Fragment block (rendered in the browser) |
| Content Fragment as a page | The [Content Fragment overlay](https://www.aem.live/developer/content-fragment-overlay): JSON2HTML renders the fragment's JSON at preview, same overlay as step 2 |
| Content Fragment inside a page | A block fetching a GraphQL persisted query (adobe-rnd/aem-boilerplate-xwalk#76, open example PR); content not in the HTML crawlers fetch |
| i18n dictionary | Placeholders spreadsheet (`fetchPlaceholders` now lives in the block collection) |

### Cost of the layout, measured

Lighthouse (12.8, mobile, 5 runs each, Edge's Chromium headless) on two aem.page URLs with the
same content: `/fragments/product-page?id=12` (the layout page itself, no layout fetch) and
`/products/product?id=12` (fetches the layout).

| | No layout fetch | With layout fetch |
|---|---|---|
| Median score | 93 | 98 |
| Median LCP | 3.19 s | 2.45 s |
| Median FCP | 0.85 s | 0.86 s |

- **No measurable penalty, and that's misleading.** Both URLs jump between ~2.45 s and
  ~3.19 s LCP from run to run (the DummyJSON chain); runs in the same mode match (2.46 vs
  2.44, 3.19 vs 3.19). The better median of the layout page is noise.
- **Why Lighthouse can't see it:** the mobile score is a simulation (Lantern) on a graph of
  which script *started* each request. `product-detail.js` is started by `aem.js`, so the
  simulation doesn't know it waited for an awaited `fetch()` or for module imports.
- **What visitors paid before the fix** (the unthrottled request timeline): every step
  waited for the one before, `scripts.js → template-layout.js → templates.js → product-page.plain.html →
  product-detail.js`. Each step took 22–30 ms with aem.page's cache warm and ~130 ms cold.
  On a phone (~100–150 ms per round trip) that was ~0.3–0.45 s on FCP and LCP for product
  pages, and ~0.2–0.3 s on **every** page: the two modules were static imports of
  `scripts.js`, and the body stays hidden until its code runs. Field data (CrUX, aem.live
  RUM) would show it; the lab score doesn't.
- For scale: at an LCP of 2.45 s, each 150 ms costs ~0.7 points (LCP weighs 25%, mobile
  curve with p10 2.5 s and median 4 s).

**The fix (built):** the template map and `applyTemplateLayout()` moved into `scripts.js`,
and `template-layout.js` is imported dynamically, only on template pages, in the same moment
the layout is requested. Measured on aem.page afterwards (Lighthouse request timelines):

| | Before | After |
|---|---|---|
| Product page | `scripts.js → template-layout.js → templates.js → .plain.html → product-detail.js` | `scripts.js → (template-layout.js ∥ .plain.html) → product-detail.js` |
| Waits after `scripts.js`, before the block's code | 3 round trips (70 ms, warm cache) | 1 round trip (18 ms, warm cache) |
| Home page | `scripts.js → template-layout.js → templates.js` | `scripts.js` only (score 100) |

Lighthouse's own graph confirms the blind spot: it puts `template-layout.js` and
`product-detail.js` side by side under `scripts.js` and doesn't list the `.plain.html` at
all, so the lab score (94–97 after, 93–98 before) moves within its noise either way. The
one round trip left is the price of composing in the browser. Product pages also wait for
`product-detail.js → htm-dom.min.js` (0.8 KB), the htm rewrite's own request.

- **Rule from this:** in EDS every static import of `scripts.js` (and of a block in the first
  section) is a request in a row before the page shows. Code only some pages need goes behind
  a dynamic `import()`, started together with the data it works on.
- React analogy: `React.lazy` for the code plus "render as you fetch" (start the data request
  when the route starts, not when the component mounts). Where it breaks: EDS has no bundler
  to hoist or preload chunks, so the parallel start is written by hand.

### htm without Preact, and the full-screen view

Product Detail renders once and then changes a few properties (selected image, states), so
it uses htm's templates without Preact's virtual DOM:
- **`scripts/vendor/htm-dom.min.js`** (1.3 KB, 0.8 KB gzipped): `htm/mini` bound to a 15-line
  `h()` that builds real DOM elements. Source and notes in `tools/build/htm-dom-entry.js`,
  built by `npm run build:vendor:htm`. `` html`<p>${x}</p>` `` returns an element, several
  roots return an array, `<${Gallery} …/>` calls `Gallery(props)`, `onClick=${fn}` becomes a
  listener, and `null`/`false` leave an attribute or child out.
- **Use `htm/mini`, or `this[0] = 3` in `h()`.** The full htm build caches templates without
  interpolations and returns the same object each time: fine for a virtual DOM, wrong for real
  elements (verified: two calls of a skeleton template returned the same node).
- Interpolations are text or attribute values, never parsed as HTML (verified with
  `<img onerror>`). Attribute values are not checked, so URLs from data still are
  (`isHttpsUrl`).
- **The block** (`blocks/product-detail/product-detail.js`): components `Skeleton`, `Product`,
  `Gallery`, `Lightbox`, `Meta`, `Specs`. The selected image is a variable, and `select()`
  updates the main `src`, `aria-pressed` and the zoom label. One click listener on the
  thumbnail group finds the button's position.
- **One more request on the LCP path:** `product-detail.js → htm-dom.min.js`, same origin,
  0.8 KB. Preact would be the same request at 9.1 KB.
- React analogy: `h()` is `React.createElement` and htm is JSX without a compiler. Where it
  breaks: `h()` returns real elements, there is no re-render or diffing. A change after the
  first render is done by hand on a kept element, like writing through a `ref` in React.

**Full-screen view:** the main image is a `<button>` (a clickable `<img>` has no keyboard
access and no name) that opens a native `<dialog>` with `showModal()`.
- Two required labels: **Full-screen button** (`zoom-label`, "Open image {index} of {count}
  full screen") and **Close full screen** (`close-label`). Without either, the image is a plain
  image, like the other labels. The dialog's name is the product title.
- Off in the editor: a modal over the canvas would only get in the way.
- The large image is loaded when the view opens. DummyJSON has one size per image; step 2's
  media bus images can ask for a larger rendition.
- CSS: full screen on mobile, a box 32 px from the edges with a dimmed `::backdrop` from
  600 px. The image fills the box (`object-fit: contain`), so clicks around it land on the
  image, not the dialog. `html:has(… dialog[open]) { overflow: hidden }` stops the page
  behind from scrolling.

What the browser does for a modal dialog (verified locally and on aem.page in Chromium, except
where marked "spec"):
- **Top layer:** `showModal()` renders the dialog above everything, whatever the block's
  `overflow: hidden` or `z-index`. No portal to `<body>` as in React.
- **The rest of the page is inert:** not clickable, not focusable, and hidden from screen
  readers (spec; clicks and focus verified). A click outside the box targets the `<dialog>` itself (the `::backdrop` belongs to
  it), which is how the backdrop click closes it (`event.target === dialog`).
- **Focus moves in:** to the first focusable element, the Close button. Tab stays inside.
- **Esc closes it** (a `cancel` event, then `close`); Android's back gesture too (spec).
- **Focus goes back** to the element focused before it opened: the image button.
  A synthetic `button.click()` from script doesn't focus the button, so nothing is restored.
- `dialog.open` and `:modal` give the state; `close()` hides it again.
- Not done by the browser: closing on a backdrop click (`closedby="any"` isn't in every
  browser yet), blocking page scroll, and loading the large image.

Hydration, investigated for step 2 (Preact 11.3 source and a browser spike):
- **htm has no hydration**: it only turns a template into `h()` calls. Hydration is Preact's
  `hydrate()`, which attaches to existing DOM: it reuses elements by tag in order, attaches
  event handlers, fixes text, and **doesn't set attributes**.
- **JSON2HTML can't send the DOM `hydrate()` needs.** It is ingested as BYOM, which removes
  extra elements, attributes and styles: only sections, block tables and semantic content
  (headings, paragraphs, lists, pictures, links) survive, never classes, buttons or
  `aria-*`.
- Spike results: `hydrate()` over the same elements without classes kept the `img` and `h1`
  and made the button work, but added no class. Over the real key/value rows: no classes, and
  the extra rows stayed. A first `render()` into a filled container reuses elements by tag
  and does set attributes, but also leaves extra rows at the top level.
- **What fits instead:** the server sends the content, the block draws the UI. The Mustache
  template writes the product as semantic content (an `h1`, a paragraph, pictures, a list of
  specs), so crawlers read it without JavaScript and EDS copies the images to its own media
  storage (same origin, `srcset`). `decorate()` reads it by element type into the same
  `product` object the API gives, empties the block, and renders with htm.

### Verified in the editor and on aem.page

- [x] Product Detail is in the product page's Add menu (and only there); a new block gets
  the template's labels and no warning box.
- [x] With no id, the canvas previews product 1 with the editor note; the head is untouched
  (title stays "Product", no robots meta).
- [x] Detail page (`aem-content`): typing the path works. In the editor the row is
  `<a href="/content/aem-eds-test/products/product.html">…</a>` and the cards link to
  `/content/…/product.html?id=1` (right on the author). On aem.page the href is mapped to
  `/products/product`; the link text keeps the `/content/…` path, unused by the block.
- [x] Preview (aem.page) of `/products` and `/products/product`: 12 card links to
  `/products/product?id=…`; clicking card 2 opens "Eyeshadow Palette with Mirror" with title,
  canonical `?id=2`, back link `/products`, body class `product-page`, no editor note;
  `?id=99999` and no id → not found + noindex. The template page's delivered HTML is the
  predicted key-value table after a `<p><a href="/products">` back link.
- [x] Full-screen view (after the htm rewrite): the two labels show in the Labels tab,
  required and filled; the canvas loads `htm-dom.min.js`, has no full-screen button (editor)
  and no required-field warning. On aem.page `/products/product?id=12`: thumbnail 3, then the
  image opens image 3 full screen with focus on Close; Esc closes it and focus returns to
  "Open image 3 of 3 full screen". No console errors.
- [x] Layout fix: locally, a template page requests `template-layout.js` and the layout at
  the same moment; a page without a template and the layout page itself load neither; the
  slot draft still merges. In the editor, `/products/product` shows the note, the read-only
  layout and its own section with `product-page-section`. On aem.page the chains in "Cost of
  the layout, measured".
- [x] Layout failure paths ✅ (2026-12-07, locally, each with a one-line temporary change,
  reverted): layout path pointing at a missing page → `.plain.html` 404, the page shows its
  own content (`/drafts/product-index-generated`: all 194 links, body shown) and warns
  "Template layout … could not be loaded"; import of a missing `template-layout.js` →
  `/drafts/product-generated` still renders the product from its rows, without the layout's
  back link, and warns "Template layout code could not be loaded". No blank page either way.
- [x] Editor re-render of `main` ✅ (2026-12-07): on `/products/product` in UE, adding a
  section to Main makes the editor replace the whole `main` (a marker set on the old one was
  gone); the new one again had the layout note and the layout, then the page's own sections.
  Deleting the test section re-rendered it once more, same result; the page is back to its
  one section (author only, nothing published).
- [x] PageSpeed Insights ✅ (2026-12-07, mobile, from pagespeed.web.dev; the keyless API had
  answered 429):

  | URL | Perf. | A11y | Best pr. | SEO | LCP | CLS |
  |---|---|---|---|---|---|---|
  | aem.live `/products/12` | 100 | 100 | 100 | 69 | 0.9 s | 0 |
  | aem.live `/all-products` | 100 | 100 | 100 | 69 | 0.8 s | 0 |
  | aem.page `/products/product?id=12` | 100 | 100 | 100 | 69 | 0.6 s | 0.008 |

  SEO 69 is one audit, "Page is blocked from indexing": `*.aem.page` and `*.aem.live` always
  send `x-robots-tag: noindex, nofollow`. On a production domain it would pass. Flagged
  insights (no score impact): render-blocking `styles.css`, the request chain to the layout
  fragment, unminified JS (EDS ships source as is).

Practical notes:
- Open the editor through the author host,
  `https://author-…/ui#/@<org>/aem/universal-editor/canvas/<host>/<page>.html`. The
  `experience.adobe.com/#/@<org>/aem/editor/canvas/…` form showed a blocked canvas and
  "Couldn't connect to the page" while signed in.
- New components are appended at the end of the selected container. The content tree
  reorders by drag and drop only (no move up/down), so add in the order you need.

### Step 2: JSON2HTML (live)

Needs the configuration service (the overlay is not supported with `fstab.yaml`). ✅ Done on
2026-12-07: the site turned out to be in API mode since onboarding; the settings still in the
repo moved to the site config and `fstab.yaml`, `xwalk.json`, `helix-query.yaml`,
`helix-sitemap.yaml` and `tools/sidekick/config.json` are deleted, each verified (all in the
[Configuration service reference](configuration-service.md)).

How it works: an **overlay** content source (`https://json2html.adobeaem.workers.dev/<org>/<site>/<branch>`)
is asked first on every preview; for `/products/{id}` the worker fetches
`dummyjson.com/products/{id}`, renders the Mustache template `json2html/product.html` (in the
repo, not `/templates/`, a name close to the authored templates) and hands the HTML to preview,
which ingests it as BYOM. Every other path gets a 404 from the worker and comes from AEM as
before. The rollout, step by step with its checks, is in the configuration reference
(section 9, "The JSON2HTML overlay").

Built (commit `2ad45ff`):
- **The page the template writes:** `<title>` and meta description from the product,
  `<meta name="template" content="product-page">` (so the layout `/fragments/product-page` wraps
  it in the browser), and one Product Detail block:
  - first row, one cell: the pictures, the `h1` title, the description paragraph: what a
    crawler reads without JavaScript;
  - then two-cell rows `Brand`, `Category`, `Price`, `Rating`, `Availability`, `SKU`,
    `Warranty`, `Shipping`, `Returns` with the values.
- **The block reads it back** (`readProduct()`): the one-cell row with an `h1` is found by
  element type, the data rows by name (`readBlockConfig()`, so `SKU` → `sku`), into the same
  object the API returns; then the same `Product()` view renders it. No skeleton, no fetch, no
  preconnect, and the head is left alone (the server wrote it). Data row names are kept out of
  the labels, so they don't collide with the layout's label rows in the merged block.
- Images: generated pages have media bus pictures (same origin), so the gallery asks for
  renditions: 750 px for the main image, 160 px thumbnails, 2000 px in the full-screen view
  (`rendition()`; DummyJSON URLs stay as they are).
- Test page: `drafts/product-generated.html` (product 12 as the template would write it).
  Verified locally ✅: state `loaded` from the page's rows, layout back link and labels
  applied, 3 thumbnails and full screen, no request to the DummyJSON API, no canonical or
  robots added; `/products/product?id=12` and `?id=99999` behave as before.

Design choices:
- **Data as named rows, not a list of "Label: value" lines.** The rows are generated, never
  authored, so the content-modeling rule against key/value for displayed content (it's about
  authors) bends here; what stays true to it is that the block finds fields by name, never by
  position, and a crawler still reads "Price 2499.99", "SKU FUR-ANN-ANN-012". Parsing English
  labels out of list items would tie the block to the template's wording.
- **Labels stay authored** on the layout page; the template carries none, so a label change
  needs no re-preview of the products.
- **Why not hydration:** see "Hydration, investigated" above: BYOM strips what `hydrate()`
  would need, so the server sends content and the block draws the UI.

Verified on aem.page ✅ (2026-12-07, details in the configuration reference, section 9):
`/products/12` previewed through the admin API comes from the worker; its HTML carries the
product without JavaScript, EDS adds a canonical and `og:image`, the images are media bus
copies; in the browser the layout wraps it, nothing is fetched from dummyjson.com and the main
image is the LCP. `/`, `/products` and `/products/product` still come from AEM. The content bus
kept its ID.

Not done yet:
- [x] Preview the other 193 products ✅ (2026-12-07): one `POST /preview/…/products/{id}` per
      id from the signed-in admin tab, 3 at a time: 193 × 200 from the worker in 83 s, no 429s
      or retries. All 194 `/products/{id}` answer 200 on aem.page. Spot checks: 16 (no brand:
      "groceries" only), 1 (one image: no thumbnail row, full screen "1 of 1"), 194
      (apostrophe in the title escaped correctly), no dummyjson.com requests, no errors.
      DummyJSON products: 92 of 194 have no brand, 78 have one image.
- [x] Point the Product List and Product Browser cards at `/products/{id}` ✅ (2026-12-07),
      with the target authorable (first version; the folder later moved to the Metadata
      sheet, see the model review below): a new **Product pages folder** field (`aem-content`,
      `product-folder` row) next to **Detail page**. Both blocks share
      `scripts/product-links.js`:
      - on the site, a folder wins: `{folder}/{id}` (`/products/12`); without one, the detail
        page with `?id=` as before; with neither, cards have no link;
      - in the editor the detail page wins, because generated pages exist only on aem.page,
        never on the author, so a canvas card must open the AEM template page (module 7
        found that the author host proxies `/products/12` to aem.page, so the link would
        load, but as a read-only copy outside the editor's content);
      - AEM writes the row as a link, `/content/aem-eds-test/products` → `/products` on
        aem.page, so authors pick the folder with the picker and moving it later is an edit,
        not code.
      Verified: in UE the field shows in the Settings tab, the value lands on the author node,
      canvas cards still link `…/products/product.html?id=1`; after Publish → **Preview**, the
      cards on aem.page link `/products/1`… and the click opens the generated page, no errors.
      The folder decides only where the links point. Which URLs get *generated* is the json2html
      worker's `path` (`/products/`): moving the folder means changing both, then previewing
      the new URLs.
- [x] Both link fields get `rootPath: /content/aem-eds-test` ✅ (2026-12-07): the picker opens
      in the site and can't leave it, but a typed path outside it still saves. Details in the
      content modeling cheat sheet ("Restricting an `aem-content` picker").
- [x] Model review with the content-modeling skill ✅ (2026-12-07). Verdict: a block with
      key/value settings is right (API-driven, the targets aren't displayed), but the folder
      was a **site-wide fact stored on each block**, tied to the worker config that authors
      can't change. Moved it:
      - **Folder → Metadata sheet.** `/content/aem-eds-test/metadata` (Sites console → Create
        → Page → *Metadata* template), columns `url` | `product-folder`, row `/**` |
        `/products`; previewed as `/metadata.json` (the default path mapping covers it, no
        `public.paths` needed). Every page gets `<meta name="product-folder"
        content="/products">`, the overlay's `/products/12` too, without a re-preview.
        `scripts/product-links.js` reads it with `getMetadata()`. It's a public path, the same
        vocabulary as the worker's `path`.
      - **Detail page stays on the block:** the editor needs it (generated pages and the
        Metadata sheet don't exist on the author render) and `aem-content` maps its path.
      - The "Product pages folder" field is gone; its value was cleared in UE first (clearing
        removes the property from the node). Drafts carry the `<meta>` in their head, since
        local draft files don't get the sheet.
      - Product Detail's canonical on `/products/product?id=12` now points at `/products/12`.
      - Trade-off: no per-block opt-out; every Product List now links its cards.
      Verified: editor panel shows only Detail page, canvas cards `…/product.html?id=1`;
      aem.page cards `/products/1`…, canonical as above, no errors.
      Spreadsheet editor quirk: Tab after a cell can jump to a new row; double-click a cell
      to edit it, and check the stored rows (`…/metadata/jcr:content.infinity.json`).
- [x] Discoverability config ✅ (2026-12-07): sitemap origin, index excludes (`/nav`,
      `/footer`, `/fragments/**`, `/json2html/**`, `/products/product`), `x-robots-tag:
      noindex` on `/json2html/**` and `/fragments/**`. Saved; takes effect with the Live
      publish (details: configuration reference, section 9 step 9).
- [x] Publish to Live ✅ (2026-12-07, with the owner's go-ahead): `/fragments/product-page`,
      `/metadata.json`, `/products`, then the 194 product pages, from the signed-in admin tab
      (`POST /live/…/products/{id}`, 3 at a time: 193 × 200 in 139 s, no 429s).
      - **The layout fragment is a dependency:** generated pages carry
        `<meta name="template" content="product-page">` and load `/fragments/product-page`,
        which was on Preview only. Publishing products without it would have left them
        without labels and back link on Live. Check what a page loads before publishing it.
      - `/products/product` (the `?id=` template) stays unpublished: on Live cards use the
        folder, and the index excludes it anyway.
      - Index: all 194 products indexed within seconds of the publish; `query-index.json` =
        `/`, `/products` + 194 products (196 rows), `sitemap.xml` the same 196 URLs on
        `https://main--eds-ue--mariodeda.aem.live`, no `undefined`.
      - Excludes don't remove old rows: `/nav` and `/footer` (indexed in December) stayed.
        `POST /index/…/nav` only answers "requested path does not match index
        configuration"; **`DELETE /index/…/nav`** removes the row (202) without unpublishing
        the page, and the sitemap follows.
      Verified on aem.live: `/products/12` with layout, back link and self canonical;
      `/products` cards link `/products/1`…; no console errors.
- [x] All products page ✅ (2026-12-07, preview, then Live): `/all-products`, every product as a plain
      link in the server HTML, for crawlers that don't run JavaScript.
      - A second json2html rule (no `{{id}}`): DummyJSON's list endpoint, A to Z, rendered by
        `json2html/product-index.html`. The worker config is now a file in the repo,
        `json2html/_worker-config.json`, sent whole by the owner (token).
      - URL outside `/products/` so it can't collide with the product rule's prefix.
      - Authored: the layout `/fragments/product-index` (template `product-index` in
        `TEMPLATES`, same merge as the product pages) and the page title and description
        in the Metadata sheet (new `title`, `description` columns, row `/all-products`); the
        template writes no `<title>`. Links in the template are `/products/{{id}}`: the folder
        is written in three places now (sheet, worker `path`, this template).
      - `/products` links to it (authored Text after the Product Browser), so a crawler
        reaching the listing finds every product without JavaScript.
      - Styles: the list in 1/2/3 columns (`body.product-index` in `styles/styles.css`, not
        lazy, so it doesn't reflow).
      Verified: worker direct, admin preview from the worker, server HTML (title and
      description from the sheet, 194 links), browser (layout above the list, no errors).
      Details and the full outside-the-repo inventory: configuration reference, section 9
      step 11 and section 11.
- [x] All products page on Live ✅ (2026-12-07, owner's go-ahead): `/fragments/product-index`,
      `/metadata.json`, `/all-products`, `/products`. Index and sitemap: 197 URLs. Lesson: the
      first look showed no layout because the browser still had `scripts.js` from an earlier
      visit (`max-age=7200`); returning visitors get new code up to 2 hours late.
- Known limitation, carried to module 10: a product that changes at DummyJSON changes on its
  page only when previewed (and published) again. Options there: a scheduled re-preview of
  `/products/*` through the admin API, or a webhook from the product source.

React analogy: static generation (`getStaticProps` per id) where the "build" is a preview, and
the page component receives its props from the HTML instead of a JSON blob.

### Practice exercise: a second page template

Add a **Recipe Page** template with its own layout page, reusing what this module built.
- Code: a `recipe-page` option in `models/_page.json`; an entry in `TEMPLATES`
  (`scripts/scripts.js`) with `layout: '/fragments/recipe-page'` and a `recipe-page-section`
  filter; a **Recipe Detail** block written with htm (`scripts/vendor/htm-dom.min.js`) that
  reads `?id=` from `dummyjson.com/recipes/{id}`, with ingredients and steps as lists and every
  label authorable and required.
- AEM: `/fragments/recipe-page` (back link and the Recipe Detail labels),
  `/recipes/recipe` (no content, template Recipe Page), and a detail-page link from the
  Recipe List of module 4's exercise.

Done when:
- In the editor the recipe page's Add menu offers only the recipe blocks, and it shows the
  note and the read-only layout.
- On aem.page `/recipes/recipe?id=3` shows the layout and the recipe; an unknown id shows the
  not-found message and adds noindex.
- In the request timeline the home page still loads no template code, and the recipe page
  waits one round trip for its layout (`template-layout.js` and the `.plain.html` together).
- Publishing `/fragments/recipe-page` alone changes a label on every recipe page.

Stretch: when a second template needs its own Mustache file in step 2, what in `TEMPLATES`
and in the overlay config changes?

### Module 6 wrap-up

Done on 2026-12-07. What exists, and where it's written down:

| Piece | Where |
|---|---|
| Product Detail block (htm, full-screen view, reads the API or the page's rows) | `blocks/product-detail/`, "Built (step 1)", "htm without Preact" |
| Page templates: allowed blocks per template, authored layout merged in the browser | `scripts/scripts.js` (`TEMPLATES`), `scripts/template-layout.js`, `scripts/template-filters.js`, "Page templates", "Template layout" |
| Card links: folder from the Metadata sheet, detail page per block | `scripts/product-links.js`, step 2 checklist |
| 194 generated product pages and `/all-products` (JSON2HTML) | `json2html/`, `json2html/_worker-config.json`, step 2 |
| Site config moved to the configuration service; discoverability; Live publish | [Configuration service reference](configuration-service.md), sections 9 and 11 |
| Everything outside the repo (site config, worker, AEM pages, published state) | Configuration service reference, section 11 |

Carried forward:
- Module 7: the query index now holds 197 rows; listings can read it.
- Module 10: refreshing generated pages when the source changes; a production domain (the
  SEO 69 above); the browser code cache after a push (configuration reference, Gotchas).
- Optional: the practice exercise above.

## Module 7: Query index

**Goal:** index authored and generated pages (`content/query.yaml` in the configuration
service; this site has no `helix-query.yaml` any more) and build listings from the index.
What a query index is, what it allows, its limits: [Query index reference](query-index.md).

Starting point ✅ (2026-12-10): one index, `pages` → `/query-index.json`, 197 rows (`/`,
`/products`, `/all-products`, 194 products), columns `path`, `lastModified`, `robots` only.
No title, description or image yet, so nothing to draw a card from. Built on **publish to
Live**: pages only ever previewed are missing.

### Steps

1. ✅ **Richer page index** (2026-12-10). `title` (`og:title`), `description`, `image`
   (`og:image`) and `template` added to `pages`, sent by the owner from
   `config/_query.yaml` (diff against the saved file first: only those lines differed; 204;
   saved file checked from the admin tab). Reindex: `POST /index/…/{path}` for the 196 other
   pages from the signed-in admin tab, 42 s, all 200; the JSON had the new columns about a
   minute later. Result: 197 rows, every title set, 194 `product-page` and 1
   `product-index` template, `/products` without description, `/products` and
   `/all-products` with the default image. Findings (details in the
   [reference](query-index.md), sections 4, 6 and 7):
   - `lastModified` is now the same on every row: a page's `last-modified` is the later of
     its publish and the Metadata sheet's, so it isn't a content date.
   - `image` is the full aem.live URL with a 1200 px query: cards need the path.
   - The first tries answered 401 (nothing saved); a re-copied token with whitespace
     stripped worked. Check the token on `/profile` before sending anything.
2. ✅ **A product index** (2026-12-10).
   - **Template** (`json2html/product.html`, commit `2743b24`): `<meta name="category">`,
     `<meta name="brand">` (inside `{{#brand}}`, so products without one get no tag) and
     `<meta name="price">` in the head. Block rows can't be selected by name (an optional
     row shifts the others), so the values are written a second time where the indexer can
     find them. Checked through the worker before any preview (`/products/12`, `/16` without
     brand, `/9` with the brand escaped as `Dolce &amp; Gabbana`), then on aem.page after previewing 12 and 9:
     BYOM ingestion keeps the tags.
   - **Re-generated:** the other 192 products previewed (77 s, all 200).
   - **Config:** a second index `products` in `config/_query.yaml`, sent by the owner
     (diff showed only the new block; 204; saved file checked: 60 lines, two targets).
   - **Live** (owner's go-ahead): 194 × `POST /live/…/products/{id}`, 140 s, all 200.
   - **Result:** `/products/query-index.json`, 194 rows, columns `title`, `description`,
     `image`, `category`, `brand`, `price`; none empty except `brand` (92, as in DummyJSON);
     24 categories, 63 brands; prices are strings (`"0.79"`…`"36999.99"`). `pages` and the
     sitemap still 197.
   - Cost to remember: a field added to generated pages means re-preview **and** re-publish
     of every page (about 4 minutes here), after the template change is pushed.
3. ✅ **Index List block** (2026-12-10, commits `2a14986`, `8865d2f`).
   - **Editor first:** the author host proxies every path outside `/content` to aem.page
     (Fastly, `max-age=60`): both indexes, generated pages, media and code answer 200 there.
     aem.page sends no CORS header, so fetching it cross-origin from the author fails; the
     same relative URL works everywhere instead (Universal Editor reference, section 1).
   - **Content model** (content-modeling rules): a key-value settings block, because the
     cards come from an index and nothing authored is displayed.

     | Index List |
     |---|
     | `index` · `products` (select: Pages, Products) |
     | `folder` · a page link, optional (only pages inside it) |
     | `sort` · `price-desc` (select: index order, title, recently updated, price ↑ ↓) |
     | `limit` · `3` (1–24, default 6) |

     Every row optional; unknown values fall back to Pages, index order, 6. Always left out:
     the current page and pages with `noindex`. Assumption: price orders only make sense on
     the Products index (the field description says so; on Pages they keep the index order).
   - **Code:** `scripts/query-index.js` (reads all rows in pages of 500 until `total`, one
     shared promise per index URL, a failed load is forgotten so Try again refetches;
     `toPublicPath()` maps an editor link `/content/<site>/x.html` to `/x`, and
     `…/index.html` to `/`). `blocks/index-list/`: skeleton, loaded, empty and error states
     as in Product List, not awaited in `decorate()`; images rebuilt from the `og:image`
     path with `createOptimizedPicture()` (750 px, from the current host), the default share
     image treated as none; price only for the Products index.
   - **Tested locally** (`drafts/index-list.html`, `drafts/index-list-edge.html`): A–Z pages,
     cheapest products; no settings; unknown values; the editor's folder form; limit 99 capped
     at 24; unknown folder → empty state; price order on Pages keeps the order; error state
     (index pointed at a missing URL for one load, reverted) with Try again refetching.
     One request per index, CLS 0, 1 / 2 / 3 columns at 375 / 768 / 1024 px, no errors.
   - **In the editor** (home page, Products section): in the Add menu; the properties panel
     shows the 4 fields; defaults rendered 6 pages; Index → Products, Order → price high to
     low, 3 items, folder typed as `/content/aem-eds-test/products`: the canvas re-rendered
     each time. Stored rows: `index products`, `folder` a link to
     `/content/aem-eds-test/products.html`, `sort price-desc`, `limit 3`.
   - **Bug found in the editor:** the home page listed itself (`/content/aem-eds-test/index.html`
     mapped to `/index`, the index row is `/`); fixed in `toPublicPath()`.
   - **On aem.page** (home previewed through the admin API): the folder link's href is
     `/products` (its text stays the `/content` path, unused); the 3 dearest products with
     images, no console errors.
4. ✅ **Use it: related products and search** (2026-12-10, commit `82e8612`). Two optional
   settings on the Index List block instead of new blocks: same cards, same index cache,
   same states.

   | Index List (added rows) |
   |---|
   | `match` · `category` (select "Related to this page": no, same category, same brand) |
   | `search` · `true` (boolean "Search box") |

   - **Match:** keeps the rows whose column equals the page's metadata of the same name
     (`getMetadata('category')`, compared trimmed and case-insensitive). Generated product
     pages carry `category` and `brand` in the head (step 2), so one list on the layout
     `/fragments/product-page` gives every product page its related products: no per-page
     authoring, no DummyJSON call. The page itself is left out as before.
   - **A page without that metadata** (the layout page itself, the `/products/product?id=`
     editor stand-in, whose data comes from the browser): the list has nothing to match and
     doesn't fetch. On the site it is hidden together with the default content right above
     it in its section (the "Related products" heading), CSS `:has()` on the wrapper; in the
     editor the block is instrumented (`data-aue-resource`), so it stays visible with a note
     saying why. Section height 0 on aem.page: no leftover gap.
   - **Search:** a labelled `type=search` field in a `role=search` form above the cards.
     Every word must appear in the title or description (substring, case-insensitive); with
     no authored order, rows with every word in the title come first (as in the Block
     Collection search block), otherwise the order applies. The number of items limits the
     results; the count is shown ("6 of 23 products for “phone”") and announced. 200 ms
     debounce; `?q=` kept with `replaceState`, so a search can be linked (every search list
     on the page reads the same `q`). Enter doesn't reload.
   - **Model:** both fields added to `_index-list.json`; Index List added to the
     `product-page-section` filter so it can be placed on the layout. Booleans are stored as
     the text `true` / `false` (checked by toggling: the row is written once the field
     exists).
   - **Tested locally** (`drafts/index-list-related.html`, `drafts/index-list-search.html`):
     same category (3 of 16 smartphones), same brand with price order (all 14 Apple items,
     counts checked against the index); search "phone" (23, title matches first),
     "iphone case", a word only in a description ("volumizing", 1, singular wording),
     nothing found, `?q=` on load, search off, unknown match ignored, the hidden related list
     and heading with the paragraph after it still visible; 375 px without overflow.
   - **In the editor** (`/fragments/product-page`): new section with a "Related products"
     h2 (Title, type h2) and an Index List (Products, Same category, 3). The canvas showed
     the note. Stored rows: `index products`, `match category`, `limit 3`, `search false`.
     Published to **Preview** only.
   - **On aem.page:** `/products/12` (furniture) shows 3 of the other 4 furniture items with
     prices; `/products/160` (tablets, 3 in all) shows the other 2; `/products/product?id=12`
     hides the heading and list; no console errors. Live still has the old layout.
5. ✅ **Wrap-up** (2026-12-10).
   - **Live:** `/fragments/product-page` published to Live from the editor with the owner's
     go-ahead (the diff against Live was only the Related products section). Every product
     page on aem.live now shows related products (`/products/12`: 3 of the other 4
     furniture items, images loaded). The first try failed: the page had been locked by a
     stray click (Universal Editor reference, section 5). `/products/product` stays
     unpublished (404 on Live), as decided in module 6.
   - **Home page not published to Live:** Live still has the 7 December version (hero,
     cards, columns). Preview has collected every test component since then (callout,
     Product Browser, two Field Labs, accordion, a highlight section, the Index List), so
     publishing it is a separate decision. The owner decided to keep Live as it is.
   - **PageSpeed (mobile):** `/products/12` on aem.live 100 / 100 / 100, SEO 69 (the
     `noindex` header on `*.aem.live`), LCP 1.5 s, CLS 0. Home on aem.page: Performance 100,
     CLS 0; Accessibility first 95: the Product Browser's "Previous" text at page 1 failed
     contrast (line colour), fixed with `--dark-color` (commit `fdc0bce`), then 99. The rest
     is the callout test content (title set to h2, subtitle left at h4: heading order),
     an authoring choice, left as is. The keyless PageSpeed API answered 429 (shared daily
     quota); the pagespeed.web.dev page worked.

### Module 7 wrap-up

Done on 2026-12-10. What exists, and where it's written down:

| Piece | Where |
|---|---|
| Index definitions: `pages` (`/query-index.json`) and `products` (`/products/query-index.json`) | `config/_query.yaml` (copy of the site config's `content/query.yaml`), steps 1 and 2, [Query index reference](query-index.md) section 7 |
| Product metadata for the index (`category`, `brand`, `price` in the head) | `json2html/product.html`, step 2 |
| Reading an index: all rows, one request per page, editor paths mapped | `scripts/query-index.js`, reference section 5 |
| Index List block: listing, related to this page, search | `blocks/index-list/`, steps 3 and 4 |
| Related products on every product page | `/fragments/product-page` (authored, on Live), step 4 |
| What a query index is, allows, costs; gotchas | [Query index reference](query-index.md) |

What to remember:
- The index is built on **Live publish**, from the server HTML. Values you want to filter or
  sort on belong in head `<meta>` tags, not block rows.
- Filtering, sorting and search run in the browser over the whole JSON: keep indexes
  focused, page with `limit` / `offset`, and expect up to 2 hours of browser cache on aem.live.
- In the Universal Editor the same relative URL works: the author host proxies every path
  outside `/content` to aem.page.

Carried forward:
- The home page stays on its 7 December version on Live (owner's decision, 2026-12-10):
  Preview carries the test components, Live doesn't.
- Module 10: a production domain (SEO 69 from `noindex`); a separate search index if the
  catalogue grows into thousands; real dates instead of `lastModified`.

## Module 8: Authentication (DummyJSON)

**Goal:** client-side login against DummyJSON, token handling and a session-aware header.
How authentication works on EDS, its constraints and the proposed build (diagrams):
[Authentication reference](authentication.md).

Owner's decision (2026-12-10): tokens in `localStorage`, accepting the XSS trade-off for a
demo API (reference, section 4).

- [x] Session store `scripts/auth.js` ✅ (2026-12-12): one versioned key, `getSession()` sync
      for first paint, one refresh shared by every caller, `credentials: 'omit'`, an 8 s
      timeout, `session-changed` in this tab and `storage` across tabs.
- [x] Sign In block ✅: key-value config (optional `redirect`, 8 optional labels), accessible
      form (labels, `autocomplete`, errors in `role=alert` tied to the inputs), signed-in
      view with *Sign out*, `?next=` same-origin only, no redirect in the editor.
- [x] Account link in the header ✅: the Metadata sheet names the sign-in page
      (`sign-in-page` `/login`); the nav link to it shows the first name when signed in.
- [x] Authored: `/login` (h1 + Sign In), "Sign in" link in the nav's tools section, sheet
      columns `sign-in-page` and `robots` (`/login` → `noindex`). Preview only.
- [x] Verified locally (stubbed API), in the Universal Editor and on aem.page (real API,
      rejected token → signed out). PageSpeed mobile on aem.page `/login`: 100 / 100 / 100,
      SEO 61 (noindex on purpose), LCP 0.9 s, CLS 0. Details and gotchas:
      [Authentication reference, section 8](authentication.md#8-the-module-8-build-2026-12-12).
- [x] **Owner's real sign-in** ✅ (2026-12-13): demo user on aem.page `/login`, first name in
      the header, still there after a reload.
- [ ] Optional: a real expiry (`TOKEN_MINUTES = 1` locally, wait, reload).
- [x] **Header with real pages** ✅ (2026-12-13): the boilerplate nav (brand "Button" → `#`,
      plain words Examples / Getting Started / Documentation) now links real pages: brand
      "eds-ue" → home, then *Products* (`/products`) and *All products* (`/all-products`).
      The link to the page being viewed gets `aria-current="page"` (bold, underlined),
      compared as public paths so it matches in the editor too; product pages
      (`/products/12`) mark nothing, since only an exact match is the current page.
      - The brand Button's fields were empty in the panel: the template's starter node has
        `text`/`href`/`type`, which neither the panel nor the renderer reads. Set *Link* and
        *Text*, then removed the three old properties.
      - A link to `/content/aem-eds-test/index` renders as `/` on aem.page (`/index` itself
        is a 404), so the home page can be picked like any other page.
      - The list's links were written to its `text` property directly; adding links to a
        rich-text list item by item in the editor is slow. `/all-products` is a generated
        page with no AEM node, so it's a plain path, not a page picked in AEM.
- [x] **Site search from the header** ✅ (2026-12-13): the nav's search icon opens a search
      box under the header bar (a `role="search"` GET form, labelled field, *Search* button)
      that goes to the search page with `?q=`. Where that is: the Metadata sheet's new
      `search-page` column (`/**` → `/products`), the same pattern as `sign-in-page`. The
      contract: the search page reads `?q=`, as Product Browser and Index List (search box)
      already do, so either can be it.
      - On the search page the field shows the current query; an empty or blank query isn't
        sent; Escape closes and returns focus to the icon; focus leaving closes it; on
        mobile opening search closes the menu.
      - The form sits right after the icon in the DOM (tab order icon → field → button →
        Sign in) but is positioned against the nav, so it spans the width under the bar on
        mobile and drops down on the right (400 px) from 900 px.
      - Labels are in the code (`SEARCH_LABELS`); a placeholders sheet can take them over.
      - Verified locally and on aem.page: from `/products/12`, "rolex" → `/products?q=rolex`,
        6 of 6 products, header field filled in; mobile 375 px without overflow.
        PageSpeed mobile on aem.page `/products`: 100 / 100 / 100, LCP 1.8 s, CLS 0 (SEO 61:
        aem.page is always noindex).

What a frontend lead takes from it:
- **The page can't know who is asking; the API can.** Everything visible about a session is
  redrawn by JavaScript from storage, so it must be cheap (sync read, no layout shift) and
  must survive the API saying no (signed out, not broken).
- **Site-wide facts belong in the Metadata sheet,** not in a block field or the code: the
  sign-in page, like the product folder, is one row that authors can change.
- **Redirect targets from the URL are untrusted input:** same-origin paths only.

## Module 9: Gated /profile

**Goal:** a page that only renders for signed-in users, and what "gated" can and can't mean on
a public CDN.

## Module 10: Production hardening

**Goal:** redirects, 404, headers, CSP, error monitoring, SEO and caching review before go-live.

Carried in from module 6: generated product pages go stale when DummyJSON changes (scheduled
re-preview or a webhook); SEO scores 69 on `*.aem.live` only because of its noindex header,
so check on the production domain; code is cached 2 hours in browsers after a push.
