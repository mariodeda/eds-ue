# Universal Editor reference: how it really behaves (EDS + xwalk)

What we know about the Universal Editor (UE) with Edge Delivery Services and AEM authoring
(the xwalk boilerplate), gathered in one place so it can answer questions on this project
and on future EDS + UE projects. Most of it was checked in a real editor. The rest comes
from Adobe's documentation or the boilerplate's source, and each fact says which.

**Legend:** ✅ seen in the editor (AEM as a Cloud Service author, 2026-12-06, page
`/content/aem-eds-test/index`) · 📄 Adobe documentation · 🔎 boilerplate source code ·
❓ not verified yet (see [section 10](#10-still-unverified)).

**Try it yourself:** the **Field Lab** block ([section 11](#11-the-field-lab-block)) prints the
markup each field produces, in the editor and on aem.page.

**Related:** [content modeling cheatsheet](content-modeling-cheatsheet.md) (model → markup),
[local setup](local-setup.md) (workflow), [learning plan](learning-plan.md) (how we found
all this, module 5).

---

## 1. What the editor page is made of

- **Three nested frames, all on the author origin** ✅:
  1. the editor app: `https://author-…/ui#/@<org>/aem/universal-editor/canvas/<host>/<page>.html`;
  2. a shell frame: `/canvas/…`;
  3. the page itself, the "Editable app frame": `/content/<site>/<page>.html`.

  Code run in frame 1 or 2 has `location.pathname` = `/ui` or `/canvas/…`. A request built
  from it returns the editor's own HTML with status **200**, so `response.json()` fails with
  `Unexpected token '<'`. Always run against frame 3 (see [section 9](#9-debugging-recipes)).
- **The page is served by the author instance**, with the author's session ✅. Requests from
  the page to `/content/…` carry that session, so the page can read the stored content.
- **Code is served under `<site>.resource`** ✅: `window.hlx.codeBasePath` is
  `/content/<site>.resource`, and blocks, scripts, styles and the component JSON load from
  there, from the branch the page is configured for 📄 (`?ref=<branch>` switches it).
- **The author host proxies every path outside `/content` to aem.page** ✅ (2026-12-10,
  module 7): `/query-index.json`, `/products/query-index.json`, `/products/12` (a
  JSON2HTML page that has no AEM node), `/all-products`, media (`/products/media_….webp`)
  and `/scripts/aem.js` all answer 200 from Fastly with aem.page's `cache-control:
  max-age=60`. So a block can fetch an index or a public page by the same relative URL in the
  editor and on the site, with no CORS (aem.page sends no `access-control-allow-origin`, so a
  cross-origin fetch from the author fails). What comes back is the preview host's copy,
  read-only; editable content is only under `/content/<site>/…`.
- **The head carries the editor's configuration** ✅:
  `<script type="application/vnd.adobe.aue.model+json" src="/content/<site>.resource/component-models.json">`,
  the same for the component definitions and filters, and the
  `urn:adobe:aue:system:aemconnection` meta. This is the model copy the editor uses: read it
  rather than guessing a path.
- **`editor-support.js` is injected by the author**, not by our code ✅:
  `<script src="/content/<site>.resource/scripts/editor-support.js" type="module">`, after
  `scripts.js`. It never reaches aem.page / aem.live, so it's the place for editor-only code.
  It can run before the blocks are decorated. Where it comes from ✅: the site's
  `/conf/<site>/settings/cloudconfigs/edge-delivery-service-configuration` (owner, repo,
  and `auxiliaryScripts: ["module:scripts/editor-support.js"]`). A project can list more
  editor-only scripts there.
- **Mode classes on `<html>`:** `adobe-ue-edit` in Edit mode, `adobe-ue-preview` in
  Preview mode ✅ (the toolbar's play button switches; the page isn't reloaded, so
  anything added in Edit mode stays in the DOM). Hide editor-only aids under
  `.adobe-ue-preview` rather than showing them only under `.adobe-ue-edit`, so local test
  pages (neither class) still show them. Verified: the warning box gets `display: none`.
  Preview also closes the side panel, so the canvas gets wider and can cross a media-query
  breakpoint (900 px here).

## 2. Instrumentation: the `data-aue-*` attributes

- **`data-aue-resource`** = `urn:aemconnection:<JCR path>` ✅, on every editable component.
  Strip the prefix to get the node's path.
- **`data-aue-model`** ✅ is on:
  - `<body>`: `page-metadata`;
  - every section: `section`;
  - every block, every container item (`card`, `accordion-item`, …);
  - default content (`title`, `text`, `image`, …).

  Its value is the definition's `template.model`, which need not equal the block name 📄.
- **`data-aue-label`** ✅ is what the editor shows (Accordion Item, Callout, …). Good for
  naming components in messages. It comes from the template **`name`**, not the
  definition `title`: the "Field Lab (alias test)" definition is labelled "Field Lab".
- **`data-aue-component`** ✅ is the **definition `id`** (also stored as `aueComponentId`).
  It's the only place the id shows up; the block's class comes from the template `name`
  (see [section 4](#4-what-the-editor-renders)).
- **Instrumented fields:** only fields that can be edited on the canvas get
  `data-aue-prop` / `data-richtext-prop`: text, rich text, the link text, images. **select,
  multiselect, boolean, date-time and number cells carry none** ✅; they are edited in the
  panel only, and clicking them selects the block or item.
- **Where field-level attributes sit**, in the HTML the author sends ✅:
  - **Grouped cell:** on **each element**, never on the cell `<div>`:
    `<h2 data-aue-prop="content_title" data-aue-label="Title" data-aue-type="text">`,
    `<p data-richtext-prop="content_text" …>` on every paragraph of the rich text,
    `<a … data-aue-prop="content_linkText">` for the link text.
  - **A cell holding one text field:** on the cell `<div>` itself
    (`<div data-aue-prop="title" …>`).
  - **A cell holding rich text:** the cell `<div>` has none; each `<p>` has
    `data-richtext-prop`. After `decorateRichtext()` (`editor-support-rte.js`) the canvas
    wraps them in one `<div data-aue-prop="…" data-aue-type="richtext">` 🔎✅.
  - **Key-value rows:** no field attributes at all; the block element carries the
    instrumentation and everything is edited in the panel.
- If block code replaces an authored element, it must carry the attributes across
  (`moveInstrumentation(from, to)` in `scripts/scripts.js`), or authors can't click it 🔎.

## 3. What is stored (the JCR)

- **One request returns the whole page** ✅: `GET /content/<site>/<page>/jcr:content.infinity.json`
  (Sling's default JSON, ~17 KB for a normal page). `.1.json` returns one level, and
  `<node path>.json` returns one component. Nodes nest as in the content tree:
  `root` → sections → blocks → items. It's Sling behaviour on the author, not a
  supported API, and Sling refuses very large trees.
- **Property names are the model's field names, exactly** ✅: `content_title`,
  `content_titleType`, `classes`, `classes_single`, `page-size`. No case conversion,
  no positions, groups and suffixes kept apart. Compare: the rendered markup loses all of
  that, and `readBlockConfig` lowercases keys (`imageAlt` → `imagealt`).
- **Types are kept** ✅: `page-size: 12` (number), `classes_single: true` (boolean).
- **A field without a value is absent** ✅, not `""`. That covers both never-filled and
  cleared fields:
  - **Clearing a field deletes the property** ✅. The panel sends `aue:content-patch` with
    `value: ""`, and afterwards the property is gone from the node.
  - So "cleared" and "never filled" can't be told apart, and don't need to be.
  - **Picking a select option whose value is `""` also deletes the property** ✅ (Field
    Lab's Mode → Basic removed `classes`). The panel shows "Select…" for a never-set select
    even when an option has the value `""`: absent and `""` aren't the same to the panel.
  - **Switching a boolean off stores `false`**, it doesn't delete ✅. A boolean has three
    states: absent (never touched), `true`, `false`.
- **Dates** (`date-time` with `valueType: "date"`) are stored as JCR Dates (Sling's JSON
  shows `"Sun Dec 06 2026 00:00:00 GMT+0000"`), at **midnight UTC** of the picked day ✅.
- **Each saved node records its model** ✅: `model: "callout"` and `modelFields`, a snapshot
  of the fields with their types (`["content_title@text", "page-size@number", …]`).
  - Components **added in the editor** get `modelFields` right away, before any edit ✅
    (Field Lab and its items). Nodes created by other routes (the page's initial content,
    here the cards) have `model` but **no `modelFields`**. So the model JSON, not
    `modelFields`, is the reference for which fields exist.
  - Default content (`title`, `text`) has **no `model` property**; its model is only in
    `data-aue-model` on the page.
- **Components added in the editor** also store `aueComponentId` (the definition id,
  e.g. `field-lab-types-d`) next to `model` and `name` ✅.
- **Dates with a time are strings** ✅, unlike date-only fields: `date-time` with
  `valueType: "date-time"` stores `"2026-12-06T09:30:00"` and `valueType: "time"` stores
  `"14:30:00"` (24-hour). **No timezone and no conversion**: the author typed 9:30 in UTC+1
  and 9:30 is stored. It's a wall-clock time; the block decides which timezone it means.
- **`textarea`** stores the text with its line breaks (`"Line one\nLine two"`), HTML
  typed into it as text. **`checkbox-group`** stores an array of values (ticking another
  box sends `add /choices/-`, an append), **`radio-group`** a single value; a radio group
  can't be unset from the panel, a checkbox group has *Clear all*.
- **References** (`reference`, an image) store the **DAM path** ✅:
  `image: "/content/dam/aem-eds-test/peak-performance.png"`. Picking one also wrote the
  paired `imageAlt` (as `""`, so absent). A non-image asset (a PDF) stores its DAM path the
  same way.
- **A `multiselect`** stores an array; removing the last value deletes the property ✅.
- **A multi-field `container`** (`multi: true`) is stored as **child nodes**, one per
  entry, not as an array ✅:
  `entries: { "jcr:primaryType": "nt:unstructured", item0: { "jcr:primaryType": …, entry: "First" } }`.
  An entry added but not filled is an `itemN` node without the property. Removing the last
  entry deletes the whole `entries` node. Code reading stored content must walk those
  objects; an `entries` object can exist with only empty entries.
- **When defaults are written:**
  - The definition's **`template`** values are written **once, when the component is
    created** 📄✅. Fields added to a model later stay empty on existing components.
  - A model field's **`value`** (the form default) is **not** written at creation ✅. It's
    written by the panel: for Field Types D, **selecting** the new item sent
    `add /fixed "Set by the model"` at once, before any edit (2026-12-06); a boolean's
    `value` appeared after the first edit (a new Accordion Item had no `classes_open`, an
    edited one stores `false`). So a component nobody opened in the panel lacks its
    defaults.
  - Code reading stored values must treat a missing property like the default.

## 4. What the editor renders

**Empty fields**, seen in the HTML the author sends to the canvas ✅ and on aem.page (the
published markup is the same, without the `data-aue-*` attributes):

| Block shape | Field empty or cleared | Consequence for block JS |
|---|---|---|
| **Key-value** (`"key-value": true`) | the **row disappears** | read by name; a missing key = not set |
| **Grouped cell** (`group_field` names) | the **element disappears** (clearing the Callout's Subtitle removed the whole `<h4>`; the stored `content_subtitleType` renders nothing on its own) | find elements by type, never by index inside the cell |
| **One field per cell** (simple blocks, container items) | the **cell stays, empty** (a new Accordion Item: `<div></div><div></div><div>accordion-item</div>`) | positions hold, but the cell can be empty: check before using it |
| **A block's own fields in a container block** | the **row stays**, with an empty cell (Field Lab: `<div><div></div></div>`), also for a field hidden by `condition` | rows hold their positions; item rows follow the block's rows |

- An empty grouped field leaves **nothing to click** in the canvas. Authors can only refill it
  from the properties panel ✅.
- Block code must cope with empty cells: the Accordion rendered a `<details>` with an empty
  `<summary>` for a new item until its Question was filled ✅ (a nameless control).

**What each value renders as** ✅ (Field Lab, editor HTML and aem.page alike; in the
browser, `wrapTextNodes()` then wraps bare text in `<p>`):

| Field | Stored | Rendered |
|---|---|---|
| `select` (not `classes`) | the option's value | the **value**, as bare text: `dark-chocolate-value`, never the label |
| `multiselect` (not `classes`), multi-field **on** (`public.xwalk` in the site config) | array of values | `<ul><li>red-value</li><li>blue-value</li></ul>`: values, as a list |
| `boolean` (not `classes_…`) | `true` / `false` / absent | the text `true` / `false`, or an empty cell when never set |
| `number` | number | digits: `3`, `0` (zero is rendered, not dropped), `12` |
| `date-time` (`valueType: "date"`) | JCR Date | ISO 8601 in UTC: `2026-12-06T00:00:00.000Z` |
| `classes` select / multiselect | value(s) | block classes (`field-lab advanced`); no row |
| `reference` (image) + `imageAlt` | DAM path | editor: `<picture><img src="/adobe/dynamicmedia/deliver/dm-aid--…/peak-performance.png?…" alt="…">`, a **Dynamic Media delivery URL**; aem.page: the usual EDS `<picture>` with `./media_<hash>.png` sources (webp + png, 600 px breakpoint), `width`/`height`, `loading="lazy"`, and `imageAlt` as `alt` ✅ |
| `aem-content` + `linkText` | URL or content path | `<a href="https://www.aem.live/docs/">AEM docs</a>`; without `linkText` the link text is the URL; `data-aue-prop="linkText"` sits on the `<a>` |
| `date-time`, `valueType: "date-time"` / `"time"` | string | the string as stored: `2026-12-06T09:30:00`, `14:30:00` |
| `textarea` | text with `\n` | the text, **line breaks collapsed to spaces**, HTML escaped (`Line one Line &lt;b&gt;two&lt;/b&gt;`): plain text only |
| `checkbox-group` (multi-field on) | array of values | `<ul><li>alpha-value</li><li>gamma-value</li></ul>`, like a multiselect |
| `radio-group` | value | the value as text: `small-value` |
| `reference` to a non-image (PDF) | DAM path | `<a href="/content/dam/…/dummy-pdf.pdf">/content/dam/…/dummy-pdf.pdf</a>`, on aem.page too, where that path **404s** (see below) |
| `richtext` | HTML | one paragraph arrives **without its `<p>`** (`<div>Body text</div>`); several keep them (`<div><p>First</p><p>Second</p></div>`). `wrapTextNodes()` then adds the `<p>` back in the browser |
| `container` with `multi: true` (multi-field on) | child nodes (see section 3) | `<ul><li>First</li><li>Second</li></ul>`; an unfilled entry renders `<li></li>`; each filled `<li>` carries `data-aue-prop="entries/0/entry"` and can be edited on the canvas |

- **aem.live / aem.page links become this site's pages, in the editor only** ✅ (explained
  2026-12-06). The author rewrites a link on an `*.aem.live` or `*.aem.page` host, **any
  site's**, to the matching page of this site when that path exists here:
  `https://www.aem.live/` → `/content/aem-eds-test/index.html`,
  `https://www.aem.live/nav` and `https://main--other-site--someone.aem.page/nav` →
  `/content/aem-eds-test/nav.html`. Paths that don't exist here (`/docs/`) and other hosts
  (`https://example.com/nav`) are kept. **aem.page publishes the stored URL unchanged**
  (`href="https://www.aem.live/"`), so the published link is right; only clicking it in
  the editor leads to the wrong page. When a link looks wrong, compare the stored value,
  the editor's `href` and aem.page's.
- **Non-image references break on the published site** ✅: a PDF picked in a `reference`
  field publishes as `<a href="/content/dam/…/dummy-pdf.pdf">`, and that path is 404 on
  aem.page and aem.live: Edge Delivery serves only images it copied into `media_` files,
  not other DAM assets. For downloads, plan the delivery separately (not verified here:
  public asset URLs, or the files placed where the site serves them).

- So block JS gets values, not labels: keep the visible wording in CSS/JS or in a text
  field, and map values to labels yourself if you need them.
- **Booleans in a cell:** test `cell.textContent.trim() === 'true'`; absent and `false`
  both mean off.
- **Dates:** parse with `new Date(text)` and format with `Intl.DateTimeFormat`. Watch the
  timezone: midnight UTC is the previous day west of Greenwich, so for a calendar date
  format with `timeZone: 'UTC'`.
- **Block class = template `name`** ✅, not the definition id: a definition with id
  `field-lab-alias` and template name "Field Lab" renders `class="field-lab"` and loads
  `blocks/field-lab/`. Two definitions can therefore share one block's code (presets with
  different templates); renaming a definition's `name` later doesn't change existing
  blocks, which keep their stored `name`.
- The page's `.md` shows the same: the block table header is the name plus classes,
  `Field Lab (advanced)`.

## 5. The properties panel

- **`"required": true`** ✅:
  - the label gets an asterisk;
  - an empty required field turns red ("Please fill out this field") as soon as the
    component is **selected**, before anything is typed;
  - with tabs, the tab title gets a warning icon (tabs collapse into a menu when there are
    many);
  - for text and rich text, **an empty value typed in the panel is not saved** at that
    moment (editing on the canvas is different, see below): the old value
    stays stored, `jcr:lastModified` doesn't change, and the canvas keeps the old text. The
    panel keeps showing the invalid field until it gets a value, even after the canvas
    reloads. But see the bypass below: it isn't a guarantee.
  - **It depends on the field type** ✅ (Field Lab's Required Types A and B, 2026-12-06):

    | Type | Panel when empty | Emptying it |
    |---|---|---|
    | `text`, `richtext` | red "Please fill out this field" | refused (old value stays) |
    | `number` | red "Please enter a number" | refused |
    | `select` | red "Please fill out this field" while never set | impossible once set: there's no empty option (unless you add one with value `""`) |
    | `boolean` | label "Enabled (required)", red "This is a mandatory switch" | **required means it must be on**: switching it off is refused. `false` isn't an answer |
    | `aem-content` (link) | red "Please fill out this field" | refused |
    | `reference` (image) | red "This field should have at least one item" (next to "Max 1 items") | **saved**: removing the image stores `replace /image null`, the property is gone, the panel shows red |
    | `multiselect` | asterisk only, no red | **saved**: removing the last value deletes the property |
    | `container`, `multi: true` | asterisk only, no red | **saved**: removing the last entry deletes the node; an empty entry counts as an entry |

  - **The bypass: a refused value is sent later** ✅ (seen three times). The refused empty
    value stays in the panel's form state, and the **next change to any other field of the
    same component sends it along** and saves it: `count` → `null` (deleted), the boolean
    → `false`, `title` → `""` (deleted). Afterwards the panel shows the **old** value again,
    with no red, while the stored property is gone. Our page-wide box caught the deleted
    Title. So "the editor refuses to save an empty required field" is true only per
    keystroke; **required is a hint, not a constraint**, and block code must survive every
    required field being empty.
  - **Editing on the canvas skips every check** ✅: emptying the Field Lab's required Title
    inline saved `replace /title ""` (property deleted); only then did the panel turn red.
    Same for validation below.
  - **The content tree shows no warnings** ✅: with Field Lab (empty Note), Required
    Types A (no tags, `enabled` false) and Required Types B (no image, no entries), the tree
    showed no icon on any of them. The tree only lists components and the props editable on
    the canvas (`Title: Field Lab`, `Link text: AEM docs`). Red appears only in the panel,
    for the selected component. Nothing in the editor lists a page's problems; that's what
    the page-wide check is for.
  - It does **not** block *Publish* ✅: a page with a required field shown in red and
    empty published to Preview without any warning, and aem.page got the empty row.
    (`validation.customErrorMsg` replaces the message 📄.)
  - It doesn't block saving the component's **other** fields either ✅: with Note red, Mode,
    Tags and new items still saved.
  - Takeaway: required fields can be empty. Authors can empty images, multiselects and
    multi-fields directly, and any field through the bypass. Fields also stay empty when
    they're added to a model later, when a template has no default for them, and when
    content comes from imports, APIs or copies. Hence the page-wide check (see
    [section 7](#7-editor-only-code-patterns)).
- **`validation`** ✅ (Field Types D, 2026-12-06):

  | Rule | Panel | Saved? |
  |---|---|---|
  | `valueFormat: "regexp"` + `validation.regExp` + `customErrorMsg` (text) | red, with the custom message | refused |
  | `validation.minLength` / `maxLength` (text) | red "This field should have between 3 and 10 characters" | refused |
  | `validation.numberMin` / `numberMax` + `customErrorMsg` (number) | red, custom message | refused; the value was then **dropped** from the field |

  - **Same bypass as `required`:** the refused `abc` (fails the pattern) was saved with the
    next valid edit to another field (`short`), as its own patch, and rendered.
  - **Inline editing on the canvas ignores validation:** typing `inline bad` in the Code
    cell saved it at once (`replace /code`); the panel then showed it in red.
  - So validation, like `required`, guides authors in the panel; block code must still
    handle any value.
- **`readOnly`** ✅: the field shows its value and typing changes nothing (nothing sent). Its
  `value` default is written when the panel opens the component (section 3), and the text
  renders like any other field. It's still editable on the canvas if the field carries
  `data-aue-prop` (a text field does), not tested.
- **`aem-tag`** 🔎: the picker showed "No tags found", because this instance has no tags at
  all (`/content/cq:tags` is empty). Testing it needs tags, which are shared across the
  whole AEM instance.
- **Rich text** opens in a dialog (format menu, bold/italic/…, lists, links) and saves on
  *Done*. Emptying a required one is refused, and slips through with the next edit like the
  others.
- **Image picker** ✅: *+ Add* on a `reference` field opens the "Content Advisor" asset
  picker (folders under All Assets; freshly uploaded assets show "Processing…" for a while).
- **`condition`** ✅: a [JSON Logic](https://jsonlogic.com) rule over the component's other
  values, e.g. `{ "===": [{ "var": "classes" }, "advanced"] }` (Field Lab's Note). The
  panel shows the field only while the rule is true, and re-evaluates as soon as the
  other field changes.
  - A **hidden required field is not flagged**: no asterisk, no red, nothing blocked. Once
    shown, it's red at once if empty.
  - **Hiding a field doesn't clear it.** Its stored value stays and **still renders** on
    the page: Field Lab (alias test) in Basic mode publishes "Hidden note". If the block
    shouldn't show it, the block JS must apply the same rule (or authors must clear the
    field before switching).
  - A never-set `classes` evaluates as `null` in the rule.
- **`tab` fields** only group the panel; they render nothing and the xwalk lint ignores them
  📄🔎.
- **Clearing an optional field** saves the removal (property deleted) ✅.
- **Selection can be lost after an edit** ✅: `editor-support.js` replaces the edited
  block. After editing the Callout's Subtitle (selected by clicking the subtitle on the
  canvas) the panel showed "No component selected"; keys typed then went to the editor's
  own keyboard shortcuts (one opened the page in a new tab). Items and blocks selected as
  a whole stayed selected through many edits (Field Lab). Check the panel before typing;
  this matters for anyone automating the editor too.
- **Adding:** on `Main` the Add button inserts a Section at once (it's the only allowed
  child); on a container whose filter allows one component (Field Lab → Field Lab Item)
  it inserts that directly; otherwise a searchable list opens (filtered by the
  section's `filter`) ✅.
- **Publish dialog** ✅: *Publish* opens a dialog with **Live preselected**; pick
  **Preview** for aem.page. "Publish started successfully" confirms; aem.page had the
  change ~15 s later.
- **A locked page can't be published** ✅ (2026-12-10): *Publish → Live* failed with
  "Failed to publish content", details `/bin/replicate` 400 "The page … is locked and cannot
  be replicated. The owner needs to unlock the page first." The lock button sits left of
  *Publish* in the toolbar, which fills in late: a click aimed at *Publish* right after load
  had locked the page (tooltip "Locked by you"). Unlock with the same button, publish again.
  Whether a lock also blocks *Publish → Preview* is untested.
- **A field commits on blur, but only to the selection it was typed for** ✅ (2026-12-12):
  typing in *Text* and then clicking the breadcrumb changed the selection first and the
  value was lost (nothing stored). Leave a field with **Tab**, then check the node.
- **Clicking a small component in the canvas can select its section** ✅: a one-line link in
  the nav's tools section selected the Section, so typing went to the wrong panel. Select
  from the **content tree** when the target is small or nested.
- **Manage Publication (Sites console) also defaults to Live** ✅: *Destination* starts on
  *Publish*; choose **Preview**, and the wizard's title changes to "Manage Publication
  (Preview)". It handles several items at once (a page, the nav and the Metadata sheet went
  together) and warned "Unable to generate preview URLs, please follow the documentation on
  how to configure Preview service": that's the AEM Preview tier, not aem.page, which had
  all three a few seconds later.
- **Deleting** a component asks "The selected component will be permanently deleted" ✅.
  **Undo** (toolbar) brings it back ✅, but as a **new node**: it sends `aue:content-add`
  with the deleted component's properties as the template, and the author created it under
  a new name (`item` instead of `field_lab_item_1351084595`) with a new `jcr:created`.
  Values come back (Count 77 did); anything keyed to the old path (references, analytics,
  translation) doesn't. Child nodes weren't tested.

## 6. Events the canvas receives

The editor dispatches these on the instrumented elements in the page, and they bubble to
`<main>` ✅. Shapes as logged:

| Event | When | `detail` |
|---|---|---|
| `aue:ui-select` | a component is selected / deselected | `{ prop, resource, selected, type }` |
| `aue:content-details` | the panel loads the selected component | `{ content, model, request, response }`; `model` was empty here |
| `aue:content-patch` | a panel field is saved | `{ patch: { name, value }, request, response: { updates: [{ content, … }] } }`, only the changed property |
| `aue:content-update` | rich-text inline edit saved (documented) | like patch, with the updated HTML in `response.updates` 🔎 |
| `aue:content-add` / `-remove` / `-move` / `-copy` | structure changes | request + response with updated HTML 🔎✅ |

- **Read `detail.request.patch`, not `detail.patch`** ✅. The request carries what was
  actually sent, as JSON Patch operations over the component's properties:
  `[{ op: "replace", path: "/count", value: 8 }]`, `{ op: "add", path: "/image", value:
  "/content/dam/…" }`, `{ op: "remove", path: "/tags/0" }`. One save can carry several
  operations (picking an image adds `/image` and `/imageAlt`), and the editor then fires
  one `aue:content-patch` **per changed property**, all with the same request. The
  convenience `detail.patch.{name,value}` can be misleading: when the image was removed
  (`replace /image null`), the event for `image` still showed the old URL.
- **A plain-text inline edit on the canvas** arrives as `aue:content-patch` too, with
  `target.prop` set to the field (`code`, `title`) ✅.
- **Undo after a delete** arrives as `aue:content-add` with the old component as
  `request.content.xwalk.page.template` ✅.
- **Multi-field names** in `patch.name` / `target.prop` ✅: `entries` (adding an entry,
  value `[{ entry: "" }]`), `entries/0/entry` (editing one), `entries/0` (removing one).
- `editor-support.js` listens on `<main>` for the `aue:content-*` events, calls
  `event.stopPropagation()`, and re-renders from `response.updates[0].content`: the parent
  block for an item change, the section for a section change, the whole `<main>` for page
  changes 🔎. If it can't match the element or the response has no content, it
  **reloads the page**.
- **Boilerplate bug (fixed in this repo):** `applyChanges` read `updates.length` without
  checking `updates`, so a response without updates threw instead of reloading, and the
  canvas stayed stale. Fix: `if (!updates?.length) return false;`. Worth carrying into
  every new project made from the boilerplate.
- To log events yourself, listen on `document` in the **capture** phase (see
  [section 9](#9-debugging-recipes)), because `editor-support.js` stops propagation.

## 7. Editor-only code patterns

- **Where:** import it from `editor-support.js` and call it from there. Never from
  `scripts.js`: the published site would load it too.
- **When:** after the page is decorated (wait until every `.section` has
  `data-section-status="loaded"` and every `.block` has `data-block-status="loaded"`;
  anything added to a block before that is decorated as a block row), and again after
  every change `editor-support.js` applies (the block or section was just replaced, so
  anything you added to it is gone).
- **What to read:** the stored content (one `jcr:content.infinity.json` request), not the
  markup, when you need field names: see [section 3](#3-what-is-stored-the-jcr). Read the models
  from the head's model script (`application/vnd.adobe.aue.model+json`), falling back to
  `${codeBasePath}/component-models.json`.
- **Never break the editor:** catch everything and `console.warn`. A login page, "too large"
  or offline should just mean no output.
- **Hide in Preview:** `.adobe-ue-preview .your-aid { display: none; }`.
- **Inside a block, use `isInEditor(element)`** from `scripts/scripts.js` (looks for
  `data-aue-*`) to change behaviour in the editor (e.g. don't write to the URL from inside
  the canvas).
- **Frameworks in blocks** (Preact here): it works when the block has no inline-editable
  content. The editor replaces a block after each change without unmounting it, so clean up
  when `block.isConnected` turns false. Nodes added after the framework's render (like the
  warning box) survive re-renders, because the framework only diffs nodes it created ✅.
- **Templates without a framework** (htm with a DOM `h()`, Product Detail): the same rule.
  The block's own element keeps its `data-aue-*` attributes while its content is replaced,
  so it stays selectable with its properties panel ✅.
- **Modal UI in blocks** (Product Detail's full-screen `<dialog>`): left out in the editor. A
  modal makes the rest of the canvas inert and would cover what the author is editing.

**The required-field check** (`scripts/authoring.js` + `styles/authoring.css`) is the
worked example. To reuse it in another xwalk project:

1. Copy both files.
2. In `editor-support.js`: `import checkRequiredFields from './authoring.js';`, call
   `checkRequiredFields()` at the end of the file and after each applied change
   (`if (!applied) window.location.reload(); else checkRequiredFields();`).
3. Apply the `updates?.length` fix above.
4. Mark fields `"required": true` in the models. No block needs code.

It lists, per block / section / page, the required fields whose stored value is empty
(absent, blank, rich text without text, a list of empties, a multi-field whose entries
are all empty; `0` counts as a value) or, for a required `boolean`, not on, as the editor
requires. It skips fields whose `condition` hides them. Items and default content are listed
in their block's box ("Accordion Item 3 › Answer"), and page fields at the top of `<main>`.
Verified ✅: a new Accordion Item gets a box at once, it shrinks as fields are filled and
goes when the item is deleted, and clicking the box keeps the block selected. On the Field
Lab it lists `Note`, `Required Types A › Tags`, `Required Types A › Enabled`,
`Required Types B › Image` and `Required Types B › Entries`, the problems the content
tree doesn't show.

**Matching the editor** (fixed 2026-12-06, after round 4 showed the gaps):

- A **required `boolean`** counts as missing unless it's `true`. The editor requires it to
  be on ("This is a mandatory switch"), so `false` is a gap, not an answer.
- A **multi-field `container`** is stored as an `entries` node with `itemN` children
  (section 3). It counts as empty when every entry is empty; namespaced properties
  (`jcr:primaryType`) don't count.
- Covered by `drafts/required-check.html` (the Field Lab section: one boolean off, one
  multi-field with two empty entries, each next to a complete item), and verified in the
  editor ✅: the Field Lab box gained `Required Types A › Enabled`, and after *Add* on
  B's Entries (stored `entries: { item0: { jcr:primaryType } }`) it kept listing
  `Required Types B › Entries`.

**Page templates** (`scripts/template-filters.js`, the second worked example): the Add menu
comes from the `data-aue-filter` attribute in the canvas, read from the live DOM ✅. Editor-only
code can swap it per page type, e.g. `section` → `product-page-section` when
`getMetadata('template')` is `product-page`, and must re-apply it after each applied change
(re-rendered sections come back with the default) ✅. The page-properties model follows the
template too: a page with `template: product-page` is rendered with
`data-aue-model="product-page-metadata"` ✅ (📄 `<template>-metadata`), so every template value
needs its model. Details and the AEM comparison: `docs/learning-plan.md`, module 6.

**Content from another page shows read-only** ✅: a page's `.plain.html` (fetched from the
author, e.g. by the Fragment block or `scripts/template-layout.js`) has no `data-aue-resource`,
so what it renders can't be selected in the canvas; only the host page's own instrumented
content can. On the author host, a site-relative path such as `/products/product.plain.html`
resolves to `/content/<site>/products/product.plain.html` ✅, so the same path works in the
editor and on aem.page.

## 8. Content modeling consequences

- **Content goes in grouped cells or one-field cells; key-value is for configuration** 📄
  (Adobe's `ue-component-model` skill: key-value "only for configuration-style blocks").
  Interface labels of an application block (the Product Browser) count as configuration.
- **No hidden fallbacks in block JS for authorable text.** Make the field required, give
  it a template default, and let the block leave out what has no text: no empty labels,
  links or buttons. A fallback hides the author's change ("I cleared it, it's still
  there"), doubles the default (template + JS) and can't be translated.
- **Settings may keep a JS default** (page size, limits) when they're validated values,
  not text.
- Adding a required field to an existing model leaves existing components empty: plan a
  pass through the pages, and let the page-wide check show where.
- See the cheatsheet's "Change safety" table for renames, removals and reordering.

## 9. Debugging recipes

**Get a console in the page frame:** open devtools on the editor tab, and in the console's
context menu (top left, "top") pick the frame whose URL is `/content/<site>/<page>.html`.

**Page state at a glance:**

```js
({
  modelScript: document.querySelector('script[type="application/vnd.adobe.aue.model+json"]')?.src,
  codeBasePath: window.hlx?.codeBasePath,
  mode: document.documentElement.className, // adobe-ue-edit / adobe-ue-preview
  components: document.querySelectorAll('[data-aue-model][data-aue-resource]').length,
})
```

**Everything stored for the page:**

```js
const path = location.pathname.replace(/\.html$/, '');
const content = await fetch(`${path}/jcr:content.infinity.json`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : r.status));
```

**One component's stored values** (from its element):

```js
const el = document.querySelector('.callout[data-aue-resource]');
await fetch(`${el.dataset.aueResource.replace(/^urn:aemconnection:/, '')}.json`,
  { cache: 'no-store' }).then((r) => r.json());
```

**The raw HTML the author sends** (before decoration), to compare with the canvas:

```js
const raw = new DOMParser().parseFromString(
  await fetch(location.pathname, { cache: 'no-store' }).then((r) => r.text()), 'text/html');
raw.querySelector('.callout').outerHTML;
```

**Log the editor's events:**

```js
window.aueLog = [];
['ui-select', 'content-details', 'content-patch', 'content-update', 'content-add',
  'content-remove', 'content-move', 'content-copy'].forEach((name) => document
  .addEventListener(`aue:${name}`, (e) => window.aueLog.push({ type: e.type, detail: e.detail }), true));
// edit something, then: window.aueLog
```

**Recently changed nodes** (to check an experiment changed only what you meant to):

```js
const changed = [];
(function walk(node, path) {
  Object.entries(node).forEach(([k, v]) => { if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${path}/${k}`); });
  if (Date.now() - Date.parse(node['jcr:lastModified']) < 15 * 60 * 1000) changed.push(path || '/');
}(content, ''));
changed;
```

**Testing editor-only code locally:** a page in `drafts/` that mimics the canvas: editor
attributes in the markup, the model script in the head, `editor-support.js` loaded by the
page, and a small `fetch` stand-in that answers the `infinity.json` request from a fixture
file. See `drafts/required-check.html` (start `aem up --html-folder drafts`).

**Experiments on real content:** note the values you change before changing them, type
them back exactly afterwards, and check `jcr:lastModified` (the recipe above) to be sure
nothing else changed.

## 10. Still unverified

Round 5 (2026-12-06) answered the field types, validation, `readOnly`, undo and aem.page
rendering. Left:

- ❓ `aem-tag`: needs tags on the instance (none exist here; tags are instance-wide).
- ❓ `multiselect` with multi-field **off** (documented: comma-separated text). It's a
  site-wide switch (`public.xwalk` in the site config, formerly `xwalk.json`), so testing it changes every block's markup: do it on a
  separate site.
- ❓ `displayFormat` / `valueFormat` on `date-time`.
- ❓ Rich text with `data-richtext-prop` edited on the canvas (the `aue:content-update`
  path), and whether its required / validation checks are skipped like plain text.
- ❓ *Publish → Live* on a page never previewed (not tried on purpose: this project
  publishes to Preview only).
- ❓ How to deliver non-image assets (PDFs) on Edge Delivery.

When one is answered, move it into the right section above with ✅ and the date.

## 11. The Field Lab block

`blocks/field-lab/` is a learning tool, kept on `/content/aem-eds-test/index` (last
section) as a reference. It leaves the authored rows and cells untouched (so the editor can
select and edit them) and prints under each row the HTML of every cell, without the
editor's `data-aue-*` attributes, plus the field names those attributes carried (`← title`).
A caption shows the block's classes. It works the same in the editor, on aem.page and
locally (`drafts/field-lab.html`).

- **Model:** block fields `classes` (Mode: Basic `""` / Advanced `advanced`), `title`
  (required), `note` (required, shown only in Advanced mode), `tags` (multiselect, labels
  differ from values); items with `flavor` (select), `enabled` (boolean, no default),
  `date` (date-time), `count` (number). Two more item types test `required` per field
  type: *Required Types A* (`count` number, `flavor` select, `tags` multiselect, `enabled`
  boolean) and *Required Types B* (`image` reference + `imageAlt`, `link` aem-content +
  `linkText`, `entries` multi-field container of `entry` texts), all required. Round 5
  added *Field Types C* (`when` date-time with time, `notes` textarea, `choices`
  checkbox-group, `size` radio-group), *Field Types D* (`code` with a pattern, `short` with
  a length range, `amount` with a number range, `fixed` read-only with a default) and
  *Field Types E* (`topics` aem-tag, `document` non-image reference, `body` required rich
  text, `at` time). A second definition, `field-lab-alias`, shares the template name.
- **On the page:**
  - *Field Lab*: Advanced, Note left **empty on purpose** (a live example of the
    required-field box), Tags Red + Blue; item 1 all set (Dark chocolate, on, 6 Dec 2026,
    3), item 2 the edge cases (Vanilla, switched on then off = `false`, no date, 0), item 3
    never touched; Required Types A with 8, Dark chocolate, **no tags** and Enabled
    **`false`** (both left by the experiments); Required Types B with the image (alt text
    set), the link `https://www.aem.live/` ("AEM docs", a live example of the editor-only
    link rewrite) and **one empty entry**; Field Types C, D and E filled (E's document is
    `dummy-pdf.pdf` from another folder, no tags). The four empty required fields (Note,
    A › Tags, A › Enabled, B › Entries) are live examples for the box;
  - *Field Lab (alias test)*: Basic, with a Note typed while Advanced: hidden in the panel,
    still rendered.
- **To test a new field type:** add it to `_field-lab.json` (the xwalk `max-cells` lint
  allows 4 cells per model, `classes` included: add a model or a second item type if
  needed), `npm run build:json`, push, add or edit a Field Lab in the editor, and read the
  printed markup; *Publish → Preview* and compare with `<page>.plain.html` on aem.page.

## Sources

- [Content modeling for AEM authoring](https://www.aem.live/developer/component-model-definitions)
- [Creating blocks instrumented for the Universal Editor](https://www.aem.live/developer/universal-editor-blocks)
- Adobe Experience League: Universal Editor *field types*, *events* and *attributes and types*
  references, and *publishing* (pre-publish checks)
- [aem-boilerplate-xwalk](https://github.com/adobe-rnd/aem-boilerplate-xwalk):
  `scripts/editor-support.js`, `scripts/editor-support-rte.js`, `scripts/aem.js`; PR #81
  ("Authoring Governance") for editor-only code reading the author session
- [eslint-plugin-xwalk](https://github.com/adobe-rnd/eslint-plugin-xwalk) rules
- Adobe's agent skills: [adobe/skills](https://github.com/adobe/skills)
  (`aem-edge-delivery-services:ue-component-model`)
