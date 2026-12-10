# Query index reference

What an EDS query index is, what it's good for, and what to watch out for. Module 7 of the
[learning plan](learning-plan.md) builds on it.

**Legend:** 📄 from the aem.live docs ([Indexing](https://www.aem.live/developer/indexing),
[Indexing reference](https://www.aem.live/docs/indexing-reference),
[Spreadsheets and JSON](https://www.aem.live/developer/spreadsheets),
[Limits](https://www.aem.live/docs/limits), [Large sites](https://www.aem.live/docs/large-sites))
· ✅ seen on this site · 🧪 not checked here yet.

## 1. What it is

A **table of published pages**, one row per page, kept up to date by AEM and served as JSON
(`/query-index.json` by default). You choose which pages go in (include / exclude globs) and
which columns each row has (values pulled from the page's HTML). 📄

- **Built on publish to Live, not on preview** ✅. Unpublish removes the row 📄; an exclude
  added later doesn't remove old rows, `DELETE /index/{org}/{site}/{ref}/{path}` does ✅.
  A preview partition exists but is opt-in, through Adobe 📄.
- **Read from the server HTML, before any JavaScript** 📄. A selector sees what
  `curl https://…aem.live/page` returns: head `<meta>` tags and the undecorated block tables,
  not what `decorate()` draws.
- One row is `path` plus your columns. Here today ✅: `path`, `lastModified` (seconds since
  1970, from the `last-modified` header), `robots`; 197 rows.
- The same `/query-index.json` is served on aem.page and aem.live, both with the Live content
  📄.

AEM analogy: not Query Builder or an Oak index you query on the server; a precomputed,
denormalized result set the CDN serves as a file. You fetch it and filter, sort and page in
the browser. React analogy: the JSON a static site generator writes at build time
(Gatsby's data layer, a prebuilt search index), except the "build" is each publish.

## 2. What you can do with it

- **Listings and teasers:** latest articles, children of a folder, cards with title, image and
  description, without fetching each page.
- **Filtering and facets:** by template, category, tags, date; all in the browser.
- **Simple site search:** match the query against titles and descriptions in the index.
- **Related content:** same category or tag as the current page.
- **Sitemap:** the sitemap is generated from an index ✅ (here `sitemap.yaml` reads
  `/query-index.json`); pages with `noindex` in a `robots` column are left out 📄.
- **Feeds and integrations:** any consumer that reads JSON (an RSS generator, another site,
  a build job).

## 3. Why it's a good fit for EDS

- **Fast:** a static JSON file from the CDN; no server query, no database, no warm-up.
- **No backend to run or secure:** it's public, read-only data.
- **Authors don't maintain lists:** publish a page and it appears; unpublish and it goes.
- **One source for several features:** listings, search, sitemap.

## 4. Configuring it

On this site the definition is `content/query.yaml` in the configuration service (formerly
`helix-query.yaml` in the repo) ✅. Current definition (configuration reference, section 11):

```yaml
version: 1
indices:
  pages:
    include: ['/**']
    exclude: ['/**.json', '/nav', '/footer', '/fragments/**', '/json2html/**', '/products/product']
    target: /query-index.json
    properties:
      lastModified:
        select: none
        value: parseTimestamp(headers["last-modified"], "ddd, DD MMM YYYY hh:mm:ss GMT")
      robots:
        select: head > meta[name="robots"]
        value: attribute(el, "content")
```

- **A property** = `select` (CSS selector on the HTML) or `selectFirst`, plus `value`
  (a string) or `values` (an array). 📄
- **Functions:** `attribute(el, name)`, `textContent(el)`, `innerHTML(el)`, `match(el, re)`,
  `words(el, start, end)`, `characters(el, start, end)`, `replace`, `replaceAll`,
  `parseTimestamp(text, format)`, `dateValue(text, format)`; variables `el`, `path`,
  `headers[name]`. 📄
- **Selectors** run through hast-util-select: not every CSS selector is supported 📄.
- **Usual columns:** `title` (`og:title`), `description`, `image` (`og:image`),
  `author`, `date` (`publication-date`), `category`, `tags` (`article:tag`, an array),
  `robots`, `lastModified`. 📄 The Index Admin tool lists these.
- **Several indexes** in one file, each with its own `include`, `exclude`, `target` and
  properties: one per language or content area, each a smaller file. 📄
- **After changing properties, reindex:** the Index Admin tool has a Reindex button
  (full reindex) 📄; re-publishing a page also re-indexes it ✅.
- **Check one page's row:** `GET https://admin.hlx.page/index/{org}/{site}/{ref}/{path}` 📄.
  Locally, `aem up --print-index` prints the row for each page you open, from a local
  `helix-query.yaml` 📄 🧪 (this site has none any more; a temporary local copy should work).

## 5. Reading it

```js
const response = await fetch('/query-index.json?limit=500&offset=0');
const { data, total, offset, limit } = await response.json();
```

- **1000 rows by default** 📄: without `limit`, a larger index looks cut off. Page through
  with `limit` and `offset`; `total` says how many rows exist.
- **Parse values yourself:** extracted values are text (`robots` is `""` when missing ✅);
  `lastModified` here is a number ✅. Prices or dates read from the page need parsing.
- **Filtering and sorting happen in the browser.** No server-side `where` or `order by`
  📄. So keep indexes focused: a smaller file is a faster first paint for a listing.
- Fetch once per page and share the promise (two blocks on a page shouldn't fetch it twice).

## 6. Limits and gotchas

- **50,000 pages per index**, 6 MB per JSON response (compressed); beyond that, split by area
  📄.
- **Browser cache:** on aem.live `query-index.json` has `cache-control: max-age=7200,
  must-revalidate` ✅: a visitor's browser may show a list up to 2 hours old after a publish
  (the CDN itself is purged on publish 📄).
- **Not in the index:** pages only previewed ✅; content drawn by JavaScript 📄 (a Product
  Browser's cards, for instance); pages excluded by the config ✅.
- **noindex pages:** with BYOM sources, AEM Sites included, there's no server-side filter;
  filter on the `robots` column in the browser 📄. The sitemap already skips them 📄.
- **Data in block rows is hard to select by name:** selectors can't match text, and rows move
  when an optional one is missing ✅ (`/products/16` has no Brand row, so Category is the
  second row there). Put indexable values in head `<meta>` tags (page metadata, the Metadata
  sheet, or the JSON2HTML template) and index those.
- **In the Universal Editor** the page runs on the author host, which has no
  `/query-index.json` 🧪. A listing block needs a plan for the editor (module 7, step 3).
- `x-robots-tag: noindex, nofollow` on `*.aem.page` / `*.aem.live` applies to the JSON too
  ✅; it isn't a crawler page anyway.
