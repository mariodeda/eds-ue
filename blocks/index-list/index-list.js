/*
 * Index List Block (learning plan, module 7 steps 3 and 4)
 * Cards for the pages of a query index: image, title, description, and the price for products.
 * Authors pick the index, an optional folder, the order and the number of items; the pages
 * themselves come from the index, so a published page appears without touching the list.
 * Two optional extras (step 4):
 * - match: only rows whose column (category or brand) equals the same metadata of the page the
 *   list is on. Placed once on the product page layout (/fragments/product-page), it shows
 *   related products on every product page.
 * - search: a search box over titles and descriptions, kept in ?q= so a search can be linked.
 *
 * Authored structure (see _index-list.json): a key-value block, one row per setting, read by
 * name with readBlockConfig():
 *   <div class="index-list">
 *     <div><div>index</div><div>products</div></div>
 *     <div><div>folder</div><div><a href="/products">/products</a></div></div>
 *     <div><div>match</div><div>category</div></div>
 *     <div><div>sort</div><div>price-asc</div></div>
 *     <div><div>limit</div><div>6</div></div>
 *     <div><div>search</div><div>true</div></div>
 *   </div>
 * Every row is optional: no index means Pages, no folder the whole index, no match no
 * matching, no sort the index's own order (for a search: title matches first), no limit 6,
 * no search no search box. Unknown values fall back to those defaults.
 * Always left out: the page the list is on, and pages whose robots metadata says noindex.
 * A list that matches on a page without that metadata has nothing to show: it is hidden, with
 * the default content right above it in its section (its heading); in the editor it stays,
 * with a note.
 *
 * In the Universal Editor the folder arrives as /content/<site>/….html and is mapped to the
 * public path the index uses (scripts/query-index.js). The settings are edited in the
 * properties panel and the instrumentation sits on the block element, so the rows can be
 * replaced freely.
 */

import { createOptimizedPicture, getMetadata, readBlockConfig } from '../../scripts/aem.js';
import queryIndex, { toPublicPath } from '../../scripts/query-index.js';

// the indexes authors can choose (content/query.yaml in the site config, config/_query.yaml)
const INDEXES = {
  pages: { url: '/query-index.json', label: 'pages', one: 'page' },
  products: {
    url: '/products/query-index.json', label: 'products', one: 'product', price: true,
  },
};
// the columns a list can match against the page's metadata of the same name
const MATCHES = ['category', 'brand'];
const DEFAULT_LIMIT = 6;
const SEARCH_DELAY_MS = 200;
const MAX_LIMIT = 24;
// titles are index data, so the block picks their element: a fixed h3, predictable for
// authors, who place an h2 above the list when the page needs one
const TITLE_TAG = 'h3';

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const toNumber = (value) => (value === '' || value == null ? NaN : Number(value));
const normalize = (value) => String(value ?? '').trim().toLowerCase();
const words = (value) => normalize(value).split(/\s+/).filter(Boolean);

// how to order the rows; a missing or unparsable value goes last
const byNumber = (field, direction) => (a, b) => {
  const x = toNumber(a[field]);
  const y = toNumber(b[field]);
  if (Number.isNaN(x)) return Number.isNaN(y) ? 0 : 1;
  if (Number.isNaN(y)) return -1;
  return (x - y) * direction;
};
const SORTS = {
  title: (a, b) => collator.compare(a.title || '', b.title || ''),
  newest: byNumber('lastModified', -1),
  'price-asc': byNumber('price', 1),
  'price-desc': byNumber('price', -1),
};

/**
 * Reads the authored settings, with safe defaults for missing or invalid values.
 */
