/*
 * Product Detail Block (learning plan, module 6)
 * One DummyJSON product, rendered in the browser on one authored template page.
 *
 * Which product: the block's Product id setting when authored, else ?id= in the page URL
 * (/products/product?id=12, the link the Product List and Product Browser build). In the
 * Universal Editor, where the page URL has no id, it previews product 1.
 *
 * Authored structure (see _product-detail.json): a key-value block, one row per setting or
 * label, read by name with readBlockConfig(). The labels are required in the model and the
 * block holds no fallback texts: an element whose label is missing is left out.
 *   <div class="product-detail">
 *     <div><div>product-id</div><div>12</div></div>          (optional)
 *     <div><div>not-found-message</div><div>…</div></div>
 *     …
 *   </div>
 * Everything around the product (a back link to the list, other sections) is default content
 * on the layout page /fragments/product-page, with this block's labels: product pages get it
 * from their Product Page template (scripts/template-layout.js).
 *
 * Templates: htm with a DOM h() (scripts/vendor/htm-dom.min.js, 0.8 KB gzipped), no Preact.
 * Each html`…` returns real elements once; later changes (selected image, states) set a few
 * properties by hand. The components are plain functions: <${Gallery} …/> calls Gallery(props).
 *
 * Full-screen view: the main image is a button that opens a native <dialog> with showModal().
 * The browser handles the modal part: top layer, inert page, focus in and back, Esc.
 *
 * Two sources for the same Product({ product, labels }) view:
 * - Template page (/products/product?id=12): the block fetches the product from DummyJSON.
 *   Client-rendered: crawlers get one URL whose HTML has no product; the block sets the title,
 *   description and canonical with JavaScript and marks unknown ids noindex (a "soft 404").
 *   The canonical points at the generated page when the site sets a product pages folder.
 * - Generated page (/products/12, JSON2HTML, see json2html/product.html): the product is in the
 *   page's own markup, read back by element type and row name; nothing is fetched and the head
 *   is left alone (the server already wrote the title and description). The rows:
 *     <div><div><p><picture>…</picture></p>… <h1>Title</h1> <p>Description</p></div></div>
 *     <div><div>Brand</div><div>Essence</div></div>   (also category, price, rating,
 *     …                                                availability, sku, warranty,
 *                                                       shipping, returns)
 * See docs/learning-plan.md, module 6.
 */

import { readBlockConfig } from '../../scripts/aem.js';
import { isInEditor } from '../../scripts/scripts.js';
import { productPageUrl } from '../../scripts/product-links.js';
import { html } from '../../scripts/vendor/htm-dom.min.js';

const API = 'https://dummyjson.com/products';
const FIELDS = [
  'id', 'title', 'description', 'category', 'brand', 'price', 'rating', 'availabilityStatus',
  'images', 'thumbnail', 'sku', 'warrantyInformation', 'shippingInformation', 'returnPolicy',
].join(',');
const TIMEOUT_MS = 8000;
const PREVIEW_ID = 1;
const ORIGINS = ['https://dummyjson.com', 'https://cdn.dummyjson.com'];

/** Row names of a generated page's product data (toClassName of the first cell) → fields. */
const DATA_ROWS = {
  brand: 'brand',
  category: 'category',
  price: 'price',
  rating: 'rating',
  availability: 'availabilityStatus',
  sku: 'sku',
  warranty: 'warrantyInformation',
  shipping: 'shippingInformation',
  returns: 'returnPolicy',
};
const NUMBERS = ['price', 'rating'];

const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** An API answer of "no such product": not an error, the not-found state. */
class NotFoundError extends Error {}

/** Fills {placeholders} in an authored label; a missing label stays missing (undefined). */
const format = (template, values) => template?.replace(
  /\{(\w+)\}/g,
  (match, key) => (Object.hasOwn(values, key) ? values[key] : match),
);

/** An image URL we can use: https, or same-origin (the media bus, also on localhost). */
const isImageUrl = (value) => {
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === 'https:' || url.origin === window.location.origin;
  } catch {
    return false;
  }
};

/**
 * The same image at another width. Only media bus images (/media_…, a generated page's
 * pictures) have renditions; other URLs come back unchanged (DummyJSON has one size).
 */
function rendition(src, width) {
  const url = new URL(src, window.location.href);
  if (!url.pathname.split('/').pop().startsWith('media_')) return src;
  url.searchParams.set('width', width);
  url.searchParams.set('format', 'webply');
  url.searchParams.set('optimize', 'medium');
  return url.href;
}

