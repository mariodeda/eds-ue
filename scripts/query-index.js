/*
 * Query index helpers (learning plan, module 7; docs/query-index.md).
 *
 * An index is a JSON sheet the CDN serves, e.g. /query-index.json:
 *   { total, offset, limit, data: [{ path, title, … }], columns, ':type': 'sheet' }
 * Without ?limit it returns at most 1000 rows, so rows are read page by page until `total`.
 * Filtering and sorting happen in the browser; there is no server-side query.
 *
 * Same URL everywhere: on localhost the dev server proxies it to aem.page, and in the
 * Universal Editor the author host proxies every path outside /content to aem.page, so the
 * index (and the media it points to) load there too.
 */

const PAGE_SIZE = 500;
const TIMEOUT_MS = 8000;

// one request per index and page view, whichever blocks ask for it
const cache = new Map();

async function fetchRows(url, offset) {
  const pageUrl = new URL(url, window.location.href);
  pageUrl.searchParams.set('limit', PAGE_SIZE);
  pageUrl.searchParams.set('offset', offset);
  const response = await fetch(pageUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${pageUrl.pathname} responded ${response.status}`);
  const json = await response.json();
  if (!Array.isArray(json?.data)) throw new Error(`${pageUrl.pathname} is not an index`);
  return json;
}

async function loadIndex(url) {
  const first = await fetchRows(url, 0);
  const rows = [...first.data];
  const total = Number(first.total) || rows.length;
  while (rows.length < total) {
    // eslint-disable-next-line no-await-in-loop
    const next = await fetchRows(url, rows.length);
    if (!next.data.length) break;
    rows.push(...next.data);
  }
  return rows;
}

/**
 * All rows of an index. The promise is shared per URL; a failed load is forgotten, so a
 * retry fetches again.
 * @param {string} url the index, e.g. /query-index.json
 * @returns {Promise<object[]>}
 */
export default function queryIndex(url) {
  if (!cache.has(url)) {
    const rows = loadIndex(url);
    cache.set(url, rows);
    rows.catch(() => cache.delete(url));
  }
  return cache.get(url);
}

/**
 * The public path for a page link or URL: no host, no .html, no trailing slash, and without
 * the /content/<site> prefix that page links carry in the Universal Editor
 * (/content/aem-eds-test/products.html → /products, /content/aem-eds-test/index.html → /).
 * Index rows use public paths.
 * @param {string} value a link href, URL or path
 * @returns {string} the path, '' when there is none
 */
export function toPublicPath(value) {
  if (!value) return '';
  try {
    let path = new URL(value, window.location.href).pathname;
    path = path.replace(/^\/content\/[^/]+(?=\/|$)/, '').replace(/\.html$/, '')
      // a folder's own page: /content/<site>/index.html in the editor is / on the site
      .replace(/\/index$/, '')
      .replace(/\/+$/, '');
    return path || '/';
  } catch {
    return '';
  }
}