function getSettings(block) {
  const config = readBlockConfig(block);
  const key = String(config.index || '').trim();
  const limit = Number.parseInt(config.limit, 10);
  const folder = toPublicPath(Array.isArray(config.folder) ? config.folder[0] : config.folder);
  const match = normalize(config.match);
  return {
    index: INDEXES[key] || INDEXES.pages,
    folder: folder === '/' ? '' : folder,
    match: MATCHES.includes(match) ? match : '',
    sort: SORTS[String(config.sort || '').trim()],
    limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : DEFAULT_LIMIT,
    // a boolean field is written as "true" or "false"
    search: normalize(config.search) === 'true',
  };
}

/**
 * The rows that contain every search word in their title or description. Without an authored
 * order, rows with every word in the title come first (a stable split keeps the index's order
 * inside each group).
 */
function searchRows(rows, terms, ranked) {
  if (!terms.length) return rows;
  const inTitle = [];
  const elsewhere = [];
  rows.forEach((row) => {
    const title = normalize(row.title);
    const text = `${title} ${normalize(row.description)}`;
    if (!terms.every((term) => text.includes(term))) return;
    if (ranked && terms.every((term) => title.includes(term))) inTitle.push(row);
    else elsewhere.push(row);
  });
  return [...inTitle, ...elsewhere];
}

/**
 * The rows to show: inside the folder, matching the page, not this page, not noindex,
 * containing the search words; sorted and cut to the limit. Also returns how many matched.
 */
function selectRows(rows, settings, terms) {
  const {
    folder, match, matchValue, sort, limit,
  } = settings;
  const current = toPublicPath(window.location.href);
  const filtered = rows.filter((row) => row.path
    && row.path !== current
    && (!folder || row.path.startsWith(`${folder}/`))
    && (!match || normalize(row[match]) === matchValue)
    && !/noindex/i.test(row.robots || ''));
  const found = searchRows(filtered, terms, !sort);
  if (sort) found.sort(sort);
  return { rows: found.slice(0, limit), total: found.length };
}

/**
 * Creates an element with a class name and, optionally, text.
 * Text is always set with textContent: index data is never parsed as HTML.
 */
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * The image as a picture from this origin, sized for a card. The index holds the og:image URL
 * (absolute, 1200 px): only its path is kept, so localhost, aem.page, aem.live and the editor
 * each load it from their own host. The site's default share image means "no image".
 */
function renderImage(value) {
  const box = createElement('div', 'index-list-image');
  if (!value || value.includes('/default-meta-image')) return box;
  try {
    const { pathname } = new URL(value, window.location.href);
    box.append(createOptimizedPicture(pathname, '', false, [{ width: '750' }]));
  } catch {
    // not a URL: leave the box empty
  }
  return box;
}

function renderSkeletonItem(showPrice) {
  const item = createElement('li', 'index-list-item index-list-skeleton');
  item.setAttribute('aria-hidden', 'true');
  item.append(
    createElement('div', 'index-list-image'),
    createElement('p', 'index-list-title'),
    createElement('p', 'index-list-description'),
  );
  if (showPrice) item.append(createElement('p', 'index-list-price'));
  return item;
}

function renderItem(row, showPrice) {
  const item = createElement('li', 'index-list-item');
  // the title is the card's link; the CSS stretches it over the card
  const title = createElement(TITLE_TAG, 'index-list-title');
  const link = createElement('a', 'index-list-link', row.title || row.path);
  link.href = row.path;
  title.append(link);
  item.append(
    renderImage(row.image),
    title,
    createElement('p', 'index-list-description', row.description || ''),
  );
  if (showPrice) {
    const price = toNumber(row.price);
    item.append(createElement('p', 'index-list-price', Number.isNaN(price) ? '' : currency.format(price)));
  }
  return item;
}

/** The search box: a labelled search field in a search landmark. */
function renderSearch(settings, id, query) {
  const form = createElement('form', 'index-list-search');
  form.setAttribute('role', 'search');
  const label = createElement('label', 'index-list-search-label', `Search ${settings.index.label}`);
  label.htmlFor = id;
  const input = createElement('input', 'index-list-search-input');
  Object.assign(input, {
    id, type: 'search', name: 'q', value: query, autocomplete: 'off',
  });
  form.append(label, input);
  // results update as the author types; Enter must not reload the page
  form.addEventListener('submit', (event) => event.preventDefault());
  return { form, input };
}