/** A product id: a whole number from 1 up, or null. Anything else in the URL is ignored. */
function parseId(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,9}$/.test(text)) return null;
  const id = Number(text);
  return id > 0 ? id : null;
}

/**
 * Reads the product id setting and the labels. Labels have no defaults: a missing one is
 * undefined (the template pre-fills new blocks; the required-field check flags gaps).
 */
function getConfig(block) {
  const config = readBlockConfig(block);
  const labels = Object.fromEntries(Object.entries(config)
    .filter(([key, value]) => key !== 'product-id' && !(key in DATA_ROWS)
      && typeof value === 'string' && value.trim())
    .map(([key, value]) => [key, value.trim()]));
  return { labels, productId: parseId(config['product-id']), config };
}

/**
 * The product written into the page by JSON2HTML, or null on any other page. Read by element
 * type (pictures, the h1, the paragraph after it) and by row name, never by position, into
 * the same shape the API returns.
 */
function readProduct(block, config) {
  const cell = [...block.querySelectorAll(':scope > div > div:only-child')]
    .find((element) => element.querySelector('h1'));
  if (!cell) return null;
  const title = cell.querySelector('h1');
  // the description: the first text paragraph after the title
  let description = title.nextElementSibling;
  while (description && (description.tagName !== 'P' || description.querySelector('picture, img'))) {
    description = description.nextElementSibling;
  }
  const product = {
    title: title.textContent.trim(),
    description: description?.textContent.trim() || '',
    images: [...cell.querySelectorAll('img')].map((img) => img.src).filter(isImageUrl),
  };
  Object.entries(DATA_ROWS).forEach(([row, field]) => {
    const value = typeof config[row] === 'string' ? config[row].trim() : '';
    if (!value) return;
    product[field] = NUMBERS.includes(field) ? Number(value) : value;
  });
  return product.title ? product : null;
}

/**
 * Fetches one product. Throws NotFoundError on a 404, an Error on network errors, timeouts,
 * other non-2xx responses and unexpected payloads.
 */
async function fetchProduct(id) {
  const url = new URL(`${API}/${id}`);
  url.searchParams.set('select', FIELDS);
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (response.status === 404) throw new NotFoundError(`No product ${id}`);
  if (!response.ok) throw new Error(`DummyJSON responded ${response.status}`);
  const product = await response.json();
  if (!product || typeof product !== 'object' || product.id !== id) {
    throw new Error('Unexpected DummyJSON response');
  }
  return product;
}

/* ---------- page head ---------- */

/** Sets (or adds) a <meta name> or <link rel> in the head. */
function setHead(selector, create, attribute, value) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = create();
    document.head.append(element);
  }
  element.setAttribute(attribute, value);
}

/**
 * Describes the shown product in the head, for browser tabs, sharing and the crawlers that run
 * JavaScript. Never in the editor, whose frame is the author's page, not the product's.
 */
function updateHead(product) {
  document.title = product.title;
  if (product.description) {
    setHead('meta[name="description"]', () => html`<meta name="description" />`, 'content', product.description);
  }
  // the generated page (/products/12) is the product's real URL when the site has one;
  // otherwise this template URL with its id
  const canonical = new URL(window.location.pathname, window.location.origin);
  canonical.searchParams.set('id', product.id);
  const href = productPageUrl(product.id) || canonical.href;
  setHead('link[rel="canonical"]', () => html`<link rel="canonical" />`, 'href', href);
}

/** Asks search engines not to index this URL: no product here, though the server said 200. */
function markNotFound() {
  setHead('meta[name="robots"]', () => html`<meta name="robots" />`, 'content', 'noindex');
}

/* ---------- components ---------- */

/**
 * The full-screen view: a native modal dialog with the image and a close button. Closes on
 * the button, on Esc (the browser) and on a click on the backdrop (a click on the dialog
 * element itself, outside its content).
 */
function Lightbox({ product, labels }) {
  const dialog = html`
    <dialog class="product-detail-lightbox" aria-label=${product.title || null}
      onClick=${(event) => { if (event.target === dialog) dialog.close(); }}>
      <button type="button" class="button secondary product-detail-lightbox-close"
        onClick=${() => dialog.close()}>${labels['close-label']}</button>
      <img alt=${product.title || ''} />
    </dialog>`;
  return dialog;
}

