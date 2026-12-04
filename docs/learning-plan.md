# EDS + Universal Editor learning plan

A hands-on path through AEM Edge Delivery Services with Universal Editor (xwalk) authoring,
built on this repository. Each module ships real code to `main`, is verified on
`localhost:3000` and `main--eds-ue--mariodeda.aem.page`, and records what was learned below.

**Way of working:** the code is written for me, I follow and question everything. Every
module maps EDS ideas to their AEM (HTL, Sling, JCR, dialogs) and React equivalents, says
where the analogy breaks, and ends with a practice exercise.

**Companion docs:** [Content modeling cheatsheet](content-modeling-cheatsheet.md)
(also as [PDF](content-modeling-cheatsheet.pdf)).

## Progress

| # | Module | Status | Main output |
|---|---|---|---|
| 0 | How a page renders | ✅ Done | Hide header / footer page toggles |
| 1 | First block and content modeling | ✅ Done (one test open) | Callout block, cheatsheet |
| 2 | Container blocks and variants | ✅ Done | Accordion block, `isInEditor()` |
| 3 | Styling and performance | 🟡 In progress | |
| 4 | External API with loading states | ⬜ To do | |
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

## Module 4: External API with loading states

**Goal:** a block that fetches data client-side, with skeleton loading, error and empty states.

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