/** Keeps the search in the address (?q=), without a history entry per keystroke. */
function updateAddress(query) {
  const url = new URL(window.location.href);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  window.history.replaceState(window.history.state, '', url);
}

/**
 * Shows the loaded rows for the current search: cards, or the empty state.
 */
function render(block, settings, ui, rows) {
  const { status, list, input } = ui;
  const query = input ? input.value.trim() : '';
  const { label, price } = settings.index;
  const result = selectRows(rows, settings, words(query));
  const shown = result.rows.length;
  if (shown) {
    list.replaceChildren(...result.rows.map((row) => renderItem(row, Boolean(price))));
    block.dataset.state = 'loaded';
    const count = shown < result.total ? `${shown} of ${result.total}` : `${shown}`;
    const noun = result.total === 1 ? settings.index.one : label;
    status.textContent = `${count} ${noun}${query ? ` for “${query}”` : ''}`;
  } else {
    list.replaceChildren();
    block.dataset.state = 'empty';
    status.textContent = query ? `No ${label} found for “${query}”.` : `No ${label} found.`;
  }
}

/**
 * Runs one load cycle: placeholders, then cards, the empty state or the error state.
 * The state lives in data-state on the block; the CSS styles each state from it.
 */
async function load(block, settings, ui) {
  const { status, list, retry } = ui;
  const showPrice = Boolean(settings.index.price);

  block.dataset.state = 'loading';
  block.setAttribute('aria-busy', 'true');
  const placeholders = Array.from({ length: settings.limit }, () => renderSkeletonItem(showPrice));
  list.replaceChildren(...placeholders);
  if (retry.contains(document.activeElement)) status.focus();
  retry.hidden = true;
  status.textContent = `Loading ${settings.index.label}…`;

  try {
    ui.rows = await queryIndex(settings.index.url);
    render(block, settings, ui, ui.rows);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Index list: loading failed', error);
    list.replaceChildren();
    block.dataset.state = 'error';
    status.textContent = `The ${settings.index.label} could not be loaded.`;
    retry.hidden = false;
  } finally {
    block.removeAttribute('aria-busy');
  }
}

let instances = 0;

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const settings = getSettings(block);
  settings.matchValue = settings.match ? normalize(getMetadata(settings.match)) : '';
  instances += 1;

  // a polite live region, in the page before its text changes
  const status = createElement('p', 'index-list-status');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;

  const list = createElement('ul', 'index-list-items');
  const retry = createElement('button', 'button secondary index-list-retry', 'Try again');
  retry.type = 'button';
  retry.hidden = true;

  const ui = { status, list, retry };
  block.replaceChildren(status, list, retry);

  // a related list on a page without the metadata it matches: nothing to load. The CSS hides
  // it outside the editor; in the editor the note says why it's empty.
  if (settings.match && !settings.matchValue) {
    block.dataset.state = 'unmatched';
    status.textContent = `Shows ${settings.index.label} with the same ${settings.match} as the page it is on. This page has no ${settings.match}, so the list is hidden on the site.`;
    return;
  }

  if (settings.search) {
    const query = new URLSearchParams(window.location.search).get('q') || '';
    const { form, input } = renderSearch(settings, `index-list-search-${instances}`, query);
    ui.input = input;
    block.prepend(form);
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        updateAddress(input.value.trim());
        // while loading or after an error, load() picks the search up when it has rows
        if (ui.rows) render(block, settings, ui, ui.rows);
      }, SEARCH_DELAY_MS);
    });
  }

  retry.addEventListener('click', () => load(block, settings, ui));

  // not awaited: the section (and LCP, in the first section) doesn't wait for the index;
  // the placeholders are in place synchronously
  load(block, settings, ui);
}