/**
 * The main image, the thumbnail buttons and the full-screen view. The selected image is the
 * gallery's only state: a variable, and the few properties that show it.
 */
function Gallery({ product, labels, inEditor }) {
  const images = (Array.isArray(product.images) ? product.images : []).filter(isImageUrl);
  if (!images.length && isImageUrl(product.thumbnail)) images.push(product.thumbnail);
  if (!images.length) {
    return html`<div class="product-detail-gallery"><div class="product-detail-image"></div></div>`;
  }

  const count = images.length;
  let current = 0;

  // the product image is the page's largest element (LCP): fetch it first, not lazily
  const main = html`<img src=${rendition(images[0], 750)} alt=${product.title || ''} width="600"
    height="600" fetchpriority="high" decoding="async" />`;

  // full screen needs both labels: without them the buttons would have no name. In the editor
  // a modal over the canvas would only get in the way.
  const canZoom = labels['zoom-label'] && labels['close-label'] && !inEditor;
  const lightbox = canZoom && html`<${Lightbox} product=${product} labels=${labels} />`;
  const zoomLabel = () => format(labels['zoom-label'], { index: current + 1, count });
  const openLightbox = () => {
    // the large rendition, loaded only now (DummyJSON images have one size)
    lightbox.querySelector('img').src = rendition(images[current], 2000);
    lightbox.showModal();
  };
  const zoom = canZoom && html`
    <button type="button" class="product-detail-zoom" aria-label=${zoomLabel()}
      onClick=${openLightbox}>${main}</button>`;

  // one button per image; without its label a button would have no name, so none are made
  const thumbs = count > 1 && labels['image-label'] ? images.map((src, index) => html`
    <button type="button" aria-pressed=${String(index === 0)}
      aria-label=${format(labels['image-label'], { index: index + 1, count })}>
      <img src=${rendition(src, 160)} alt="" width="80" height="80" loading="lazy" />
    </button>`) : [];

  function select(index) {
    current = index;
    main.src = rendition(images[index], 750);
    thumbs.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    zoom?.setAttribute('aria-label', zoomLabel());
  }
  // one listener for all thumbnails: the clicked button's position is the image's
  const onThumbClick = (event) => {
    const button = event.target.closest('button');
    if (button) select(thumbs.indexOf(button));
  };

  return html`
    <div class="product-detail-gallery">
      <div class="product-detail-image">${zoom || main}</div>
      ${thumbs.length > 0 && html`
        <div class="product-detail-thumbs" role="group" aria-label=${labels['gallery-label']}
          onClick=${onThumbClick}>
          ${thumbs}
        </div>`}
      ${lightbox}
    </div>`;
}

function Meta({ product, labels }) {
  const rating = Number.isFinite(product.rating) ? product.rating.toFixed(1) : null;
  const parts = [
    Number.isFinite(product.price) && html`
      <span class="product-detail-price">${price.format(product.price)}</span>`,
    rating && html`
      <span class="product-detail-rating">
        <span aria-hidden="true">★ ${rating}</span>
        ${labels['rating-label'] && html`
          <span class="product-detail-sr">${format(labels['rating-label'], { rating })}</span>`}
      </span>`,
    product.availabilityStatus && html`
      <span class="product-detail-availability">${product.availabilityStatus}</span>`,
  ].filter(Boolean);
  return parts.length ? html`<p class="product-detail-meta">${parts}</p>` : null;
}

function Specs({ product, labels }) {
  const rows = [
    ['sku-label', product.sku],
    ['warranty-label', product.warrantyInformation],
    ['shipping-label', product.shippingInformation],
    ['returns-label', product.returnPolicy],
  ].filter(([label, value]) => labels[label] && value);
  if (!rows.length) return null;
  return html`
    ${labels['details-label'] && html`
      <h2 class="product-detail-specs-title">${labels['details-label']}</h2>`}
    <dl class="product-detail-specs">
      ${rows.map(([label, value]) => html`<dt>${labels[label]}</dt><dd>${value}</dd>`)}
    </dl>`;
}

/**
 * The product view, from a plain product object (API data). All text goes in as text nodes:
 * API data is never parsed as HTML.
 */
