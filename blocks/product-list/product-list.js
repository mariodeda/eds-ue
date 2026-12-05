/*
 * Product List Block
 * Products fetched client-side from the DummyJSON API, with loading, empty and error states.
 *
 * Authored structure (see _product-list.json): a key-value block, one row per setting,
 * read by name with readBlockConfig():
 *   <div class="product-list">
 *     <div><div>category</div><div>smartphones</div></div>
 *     <div><div>limit</div><div>8</div></div>
 *   </div>
 * A setting left empty may arrive as an empty value or as no row at all: both fall back to
 * the defaults below.
 *
 * The settings are edited in the Universal Editor's properties panel and the instrumentation
 * sits on the block element itself, so the rows can be replaced freely (no moveInstrumentation).
 */

import { readBlockConfig } from '../../scripts/aem.js';

const API = 'https://dummyjson.com/products';
// ask only for what the card shows: a smaller response, parsed faster
const FIELDS = 'title,brand,price,rating,thumbnail';
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 30;
const TIMEOUT_MS = 8000;

const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/**
 * Reads the authored settings, with safe defaults for missing or invalid values.
 * @param {Element} block
 * @returns {{category: string, limit: number}}
 */
function getSettings(block) {
  const config = readBlockConfig(block);
  const category = String(config.category || '').trim().toLowerCase();
  const limit = Number.parseInt(config.limit, 10);
  return {
    category,
    limit: Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : DEFAULT_LIMIT,
  };
}

/**
 * Picks the heading level for the product titles: one below the closest heading before the
 * block on the page, so the outline never skips a level (h2 when there is none).
 * @param {Element} block
 * @returns {number}
 */
function headingLevel(block) {
  const scope = block.closest('main') || document;
  // document order; headings inside other product lists are item titles, not the outline
  const nodes = [...scope.querySelectorAll('h1, h2, h3, h4, h5, h6, .product-list')]
    .filter((node) => node === block || !node.closest('.product-list'));
  const previous = nodes.slice(0, nodes.indexOf(block)).reverse()
    .find((node) => /^H[1-6]$/.test(node.tagName));
  return previous ? Math.min(Number(previous.tagName[1]) + 1, 6) : 2;
}

/**
 * Fetches the products. Throws on network errors, timeouts, non-2xx responses and
 * unexpected payloads; an empty array is a valid answer (the empty state).
 * @param {{category: string, limit: number}} settings
 * @returns {Promise<object[]>}
 */
async function fetchProducts({ category, limit }) {
  const url = new URL(category ? `${API}/category/${encodeURIComponent(category)}` : API);
  url.searchParams.set('limit', limit);
  url.searchParams.set('select', FIELDS);

  // fetch() only rejects on network failure: a 404 or 500 resolves, so check response.ok
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`DummyJSON responded ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.products)) throw new Error('Unexpected DummyJSON response');
  return data.products;
}

/**
 * Creates an element with a class name and, optionally, text.
 * Text is always set with textContent: API data is never parsed as HTML.
 */
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Builds a placeholder card. It uses the same elements and classes as a real card, and every
 * text line has a fixed height in the CSS, so swapping placeholders for products moves nothing.
 */
function renderSkeletonItem() {
  const item = createElement('li', 'product-list-item product-list-skeleton');
  item.setAttribute('aria-hidden', 'true');
  item.append(
    createElement('div', 'product-list-image'),
    createElement('p', 'product-list-title'),
    createElement('p', 'product-list-brand'),
    createElement('p', 'product-list-meta'),
  );
  return item;
}

/**
 * Builds a product card.
 * @param {object} product a DummyJSON product (only the FIELDS above)
 * @param {number} level the heading level for the title
 */
function renderProduct(product, level) {
  const item = createElement('li', 'product-list-item');

  const image = createElement('div', 'product-list-image');
  if (isHttpsUrl(product.thumbnail)) {
    const img = createElement('img');
    img.src = product.thumbnail;
    img.alt = ''; // decorative: the title right below says what it is
    img.width = 300; // DummyJSON thumbnails are 300 x 300
    img.height = 300;
    img.loading = 'lazy';
    img.decoding = 'async';
    image.append(img);
  }

  const meta = createElement('p', 'product-list-meta');
  if (Number.isFinite(product.price)) {
    meta.append(createElement('span', 'product-list-price', price.format(product.price)));
  }
  if (Number.isFinite(product.rating)) {
    const rating = createElement('span', 'product-list-rating');
    const visible = createElement('span', '', `★ ${product.rating.toFixed(1)}`);
    visible.setAttribute('aria-hidden', 'true');
    rating.append(visible, createElement('span', 'product-list-sr', `Rated ${product.rating.toFixed(1)} out of 5`));
    meta.append(rating);
  }

  item.append(
    image,
    createElement(`h${level}`, 'product-list-title', product.title || 'Untitled product'),
    createElement('p', 'product-list-brand', product.brand || ''),
    meta,
  );
  return item;
}

/**
 * Runs one load cycle: placeholders, then products, the empty state or the error state.
 * The state lives in data-state on the block; the CSS styles each state from it.
 */
async function load(block, settings, ui) {
  const {
    status, list, retry, level,
  } = ui;

  block.dataset.state = 'loading';
  block.setAttribute('aria-busy', 'true');
  list.replaceChildren(...Array.from({ length: settings.limit }, renderSkeletonItem));
  // keep keyboard focus on the page when the retry button it was on disappears
  if (retry.contains(document.activeElement)) status.focus();
  retry.hidden = true;
  status.textContent = 'Loading products…';

  try {
    const products = await fetchProducts(settings);
    if (products.length) {
      list.replaceChildren(...products.map((product) => renderProduct(product, level)));
      block.dataset.state = 'loaded';
      status.textContent = `${products.length} products`;
    } else {
      list.replaceChildren();
      block.dataset.state = 'empty';
      status.textContent = 'No products found.';
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Product list: loading failed', error);
    list.replaceChildren();
    block.dataset.state = 'error';
    status.textContent = 'Products could not be loaded.';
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

  // role="status" is a polite live region: screen readers announce each new message. It must
  // be in the page before the text changes, so it is created empty and filled by load()
  const status = createElement('p', 'product-list-status');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;

  const list = createElement('ul', 'product-list-items');
  const retry = createElement('button', 'button secondary product-list-retry', 'Try again');
  retry.type = 'button';
  retry.hidden = true;

  const ui = {
    status, list, retry, level: headingLevel(block),
  };
  block.replaceChildren(status, list, retry);
  retry.addEventListener('click', () => load(block, settings, ui));

  // not awaited on purpose: loadBlock() awaits decorate(), and sections load one after the
  // other, so awaiting the API here would hold back the rest of the page (and LCP when the
  // block is in the first section). The placeholders are in place synchronously instead.
  load(block, settings, ui);
}
