# Universal Editor reference: how it really behaves (EDS + xwalk)

What we know about the Universal Editor (UE) with Edge Delivery Services and AEM authoring
(the xwalk boilerplate), gathered in one place so it can answer questions on this project
and on future EDS + UE projects. Most of it was checked in a real editor. The rest comes
from Adobe's documentation or the boilerplate's source, and each fact says which.

**Legend:** ✅ seen in the editor (AEM as a Cloud Service author, 2026-12-06, page
`/content/aem-eds-test/index`) · 📄 Adobe documentation · 🔎 boilerplate source code ·
❓ not verified yet (see [section 10](#10-still-unverified)).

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
- **The head carries the editor's configuration** ✅:
  `<script type="application/vnd.adobe.aue.model+json" src="/content/<site>.resource/component-models.json">`,
  the same for the component definitions and filters, and the
  `urn:adobe:aue:system:aemconnection` meta. This is the model copy the editor uses: read it
  rather than guessing a path.
- **`editor-support.js` is injected by the author**, not by our code ✅:
  `<script src="/content/<site>.resource/scripts/editor-support.js" type="module">`, after
  `scripts.js`. It never reaches aem.page / aem.live, so it's the place for editor-only code.
  It can run before the blocks are decorated.
- **Mode classes on `<html>`:** `adobe-ue-edit` in Edit mode ✅, `adobe-ue-preview` in
  Preview mode 📄. Hide editor-only aids under `.adobe-ue-preview` rather than showing them
  only under `.adobe-ue-edit`, so local test pages (neither class) still show them.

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
  naming components in messages.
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
- **Each saved node records its model** ✅: `model: "callout"` and `modelFields`, a snapshot
  of the fields with their types (`["content_title@text", "page-size@number", …]`).
  - Nodes created from a template and **never edited** have `model` but **no
    `modelFields`**. So the model JSON, not `modelFields`, is the reference for which fields
    exist.
  - Default content (`title`, `text`) has **no `model` property**; its model is only in
    `data-aue-model` on the page.
- **When defaults are written:**
  - The definition's **`template`** values are written **once, when the component is
    created** 📄✅. Fields added to a model later stay empty on existing components.
  - A model field's **`value`** (the form default) is written on the component's
    **first save from the panel**, any edit, together with `modelFields` ✅ (observed). Before
    that it's absent: a new Accordion Item had no `classes_open`; an item that had been
    edited in the panel stores `classes_open: false`, the model's `value`.
  - Code reading stored values must treat a missing property like the default.

## 4. What the editor renders for empty fields

Seen in the HTML the author sends to the canvas ✅. Published pages are rendered from the
same content by the same rules; the key-value case was also checked on aem.page:

| Block shape | Field empty or cleared | Consequence for block JS |
|---|---|---|
| **Key-value** (`"key-value": true`) | the **row disappears** | read by name; a missing key = not set |
| **Grouped cell** (`group_field` names) | the **element disappears** (clearing the Callout's Subtitle removed the whole `<h4>`; the stored `content_subtitleType` renders nothing on its own) | find elements by type, never by index inside the cell |
| **One field per cell** (simple blocks, container items) | the **cell stays, empty** (a new Accordion Item: `<div></div><div></div><div>accordion-item</div>`) | positions hold, but the cell can be empty: check before using it |

- An empty grouped field leaves **nothing to click** in the canvas. Authors can only refill it
  from the properties panel ✅.
- Block code must cope with empty cells: the Accordion rendered a `<details>` with an empty
  `<summary>` for a new item until its Question was filled ✅ (a nameless control).
- **Numbers** render as plain digits: `<div>page-size</div><div>12</div>` ✅.
- **Booleans** named `classes_<name>` become a class on the block, or an option cell on a
  container item 📄✅ (cheatsheet 6c). A plain boolean field in a cell ❓.

## 5. The properties panel

- **`"required": true`** ✅:
  - the label gets an asterisk;
  - an empty required field turns red ("Please fill out this field") as soon as the
    component is **selected**, before anything is typed;
  - with tabs, the tab title gets a warning icon (tabs collapse into a menu when there are
    many);
  - **an empty value is never saved**, for text and rich text alike: the old value stays
    stored, `jcr:lastModified` doesn't change, and the canvas keeps the old text. The panel
    keeps showing the invalid field until it gets a value, even after the canvas reloads.
  - It does **not** block *Publish* 📄: it's not among the checks Adobe runs before
    publishing. `validation.customErrorMsg` replaces the message 📄.
  - Takeaway: authors can't blank out a required field, but required fields can still be
    empty. That happens when a field is added to a model later, when a template has no
    default for it, and when content comes from imports, APIs or copies. Hence the
    page-wide check (see [section 7](#7-editor-only-code-patterns)).
- **`condition`** 📄: a [JSON Logic](https://jsonlogic.com) rule over the component's other
  values, e.g. `{ "===": [{ "var": "variant" }, "link"] }`. The panel shows the field only
  while the rule is true. Whether a hidden required field still blocks or warns ❓.
- **`tab` fields** only group the panel; they render nothing and the xwalk lint ignores them
  📄🔎.
- **Clearing an optional field** saves the removal (property deleted) ✅.
- **Selection is lost after an edit** ✅: `editor-support.js` replaces the edited block, and
  the panel shows "No component selected". Keys typed then go to the editor's own
  keyboard shortcuts (one opened the page in a new tab). Select the component again
  before the next edit; this matters for anyone automating the editor too.
- **Deleting** a component asks "The selected component will be permanently deleted" ✅.
  The editor's undo exists, but treat deletes as final.

## 6. Events the canvas receives

The editor dispatches these on the instrumented elements in the page, and they bubble to
`<main>` ✅. Shapes as logged:

| Event | When | `detail` |
|---|---|---|
| `aue:ui-select` | a component is selected / deselected | `{ prop, resource, selected, type }` |
| `aue:content-details` | the panel loads the selected component | `{ content, model, request, response }`; `model` was empty here |
| `aue:content-patch` | a panel field is saved | `{ patch: { name, value }, request, response: { updates: [{ content, … }] } }`, only the changed property |
| `aue:content-update` | inline edit saved | like patch, with the updated HTML in `response.updates` 🔎 |
| `aue:content-add` / `-remove` / `-move` / `-copy` | structure changes | request + response with updated HTML 🔎✅ |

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

**The required-field check** (`scripts/authoring.js` + `styles/authoring.css`) is the
worked example. To reuse it in another xwalk project:

1. Copy both files.
2. In `editor-support.js`: `import checkRequiredFields from './authoring.js';`, call
   `checkRequiredFields()` at the end of the file and after each applied change
   (`if (!applied) window.location.reload(); else checkRequiredFields();`).
3. Apply the `updates?.length` fix above.
4. Mark fields `"required": true` in the models. No block needs code.

It lists, per block / section / page, the required fields whose stored value is empty
(absent, blank, rich text without text, a list of empties; `false` and `0` count as
values), skipping fields whose `condition` hides them. Items and default content are listed
in their block's box ("Accordion Item 3 › Answer"), and page fields at the top of `<main>`.
Verified ✅: a new Accordion Item gets a box at once, it shrinks as fields are filled and
goes when the item is deleted, and clicking the box keeps the block selected.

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

- ❓ Does the editor flag or block a **required field hidden by `condition`**? (No model here
  uses `condition` yet; our check skips hidden fields either way.)
- ❓ Does *Publish* go through with an empty required field? (Documented: yes.)
- ❓ Does `.adobe-ue-preview` hide the warning box? (Class documented, not watched.)
- ❓ How do a plain **`boolean`**, **`select`** and **`date-time`** field render in a cell?
- ❓ Does the block class come from the definition `id` or the template `name`?

When one is answered, move it into the right section above with ✅ and the date.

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
