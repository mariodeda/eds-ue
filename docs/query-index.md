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
- One row is `path` plus your columns. Here ✅ (since 2026-12-10): `path`, `lastModified`
  (seconds since 1970, from the `last-modified` header), `robots`, `title`, `description`,
  `image`, `template`; 197 rows.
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
  This site: the Index List block's Search box ✅.
- **Related content:** same category or tag as the current page. This site: Index List
  "Related to this page", placed once on the product page layout ✅.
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
`helix-query.yaml` in the repo) ✅. The current definition is kept in the repo as [`config/_query.yaml`](../config/_query.yaml)
(not served: `_*` is in `.hlxignore`) and sent whole with the commands in section 7. Shape:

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
      robots:           # and title, description, image, template, the same way:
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
  properties: one per language or content area, each a smaller file. 📄 Here ✅: `pages`
  (everything, `/query-index.json`) and `products` (`/products/**` minus `/products`,
  `/products/product` and `.json`; `/products/query-index.json`; title, description, image,
  category, brand, price). A page can be in both; each publish updates every index that
  includes it. A target inside a folder the JSON2HTML overlay handles is fine: the overlay
  only feeds preview, the index file is written by the indexer.
- **After changing properties, reindex:** saving the config changes no row ✅. The Index
  Admin tool has a Reindex button (full reindex) 📄; here each page was re-indexed with
  `POST https://admin.hlx.page/index/{org}/{site}/{ref}/{path}` ✅ (no re-publish needed;
  the answer carries the new record). 196 pages, 3 at a time: 42 s, all 200.
- **The JSON follows a little later** ✅: right after the reindex calls `query-index.json`
  still had the old columns; a minute later every URL variant (`?limit=…`) had the new ones
  (CDN `MISS`, so it was purged). Wait before concluding it failed.
- **Check one page's row:** `GET https://admin.hlx.page/index/{org}/{site}/{ref}/{path}` ✅.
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
  `lastModified` here is a number ✅. `price` comes back as `"2499.99"` ✅: `Number()` it
  before sorting or comparing. Entities are decoded (`Dolce & Gabbana`) ✅.
- **Filtering and sorting happen in the browser.** No server-side `where` or `order by`
  📄. So keep indexes focused: a smaller file is a faster first paint for a listing.
- Fetch once per page and share the promise (two blocks on a page shouldn't fetch it twice).
  This site: `scripts/query-index.js` (`queryIndex(url)` returns all rows, paging by 500;
  used by `blocks/index-list/`).

## 6. Limits and gotchas

- **50,000 pages per index**, 6 MB per JSON response (compressed); beyond that, split by area
  📄.
- **Browser cache:** on aem.live `query-index.json` has `cache-control: max-age=7200,
  must-revalidate` ✅ (aem.page: `max-age=60`): a visitor's browser may show a list up to
  2 hours old after a publish (the CDN itself is purged ✅).
- **`lastModified` includes the Metadata sheet** ✅: a page's `last-modified` header is the
  later of its own publish and `/metadata.json`'s. After the reindex every row had the same
  value, the sheet's last Live publish (2026-12-07 12:25 UTC). "Latest pages" sorted by it
  reshuffle whenever the sheet is published; for real dates index an authored date
  (`publication-date`).
- **`image` is the full `og:image` URL** ✅
  (`https://main--…aem.live/products/media_….webp?width=1200&format=pjpg&optimize=medium`):
  tied to one host and one size. Pages without an image get `/default-meta-image.png` ✅
  (`/products`, `/all-products`). A card should take the path and ask for its own size, or
  the config can keep only the path with `match(attribute(el, "content"), "https://[^/]+(/[^?]+)")`
  🧪.
- **Empty values are `""`** ✅: `/products` has no description; `template` is `""` on pages
  without one.
- **Not in the index:** pages only previewed ✅; content drawn by JavaScript 📄 (a Product
  Browser's cards, for instance); pages excluded by the config ✅.
- **noindex pages:** with BYOM sources, AEM Sites included, there's no server-side filter;
  filter on the `robots` column in the browser 📄. The sitemap already skips them 📄.
- **Data in block rows is hard to select by name:** selectors can't match text, and rows move
  when an optional one is missing ✅ (`/products/16` has no Brand row, so Category is the
  second row there). Put indexable values in head `<meta>` tags (page metadata, the Metadata
  sheet, or the JSON2HTML template) and index those. Done for products ✅: the template writes
  `category`, `brand` (only when there is one) and `price` as `<meta>`; BYOM preview keeps
  them; the cost was a re-preview and re-publish of all 194 pages.
- **The index fills during the publish** ✅: 173 of 194 rows right after the last publish
  call, 194 twenty seconds later.
- **In the Universal Editor** the same URL works ✅: the author host proxies
  `/query-index.json` (and every path outside `/content`) to aem.page. A cross-origin fetch
  of aem.page from the author would fail: no CORS header. Page links the editor writes are
  `/content/<site>/….html`; map them to public paths before comparing with index rows
  (`toPublicPath()` in `scripts/query-index.js`), `index.html` included.
- **Related lists match page metadata** ✅: the current page's value must be in its head
  (`<meta name="category">`). Pages whose data arrives in the browser (the `?id=` product
  page) have none, so there is nothing to match; this site hides such a list and its heading.
- **Search is a client-side scan** ✅: the whole index is downloaded, then filtered by
  substring. Fine for a few hundred rows (194 products here, 85 KB uncompressed); for thousands,
  keep a separate, smaller search index (only `title`, `description`, `path`) or use a search
  service.
- `x-robots-tag: noindex, nofollow` on `*.aem.page` / `*.aem.live` applies to the JSON too
  ✅; it isn't a crawler page anyway.

## 7. Changing the definition (this site)

`POST` replaces the whole file, so compare first. With the admin token on the clipboard
(`auth_token` cookie of admin.hlx.page), from the repo root:

```bash
# token valid? (200)
curl -sS -o /dev/null -w '%{http_code}\n' https://admin.hlx.page/profile -H "x-auth-token: $(pbpaste | tr -d '[:space:]')"
# saved vs repo: only the intended lines may differ
curl -sS https://admin.hlx.page/config/mariodeda/sites/eds-ue/content/query.yaml -H "x-auth-token: $(pbpaste | tr -d '[:space:]')" | diff - config/_query.yaml
# send (204), then run the diff again: no output
curl -sS -X POST https://admin.hlx.page/config/mariodeda/sites/eds-ue/content/query.yaml -H "x-auth-token: $(pbpaste | tr -d '[:space:]')" -H 'content-type: text/yaml' --data-binary @config/_query.yaml -w '%{http_code}\n'
pbcopy < /dev/null
```

Lessons from the first run (2026-12-10):
- **401 means the token, not the config:** three POSTs with the raw clipboard answered 401.
  After re-copying the token and stripping whitespace (`tr -d '[:space:]'`), `/profile`
  answered 200 and the rest worked. Which of the two fixed it isn't known; do both, and test
  with `/profile` first.
- A failed `GET` with `-sS` prints nothing, so the diff shows the whole file as new: check the
  status before trusting an empty answer.
- **`--data-binary`, not `--data`:** `--data` drops line breaks, which breaks YAML.
- Then reindex (section 4) and wait a minute for the JSON.
