# Content modeling cheatsheet: from Universal Editor model to EDS markup

How to predict the HTML that AEM renders from a block model, and how to design models that don't break later.
Keep it open while writing a `_<block>.json`. For how the editor itself behaves (panel,
stored content, events, editor-only code), see the [Universal Editor reference](universal-editor-reference.md).

**Legend:** ✅ confirmed in docs or source (see [Sources](#sources)) · 🧪 not yet confirmed on this project, see [Open questions](#11-open-questions-to-verify-on-this-project)

---

## 1. Rule zero

> **The block's HTML is generated from the *current* model at render time, in field order.**
> **aem.page and aem.live serve a *snapshot* taken at preview or publish time. Code goes live everywhere the moment you push.**

So any model change can leave different instances of one block with **different HTML** at the same time:
- what AEM author and the Universal Editor render now;
- what pages published before the change still serve.

Design models so the JS doesn't care. Section 8 shows which changes are safe.

---

## 2. The three files of a block

```
blocks/<name>/_<name>.json
├── definitions[]  → what the Universal Editor offers under "Add"
│     id: "callout"                       (used by filters)
│     template.name: "Callout"            (label of the instance)
│     template.model: "callout"   ───────────────┐
│     template.filter: "cards"    ───────┐       │
│     template.<field>: <default value>  │       │  (e.g. "classes": "info")
├── models[]  ← id "callout"  ───────────┼───────┘  the fields (the markup is decided here)
└── filters[] ← id "cards"   ────────────┘          which children a container accepts
```

Then:
- Add the block id to the **section filter** in `models/_section.json`, or authors can't add the block anywhere.
- Run `npm run build:json` to merge everything into the root `component-*.json` files, which are what the Universal Editor reads.
- Use the same name for the folder, the definition `id`, the `model` id and the template `name` (kebab-case and Title Case). The block's class name, and so the `blocks/<name>/` folder that gets loaded, comes from that name. Keep them identical and you never have to think about it.
- Always use `resourceType: core/franklin/components/block/v1/block`, plus `/block/item` for container children. Custom resource types are not supported (lint: `no-custom-resource-types`). ✅

---

## 3. Predict the rows in 30 seconds

Go through the model's fields **top to bottom**:

```
for each field, in order:
  component is "tab"                          → nothing (UI only, panel tab)                    ✅
  container without multi:true                → treat its fields as if they were inline          ✅
  name is "classes" or "classes_*"            → class(es) on the block div, NO row              ✅
  name ends in Alt|Text|Title|Type|MimeType
      AND the base field exists (image → imageAlt)
                                              → merged into the base field, NO row              ✅
  name is "group_field" and group already seen → appended into that group's cell, NO new row   ✅
  anything else (incl. the first field of a group) → NEW ROW with ONE cell                     ✅
```

**Rows = fields − tabs − `classes*` − collapsed suffix fields − (every field of a group except the first)**

Example: `image, imageAlt, text` → **2 rows**. `classes, content_title, content_titleType, content_text` → **1 row**.

---

## 4. Field names: the naming *is* the markup

### Suffixes (field collapse), case-sensitive ✅

| Suffix | Merges into `<base>` as | Example |
|---|---|---|
| `Alt` | `alt` of the image | `image` + `imageAlt` → `<img alt="…">` |
| `Text` | text of the link. **A reference with a `…Text` field is ALWAYS a link, even if it's an image** | `link` + `linkText` → `<a>Read more</a>` |
| `Title` | `title` attribute of the link | `link` + `linkTitle` → `<a title="…">` |
| `Type` | heading level (`h1`–`h6`) **or** link style (`primary` → `<strong><a>`, `secondary` → `<em><a>`) | `title` + `titleType: h2` → `<h2>` |
| `MimeType` | tells type inference what the reference is (e.g. render an absolute URL as `<img>`) | `asset` + `assetMimeType` |

**Traps:**
- A suffix **without** its base field doesn't collapse; it stays its own field. Lint flags it (`no-orphan-collapsible-fields`). So `subTitle` with no `sub` field is a lint error. Use `subtitle` (lowercase t) instead.
- An **accidental** match **does** collapse. If a model has both `content` and `contentType`, `contentType` disappears into `content`.
- `imageText` (meant as a caption) turns the image into a **link**. Call it `caption` instead.

### Groups (element grouping) ✅
- `group_field`: every field with the same `group_` prefix lands, in order, in **one cell**. Suffixes still collapse inside the group (`cta_link` + `cta_linkText`).
- A field named exactly like an existing group's name joins that group. You can therefore start grouping later **without migrating content**.
- **A group keeps no field names.** The published HTML is just a flat run of elements, so JS and CSS can only tell fields apart by **element type** or **order inside the cell**. Give every field in a group its own element type: two fields that both render as `<p>` can't be told apart. For example, use `subtitle` + `subtitleType: h4` instead of plain text. `data-aue-prop` doesn't help, because it exists only in the Universal Editor.
- **If JS reads order inside a group, make the anchor field `"required": true`.** For example, the callout's title must be filled, so the first heading is always the title and a heading right after it is the subtitle. An optional anchor makes the order ambiguous: with the title empty, the subtitle would become the first heading. Validation only applies when editing in the Universal Editor; existing content isn't changed, so keep a fallback in JS.
- Plain `text` inside a group renders as `<p>`. aem.live's teaser example shows `teaserText_subtitle` becoming `<p>…</p>`. ✅
- **Adding a field to a group is safe:** existing instances render exactly as before, and the new element just isn't there. Its position in the model decides where it appears inside the cell.

### Allowed names (lint `invalid-field-name`) ✅
Start with a letter; then only letters, digits, `_`, `-`, `:`; **at most one `_`** and **at most one `:`** (`jcr:title` is fine). No spaces.

### Reserved names: names that trigger behaviour ✅
Most field names just become a row, a cell or a `<meta>`. These do more, because something reads them **by name**: the AEM renderer (author and editor HTML), the EDS pipeline (the aem.page / aem.live `<head>`), `aem.js`, or the boilerplate's blocks. Any other name does nothing by itself: a page field called `pageType` only becomes `<meta name="pagetype">`, and only your code gives it a meaning.

| Name | In which model | Read by | Effect |
|---|---|---|---|
| `classes`, `classes_<name>` | block, item | renderer | block classes and no row; on an item, an option cell (see 6c) ✅ |
| `<base>Alt`, `Text`, `Title`, `Type`, `MimeType` | any | renderer | merged into `<base>`, no row (see Suffixes above) ✅ |
| `<group>_<field>` | any | renderer | one cell per group (see Groups above) ✅ |
| `style` | section | `aem.js` `decorateSections()` | section classes (comma-separated values); every **other** section field becomes a `data-<name>` attribute ✅ |
| `template` | page | renderer **and** `aem.js` | the editor's page-properties model is **`<value>-metadata`** (`<body data-aue-model="product-page-metadata">`), and `<body>` gets the value as a class ✅ (this project, 2026-12-06) |
| `theme` | page | `aem.js` | `<body>` class, like `template`, comma-separated values allowed ✅ |
| `jcr:title` | page | renderer, EDS | `<title>`, `og:title`, `twitter:title`; without it, the first `<h1>` ✅ |
| `jcr:description` | page | renderer, EDS | `description`, `og:description`, `twitter:description`; without it, the first paragraph of 10+ words ✅ |
| `nav`, `footer` | page | `header.js`, `footer.js` | path of the nav / footer fragment to load instead of `/nav`, `/footer` ✅ |
| `canonical`, `image`, `tags`, `title:suffix`, `html-title:suffix`, `html-lang`, `hreflang:<lang>`, `json-ld` | page | EDS | special head handling (canonical link, `og:image`, `<html lang>`, …) ✅ docs · 🧪 not tried from a page model here |

**How `template` picks the model**, step by step: the field only writes the string (`template = product-page` on `jcr:content`); the renderer turns it into `data-aue-model="product-page-metadata"`; the editor looks that id up in `component-models.json`. So:
- every option needs a model with the matching id (`cms-page-metadata`, `product-page-metadata`; share the fields with a `"..."` reference), or the page loses its properties panel;
- every one of those models must contain the `template` field, or a page can't be switched back.

**`template` is not `cq:template`.** Every page also has `cq:template = /libs/core/franklin/templates/page`: the AEM template it was created from, a classic AEM concept. `template` is a plain property that EDS reads.

AEM also writes metadata nobody models: `modified-time`, `published-time` (and `cq-tags` from `cq:tags`). Don't reuse those names for fields.

---

## 5. Value → element (type inference)

| UE component | Stored | Rendered in the cell |
|---|---|---|
| `text` | string | plain text. In the browser, `wrapTextNodes()` wraps it in `<p>` ✅ |
| `text` + `<name>Type` (`h1`–`h6`) | string | `<hN>text</hN>` ✅ |
| `richtext` | HTML | the HTML as written (`<p>`, `<ul>`, `<h2>`…) ✅, except that a single paragraph arrives without its `<p>` (`wrapTextNodes()` adds it back) ✅ |
| `textarea` | text with line breaks | plain text, HTML escaped, **line breaks collapsed to spaces** ✅: not for formatted text |
| `reference` (image asset) + `…Alt` | path | `<picture><img src alt></picture>` ✅ (aem.page: `./media_<hash>` sources, `width`/`height`; the editor shows a Dynamic Media URL) |
| `aem-content` / reference to a non-image / a value starting `http(s)://` or `#` | path or URL | `<a href>…</a>`, using `…Text`, `…Title`, `…Type` if present ✅. ⚠️ A non-image reference (PDF) publishes its `/content/dam/…` path, which **404s** on aem.page / aem.live ✅. In the editor only, links to any `*.aem.live` / `*.aem.page` page that exists in this site point to this site's page ✅ |
| `select` | one value | the option's **value** as plain text (`dark-chocolate-value`), never its label ✅. The `classes` field becomes a block class instead ✅ |
| `multiselect`, `aem-tag`, anything `multi: true` | array | with multi-field **on** (this repo): `<ul><li>value</li>…</ul>` ✅ (values, not labels). With it off: `a,b,c` (comma-separated), unless the first value is an image, link or richtext 📄 |
| `boolean` | boolean | as a plain field: the text `true` or `false`, or an empty cell if never set ✅ (switching off stores `false`). As `classes_<name>` on a block: `true` adds the `<name>` class ✅. As `classes_<name>` on a container item: `<name>` is added to the item's option cell ✅ (see 6c). In the page model: `<meta content="true">` ✅ |
| `number` | number | plain digits, e.g. `12`, `3`, and `0` (zero is rendered) ✅ |
| `date-time` (`valueType: "date"`) | JCR Date | ISO 8601 in UTC, `2026-12-06T00:00:00.000Z` ✅: format it in JS (`timeZone: 'UTC'` for calendar dates) |
| `date-time` (`valueType: "date-time"` / `"time"`) | string | as stored, **no timezone**: `2026-12-06T09:30:00`, `14:30:00` ✅ (the time the author typed, unconverted) |
| `checkbox-group` (`valueType: "string[]"`) | array | like a multiselect: `<ul><li>value</li>…</ul>` ✅ |
| `radio-group` | one value | the value as plain text ✅ |
| `tab` | — | nothing; it only groups fields into tabs in the properties panel ✅ |
| `container` with `multi: true` | child nodes `entries/item0`, `item1`… (not an array) ✅ | multi-field rendering; **off by default** for xwalk, needs a config flag ✅. **This repo turns it on** in the site config's `public.xwalk` (`multi-field.enabled: true`, served at `/config.json`; formerly `xwalk.json` in the repo): `<ul><li>first</li><li>second</li></ul>`, an empty entry renders `<li></li>`, each `<li>` is editable on the canvas ✅ |

**Restricting an `aem-content` picker** (tested 2026-12-07 on the product link fields):
- The only option is `"validation": { "rootPath": "/content/…" }`. There is **no filter by
  type** (pages only, folders only), unlike the classic Touch UI pathfield's `filter` or
  `nodeTypes`. Only `aem-content-fragment` filters by type, via `allowedModels` and
  `allowedModelTagIds` 📄.
- `rootPath` scopes the **picker**: it opens at the root, the folder tree starts there and
  there is no way above it ✅. Here the picker listed only pages; DAM was not reachable from it.
- It does **not** validate typed values: `/content/dam/rootpath-test` typed into the field
  saved to the node with no warning ✅. So treat it as navigation help, not a guard; the block
  code must still cope with any value.
- It is a literal path in the shared `component-models.json`, so a second site on the same
  code (repoless) would get a picker rooted in the first site's tree.

**A setting that is the same on every page doesn't belong on a block** (from the product
links review, 2026-12-07). Put it in the site's **Metadata sheet** instead: in the Sites
console, Create → Page → *Metadata* template at the site root, a `url` column plus one
column per setting, row `/**`. Preview it (`/metadata.json`) and every page on aem.page gets
`<meta name="<column>" content="…">`, pages from the json2html overlay included, without
re-previewing them ✅; code reads it with `getMetadata('<column>')`. Two limits: the cells are
plain text, so authors type public paths (`/products`), not AEM paths, and the editor never
sees the value (AEM renders the head on the author), so anything the canvas needs must stay
a block field.

Other component types exist (`aem-content-fragment`, `aem-experience-fragment`; `aem-tag` is untested here because the instance has no tags). Check the Adobe field-types page in [Sources](#sources) before relying on how they render.

---

## 6. The block shapes

### a) Simple block: one field per row
```text
fields:  image (reference) · imageAlt (text) · text (richtext)
```
```html
<div class="hero">
  <div><div><picture><img src="…" alt="…"></picture></div></div>
  <div><div><h1>Welcome</h1></div></div>
</div>
```

### b) Grouped block: few cells, semantic content (the default choice for content blocks)
```text
fields:  classes (select)
         content_title (text) · content_titleType (select)
         content_subtitle (text) · content_subtitleType (select) · content_text (richtext)
         content_link (aem-content) · content_linkText (text) · content_linkType (select)
```
```html
<div class="callout success">
  <div><div><h2 id="…">Title</h2><h3 id="…">Subtitle</h3><p>Text</p><p><strong><a href="…">CTA</a></strong></p></div></div>
</div>
```

### c) Container block: rows are items, cells are their fields
Definition with `template.filter`; one item definition with `resourceType …/block/item` and a model; a filter listing the item.
```html
<div class="cards">
  <div><div><picture>…</picture></div><div><p>Card 1</p></div></div>   ← item 1
  <div><div><picture>…</picture></div><div><p>Card 2</p></div></div>   ← item 2
</div>
```
- The container's **own** fields render first, one row each, in a single column. ✅
- `classes` / `classes_*` on an **item** render as an extra **cell**, in model order, holding the item's name first, then the active options, comma-separated ✅ (accordion, this project).
- That cell is **always there** once the item model has a `classes*` field, even with every option off, because the name is always in it. Read options by content (split on commas, drop the name), never as a class on the row.

```html
<div>                                   ← item row
  <div>Question</div>                   ← text: bare text (wrapTextNodes adds <p> in the browser)
  <div><p>Answer…</p></div>             ← richtext
  <div>accordion-item, open</div>       ← classes_open on; just "accordion-item" when off
</div>
```

### d) Key-value block: settings read by name
`"key-value": true` in the definition template.
```html
<div class="product-list">
  <div><div>category</div><div>smartphones</div></div>
  <div><div>limit</div><div>8</div></div>
</div>
```
Read it in JS with `readBlockConfig(block)`. Models used **only** as key-value don't count against the 4-cell lint limit. ✅

### e) Columns: layout, not modeling
Only `rows`, `columns`, `classes` / `classes_*` are allowed; cells hold default content. ✅

### f) Section model → section metadata
Fields render as a `section-metadata` block. `decorateSections()` turns `style` into **section classes** and everything else into `data-*` attributes, then removes the block. ✅ See [Reserved names](#reserved-names-names-that-trigger-behaviour-).

### g) Page model → `<head>`
Fields become `<meta name="<field>" content="…">`; read them with `getMetadata('<field>')`. Use the `page-metadata` model, or `<template>-metadata` for per-template fields. ✅ Some names are reserved (`template`, `theme`, `jcr:title`, `nav`…), and `template` also chooses which of those models the editor uses: see [Reserved names](#reserved-names-names-that-trigger-behaviour-).

---

## 7. Reading the markup in JS

| Situation | Pattern | Example |
|---|---|---|
| Cells you can tell apart by **content** | query by element, not position | `block.querySelector('picture')`, `block.querySelector('h1,h2,h3')` |
| One grouped cell | decorate the semantic HTML in place | see `blocks/callout/callout.js` |
| Rows with fixed meaning (stable model) | destructure, but treat each one as optional | `const [mediaRow, textRow] = block.children;` then `if (textRow) …` |
| Container items | loop over rows | `[...block.children].forEach((row) => …)` (see `cards.js`) |
| Settings by name | key-value + `readBlockConfig` | `const { category, limit } = readBlockConfig(block);` |
| Variants | block classes | `block.classList.contains('warning')` |

What `readBlockConfig` returns for each value cell ✅ (source: `scripts/aem.js`):
- **Key:** the first cell's text run through `toClassName()`, so `"Max Items"` → `max-items`.
- **Value:**
  - one `<a>` → `href`; several → an array;
  - otherwise one `<img>` → `src`; several → an array;
  - otherwise one `<p>` → its text; several → an array of texts;
  - otherwise the cell's text.

**Universal Editor rules:**
- Prefer **decorating in place** (add classes and attributes, wrap or insert elements) over rebuilding. Then the authored elements keep their `data-aue-*` attributes and authors can still click them.
- If you **must** replace an element, carry the attributes across with `moveInstrumentation(from, to)` from `scripts/scripts.js` (see `cards.js`).
- `wrapTextNodes()` already moves the attributes from a cell to the `<p>` it creates. ✅
- `decorate()` must work when run again on fresh markup: `editor-support.js` replaces the block and decorates it again after every edit. ✅

---

## 8. Change safety

| Change | JCR content | Markup (author/UE and new publishes) | Old snapshots on aem.live | Verdict |
|---|---|---|---|---|
| Add a field **to an existing group** | untouched | one more element in the same cell | element missing | ✅ safe |
| Add a field **at the end** | untouched | one more row at the end | row missing | ✅ safe if JS treats it as optional |
| Insert a field **in the middle** / reorder | untouched | later rows shift | old order | ❌ breaks position-based JS |
| **Rename** a field | old property orphaned, new one empty | value disappears | old value | ❌ needs a content migration (like renaming a dialog `name` in classic AEM) |
| **Remove** a field | value stays in JCR | row disappears, later rows shift | row present | ⚠️ safe only if JS doesn't rely on positions |
| Change the component type (e.g. text → richtext) | value kept | markup changes (bare text → `<p>`) | old markup | ⚠️ check the JS |
| Remove a `classes` option | old value kept | old class still rendered | old class | ⚠️ JS and CSS need a fallback (callout defaults to `info`) |
| Rename the block (id / name) | existing instances keep the old name | old class → old folder (404) | old class | ❌ existing blocks lose their JS and CSS |

| Add a **required** field | untouched | row missing on existing instances | row missing | ⚠️ existing instances stay empty: `template` defaults only fill new ones, and `required` only blocks saving an empty value, not publishing |

> The safe changes all **add**. Breaking changes need a plan: migrate the content (or update it in the Universal Editor), republish the affected pages, and accept both HTML structures in the meantime.

---

## 9. Checklist before writing a model

1. **Sketch the final HTML first.** What would an author write as plain rich text? That's the target (David's Model: semantic content, not one field per pixel).
2. **Content or configuration?** Content → grouped semantic cells. Settings your JS reads (API category, limit, sorting) → key-value.
3. **At most ~4 cells.** Lint enforces 4 for non-key-value models (`max-cells`). Note that the rule also counts `classes` as one, even though it renders no row. ✅
4. **Variants go in `classes`** (select or multiselect, or `classes_<flag>` booleans), never as a content field.
5. **One element type per field inside a group** (heading, paragraph, link, image). If two fields would both render as `<p>`, merge them into one richtext field or give one of them a `…Type`.
6. **Use field collapse** for anything that's an attribute (alt, link text, link title, heading level, button style).
7. **Put defaults in the definition template** (`"classes": "info"`), so a new instance looks right straight away. The template is written once, at creation; a model field's `value` is the panel's default.
   - **Mark what must be filled `"required": true`** instead of hardcoding fallbacks in the JS. The panel marks it red when empty and refuses an empty text, number or link, but images, multiselects and multi-fields can be emptied, a refused value slips through with the next edit, fields that never had a value stay empty (blocks created before the field existed), and publishing is never blocked, so the editor shows a warning box on the block too (`scripts/authoring.js`). A field with a `condition` (JSON Logic, shown only while the rule is true) isn't missing while it's hidden.
8. **Plan for growth:** put fields that will grow into a group now, and add new ungrouped fields only at the end.
9. **Add the block to the section filter** (or to a container's filter).
10. **Mind the reserved names** ([section 4](#reserved-names-names-that-trigger-behaviour-)): suffix collisions, `classes`, at most one `_` in blocks; `style` in sections; `template`, `theme`, `jcr:title`, `nav`, `footer` and the EDS special metadata in pages. Pick a reserved name only for its effect.
11. **Write a test page** in `drafts/<block>.html` with the predicted HTML, including the edge cases (missing fields, extra rows, no variant).

---

## 10. The verification loop

Merge the `_*.json` files into the root `component-*.json` files, then lint, which includes the xwalk model rules (on Windows, see the note below):

```powershell
npm run build:json
```

```powershell
npm run lint
```

Push a branch, then author one instance in the Universal Editor with `?ref=<branch>` and preview it.

The real HTML your JS receives:

```powershell
curl.exe -s https://<branch>--eds-ue--mariodeda.aem.page/<page>.plain.html
```

The same content as a table, with rows and cells at a glance:

```powershell
curl.exe -s https://<branch>--eds-ue--mariodeda.aem.page/<page>.md
```

To see **where `data-aue-*` ends up**, view the page source inside the Universal Editor iframe. That page comes from AEM author, not aem.page.

> Windows note: with `core.autocrlf=true`, `npm run lint` reports a `linebreak-style` error for every line. To check only the real problems, run `npx eslint . --rule "linebreak-style: off"`. The permanent fix is `git config core.autocrlf input`.

---

## 11. Open questions to verify on this project

Tick these off as we verify them, and move the answers into the sections above. To test a field type yourself, use the **Field Lab** block (see the [Universal Editor reference](universal-editor-reference.md#11-the-field-lab-block)).

- [x] Does an **empty field** still render an empty row or element? → depends on the shape (tested 2026-12-06). Grouped cell: the element is **omitted** (no empty `<h4>`). Its own cell: the cell **stays, empty** (`<div></div>`), so positions hold. Key-value: **no row**. Clearing a field deletes the property, so "cleared" = "never filled".
- [x] How does a plain **`boolean`** field inside a block render? → the text `true` / `false`, or an empty cell when never set (Field Lab, 2026-12-06).
- [x] Does the block **class** come from the definition `id` or the template `name`? → the template **`name`** (`field-lab-alias` with name "Field Lab" renders `class="field-lab"`); the id only appears as `data-aue-component`.
- [x] What exact HTML does **`classes` on a container item** produce? → an extra cell `item-name, option…`, always present (see 6c).
- [x] How do **`select`**, **`number`** and **`date-time`** values render (format)? → select: the value (not the label); number: digits, `0` included; date-time: ISO 8601 in UTC (see section 5).
- [x] Where exactly do the **`data-aue-*`** attributes sit for grouped cells? → on **each element** (`<h2 data-aue-prop>`, `<p data-richtext-prop>` on every rich-text paragraph, `<a data-aue-prop="…Text">`); the cell `<div>`s have none. A cell with a single text field gets `data-aue-prop` on the cell `<div>` itself. Key-value rows have none.
- [x] Does **`required`** block publishing? → no, it's a properties-panel validator only (Adobe's list of pre-publish checks doesn't include it).
- [x] Can an author **clear** a required field? → it depends on the type, and **required is a hint, not a constraint** (tested 2026-12-06, Field Lab's Required Types A/B). Text, rich text, number and links: the empty value is refused at that moment. A required **boolean** must be **on** (off is refused). Images, multiselects and multi-fields **can be emptied** (saved, panel turns red or shows only the asterisk). And any refused empty value is **sent along with the next change to another field of the same component**, then saved. See the [Universal Editor reference](universal-editor-reference.md#5-the-properties-panel), section 5.
- [x] Do **validation rules** (`regExp`, `minLength`/`maxLength`, `numberMin`/`numberMax`, `customErrorMsg`) hold? → only in the panel: invalid values are refused there, but slip through with the next edit to another field, and **editing on the canvas skips every check**, `required` included (tested 2026-12-06).
- [x] Does **`readOnly`** work? → yes in the panel (typing does nothing); its `value` default is written when the panel opens the component.
- [x] Does **undo** restore a deleted component? → its values yes, but as a new node with a new name and path.
- [x] Does the editor show problems in the **content tree**? → no: no icon on components with empty required fields; red only appears in the panel for the selected component. The page-wide check (`scripts/authoring.js`) is the only overview.
- [x] Does an **empty key-value field** render a row in the editor? → no, the row disappears, as on aem.page (tested 2026-12-06).
- [x] Is a required field hidden by its **`condition`** still flagged by the editor? → no: hidden means no asterisk, no red, nothing blocked. But a hidden field **keeps its value, which still renders** (see the [Universal Editor reference](universal-editor-reference.md), section 5).
- [x] Does an empty required field block **publishing**? → no, tested: it published to Preview with no warning (2026-12-06).
- [x] Does a page field named **`template`** choose the page model? → yes: `template = product-page` renders `<body data-aue-model="product-page-metadata">` and the panel shows that model; the canvas reloads when it changes (tested 2026-12-06). See [Reserved names](#reserved-names-names-that-trigger-behaviour-).
- [x] When is a model field's **`value`** default stored? → on the component's first save from the panel (any edit), with `modelFields`; a never-edited component lacks it (a new item had no `classes_open`, an edited one has `false`).

---

## Sources

- aem.live: [Content modeling for AEM authoring](https://www.aem.live/developer/component-model-definitions): type inference, field collapse, element grouping, block shapes, page and section models
- aem.live: [Special metadata properties](https://www.aem.live/docs/special-metadata-properties): `canonical`, `description`, `image`, `title`, `tags`, `html-lang` and the rest
- aem.live: [Creating blocks instrumented for the Universal Editor](https://www.aem.live/developer/universal-editor-blocks): the three-step block workflow, `moveInstrumentation`, `?ref=<branch>`
- aem.live: [David's Model (take 2)](https://www.aem.live/docs/davidsmodel): modeling principles
- Adobe: [Universal Editor field types](https://experienceleague.adobe.com/en/docs/experience-manager-cloud-service/content/implementing/developing/universal-editor/field-types): every `component` type and field option (validation, conditions, required)
- Lint rules: `node_modules/eslint-plugin-xwalk` (`max-cells`, `invalid-field-name`, `no-orphan-collapsible-fields`, `no-duplicate-fields`, `no-custom-resource-types`). The `max-cells` source implements the cell counting from section 3.
- `scripts/aem.js`: `readBlockConfig`, `wrapTextNodes`, `decorateSections`, `toClassName`
