/*
 * Index List Block (learning plan, module 7 step 3)
 * Cards for the pages of a query index: image, title, description, and the price for products.
 * Authors pick the index, an optional folder, the order and the number of items; the pages
 * themselves come from the index, so a published page appears without touching the list.
 *
 * Authored structure (see _index-list.json): a key-value block, one row per setting, read by
 * name with readBlockConfig():
 *   <div class="index-list">
 *     <div><div>index</div><div>products</div></div>
 *     <div><div>folder</div><div><a href="/products">/products</a></div></div>
 *     <div><div>sort</div><div>price-asc</div></div>
 *     <div><div>limit</div><div>6</div></div>
 *   </div>
 * Every row is optional: no index means Pages, no folder the whole index, no sort the index's
 * own order, no limit 6. Unknown values fall back to those defaults.
 * Always left out: the page the list is on, and pages whose robots metadata says noindex.
 *
 * In the Universal Editor the folder arrives as /content/<site>/….html and is mapped to the
 * public path the index uses (scripts/query-index.js). The settings are edited in the
 * properties panel and the instrumentation sits on the block element, so the rows can be
 * replaced freely.
 */

import { createOptimizedPicture, readBlockConfig } from '../../scripts/aem.js';
import queryIndex, { toPublicPath } from '../../scripts/query-index.js';

// the indexes authors can choose (content/query.yaml in the site config, config/_query.yaml)
const INDEXES = {
  pages: { url: '/query-index.json', label: 'pages' },
  products: { url: '/products/query-index.json', label: 'products', price: true },
};
const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 24;
// titles are index data, so the block picks their element: a fixed h3, predictable for
// authors, who place an h2 above the list when the page needs one
const TITLE_TAG = 'h3';

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const toNumber = (value) => (value === '' || value == null ? NaN : Number(value));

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
  return {
    index: INDEXES[key] || INDEXES.pages,
    folder: folder === '/' ? '' : folder,
    sort: SORTS[String(config.sort || '').trim()],
    limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : DEFAULT_LIMIT,
  };
}

/**
 * The rows to show: inside the folder, not this page, not noindex; sorted and cut to limit.
 */
function selectRows(rows, { folder, sort, limit }) {
  const current = toPublicPath(window.location.href);
  const selected = rows.filter((row) => row.path
    && row.path !== current
    && (!folder || row.path.startsWith(`${folder}/`))
    && !/noindex/i.test(row.robots || ''));
  if (sort) selected.sort(sort);
  return selected.slice(0, limit);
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
    const rows = selectRows(await queryIndex(settings.index.url), settings);
    if (rows.length) {
      list.replaceChildren(...rows.map((row) => renderItem(row, showPrice)));
      block.dataset.state = 'loaded';
      status.textContent = `${rows.length} ${settings.index.label}`;
    } else {
      list.replaceChildren();
      block.dataset.state = 'empty';
      status.textContent = `No ${settings.index.label} found.`;
    }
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

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const settings = getSettings(block);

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
  retry.addEventListener('click', () => load(block, settings, ui));

  // not awaited: the section (and LCP, in the first section) doesn't wait for the index;
  // the placeholders are in place synchronously
  load(block, settings, ui);
}