function Product({ product, labels, inEditor }) {
  const origin = [product.brand, product.category].filter(Boolean).join(' · ');
  // the h1 is the page's: the template page has no heading of its own
  return html`
    <div class="product-detail-product">
      <${Gallery} product=${product} labels=${labels} inEditor=${inEditor} />
      <div class="product-detail-info">
        <h1 class="product-detail-title">${product.title || ''}</h1>
        ${origin && html`<p class="product-detail-origin">${origin}</p>`}
        <${Meta} product=${product} labels=${labels} />
        ${product.description && html`
          <p class="product-detail-description">${product.description}</p>`}
        <${Specs} product=${product} labels=${labels} />
      </div>
    </div>`;
}

/** The loading placeholder: same boxes as the product view, so nothing moves on load. */
const Skeleton = () => html`
  <div class="product-detail-product product-detail-skeleton" aria-hidden="true">
    <div class="product-detail-gallery"><div class="product-detail-image"></div></div>
    <div class="product-detail-info">
      <p class="product-detail-title"></p>
      <p class="product-detail-origin"></p>
      <p class="product-detail-meta"></p>
      <p class="product-detail-description"></p>
    </div>
  </div>`;

/* ---------- loading ---------- */

/** One load cycle; the state lives in data-state on the block, the CSS styles each state. */
async function load(block, id, { labels, inEditor }, ui) {
  const { status, content, retry } = ui;
  block.dataset.state = 'loading';
  block.setAttribute('aria-busy', 'true');
  if (retry.contains(document.activeElement)) status.focus();
  retry.hidden = true;
  status.textContent = labels['loading-message'] || '';
  content.replaceChildren(html`<${Skeleton} />`);

  try {
    if (!id) throw new NotFoundError('No product id in the URL');
    const product = await fetchProduct(id);
    content.replaceChildren(html`<${Product} product=${product} labels=${labels} inEditor=${inEditor} />`);
    block.dataset.state = 'loaded';
    status.textContent = '';
    if (!inEditor) updateHead(product);
  } catch (error) {
    content.replaceChildren();
    if (error instanceof NotFoundError) {
      block.dataset.state = 'not-found';
      status.textContent = labels['not-found-message'] || '';
      if (!inEditor) markNotFound();
    } else {
      // eslint-disable-next-line no-console
      console.error('Product detail: loading failed', error);
      block.dataset.state = 'error';
      status.textContent = labels['error-message'] || '';
      retry.hidden = !labels['retry-label'];
    }
  } finally {
    block.removeAttribute('aria-busy');
  }
}

/** Opens the connections early: the product request and its images go to these origins. */
function preconnect() {
  ORIGINS.forEach((href) => {
    if (document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) return;
    // fetch() to another origin uses a CORS connection, which needs crossorigin; plain <img>
    // requests use one without it. A hint with the wrong mode opens a connection nobody uses.
    const crossorigin = href === ORIGINS[0] ? 'anonymous' : null;
    document.head.append(html`<link rel="preconnect" href=${href} crossorigin=${crossorigin} />`);
  });
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const { labels, productId, config } = getConfig(block);
  const inEditor = isInEditor(block);

  // a generated page (JSON2HTML) carries its product: render it, nothing to fetch or wait for
  const product = readProduct(block, config);
  if (product) {
    block.dataset.state = 'loaded';
    block.replaceChildren(html`
      <div class="product-detail-content">
        <${Product} product=${product} labels=${labels} inEditor=${inEditor} />
      </div>`);
    return;
  }

  const urlId = parseId(new URLSearchParams(window.location.search).get('id'));
  const id = productId || urlId || (inEditor ? PREVIEW_ID : null);
  preconnect();

  // role="status": a polite live region, in the page before its text changes
  const ui = {
    status: html`<p class="product-detail-status" role="status" tabindex="-1"></p>`,
    content: html`<div class="product-detail-content"></div>`,
    retry: html`
      <button type="button" class="button secondary product-detail-retry" hidden
        onClick=${() => load(block, id, { labels, inEditor }, ui)}>${labels['retry-label']}</button>`,
  };
  block.replaceChildren(ui.status, ui.content, ui.retry);
  if (inEditor && !productId && !urlId) {
    // editor only (never published): says why a product shows on a template page
    block.prepend(html`
      <p class="product-detail-editor-note">
        Editor preview: product ${PREVIEW_ID}. On the site, the product comes from ?id= in the page URL.
      </p>`);
  }

  // not awaited: decorate() would hold back the section (and LCP) until the API answers
  load(block, id, { labels, inEditor }, ui);
}
