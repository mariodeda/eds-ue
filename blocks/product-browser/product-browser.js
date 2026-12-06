/*
 * Product Browser Block (learning plan, module 5)
 * Search, filter, sort and paginate the DummyJSON products, with the state in the URL.
 * Built with Preact + Signals + htm (scripts/vendor/preact.min.js); the other blocks stay
 * vanilla JS. Only pages with this block load the library.
 *
 * Authored structure (see _product-browser.json): a key-value block, one row per setting or
 * label, read by name with readBlockConfig(). Every visible or announced text that doesn't
 * come from the API is authorable, and the model marks the labels required: the block holds no
 * fallback texts. A label left empty has no row; in the Universal Editor the page-wide
 * required-field check lists it (scripts/authoring.js), on the site that text is simply
 * missing.
 *   <div class="product-browser">
 *     <div><div>page-size</div><div>12</div></div>
 *     <div><div>search-label</div><div>Search products</div></div>
 *     <div><div>detail-page</div><div><a href="/products/product">…</a></div></div>
 *     …
 *   </div>
 * With a detail page set, each product title links to it with the product's id
 * (/products/product?id=12), read by the Product Detail block (module 6).
 *
 * Preact owns everything inside the block. That is fine here because the block has no
 * inline-editable content: the settings are edited in the properties panel, and the
 * Universal Editor instrumentation sits on the block element, which Preact never touches.
 */

import { readBlockConfig } from '../../scripts/aem.js';
import { isInEditor } from '../../scripts/scripts.js';
import {
  html, render, signal, computed, effect, batch, useRef,
} from '../../scripts/vendor/preact.min.js';

const API = 'https://dummyjson.com/products';
const FIELDS = 'id,title,brand,price,rating,thumbnail';
const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 30;
const SEARCH_DELAY_MS = 300;
const TIMEOUT_MS = 8000;

// sort options: the URL value, and what DummyJSON needs for it ({} = the API's own order)
const SORTS = {
  relevance: {},
  'price-asc': { sortBy: 'price', order: 'asc' },
  'price-desc': { sortBy: 'price', order: 'desc' },
  rating: { sortBy: 'rating', order: 'desc' },
  title: { sortBy: 'title', order: 'asc' },
};
const DEFAULT_SORT = 'relevance';

const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

let instanceCount = 0;

/** Fills {placeholders} in an authored label; a missing label stays missing (undefined). */
const format = (template, values) => template?.replace(
  /\{(\w+)\}/g,
  (match, key) => (Object.hasOwn(values, key) ? values[key] : match),
);

const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Reads page size and labels from the key-value rows. Labels have no defaults here: a missing
 * one is undefined, and the components leave out what it would have filled (the model's
 * template pre-fills new blocks instead). The page size is a setting, kept within 1–30.
 * @param {Element} block
 */
function getConfig(block) {
  const config = readBlockConfig(block);
  const settings = ['page-size', 'detail-page'];
  const labels = Object.fromEntries(Object.entries(config)
    .filter(([key, value]) => !settings.includes(key) && typeof value === 'string' && value.trim())
    .map(([key, value]) => [key, value.trim()]));
  const size = Number.parseInt(config['page-size'], 10);
  const pageSize = Number.isInteger(size) ? Math.min(Math.max(size, 1), MAX_PAGE_SIZE) : 0;
  const detailPage = typeof config['detail-page'] === 'string' ? config['detail-page'].trim() : '';
  return { labels, pageSize: pageSize || DEFAULT_PAGE_SIZE, detailPage };
}

/**
 * The link to a product's detail page: the authored page with ?id=. Same-origin links stay
 * relative, so they work on localhost, aem.page, aem.live and in the editor alike.
 * @returns {string|null} null without a detail page or a valid id
 */
function detailHref(detailPage, id) {
  if (!detailPage || !Number.isInteger(id)) return null;
  try {
    const url = new URL(detailPage, window.location.href);
    url.searchParams.set('id', id);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}` : url.href;
  } catch {
    return null;
  }
}

/* ---------- URL state ---------- */

const DEFAULT_FILTERS = {
  query: '', category: '', sort: DEFAULT_SORT, page: 1,
};

/**
 * Reads the filters from the URL. Anything invalid falls back to its default, so a
 * hand-edited or outdated link still shows something sensible.
 */
function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const query = (params.get('q') || '').trim().slice(0, 100);
  const category = params.get('category') || '';
  const sort = params.get('sort') || '';
  const page = Number.parseInt(params.get('page'), 10);
  return {
    query,
    // DummyJSON can't search within a category: a search wins over a category
    category: !query && /^[a-z0-9-]+$/.test(category) ? category : '',
    sort: Object.hasOwn(SORTS, sort) ? sort : DEFAULT_SORT,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/**
 * Builds the page URL for a set of filters. Defaults are left out (clean URLs), and other
 * parameters already on the page (utm_*, …) and the hash are kept.
 */
function buildUrl(filters) {
  const url = new URL(window.location.href);
  const set = (name, value, fallback) => {
    if (value === fallback) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  };
  set('q', filters.query, DEFAULT_FILTERS.query);
  set('category', filters.category, DEFAULT_FILTERS.category);
  set('sort', filters.sort, DEFAULT_FILTERS.sort);
  set('page', String(filters.page), String(DEFAULT_FILTERS.page));
  return url;
}

/* ---------- data ---------- */

/**
 * Fetches one page of products. Throws on network errors, timeouts, non-2xx responses and
 * unexpected payloads.
 * @param {object} filters query, category, sort, page
 * @param {number} pageSize
 * @param {AbortSignal} abortSignal aborted when a newer request replaces this one
 */
async function fetchProducts(filters, pageSize, abortSignal) {
  let path = API;
  if (filters.query) path = `${API}/search`;
  else if (filters.category) path = `${API}/category/${encodeURIComponent(filters.category)}`;

  const url = new URL(path);
  if (filters.query) url.searchParams.set('q', filters.query);
  url.searchParams.set('limit', pageSize);
  url.searchParams.set('skip', (filters.page - 1) * pageSize);
  url.searchParams.set('select', FIELDS);
  Object.entries(SORTS[filters.sort]).forEach(([key, value]) => url.searchParams.set(key, value));

  const response = await fetch(url, {
    signal: AbortSignal.any([abortSignal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`DummyJSON responded ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.products) || !Number.isInteger(data?.total)) {
    throw new Error('Unexpected DummyJSON response');
  }
  return { items: data.products, total: data.total };
}

// the category list is the same for every block on the page: fetched once, shared
let categoriesRequest;
function fetchCategories() {
  categoriesRequest ||= fetch(`${API}/categories`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    .then((response) => (response.ok ? response.json() : []))
    .then((list) => (Array.isArray(list) ? list : [])
      .filter((item) => typeof item?.slug === 'string')
      .map(({ slug, name }) => ({ slug, name: String(name || slug) })))
    .catch(() => []); // the select still works with "All categories" only
  return categoriesRequest;
}

/* ---------- state ---------- */

/**
 * Creates the state of one block: signals for the filters and the results, the actions
 * that change them, and the effect that loads products whenever the filters change.
 * Plain functions and signals, no components: the UI below only reads and calls them.
 */
function createStore({ labels, pageSize, syncUrl }) {
  const initial = syncUrl ? readUrl() : DEFAULT_FILTERS;

  // what the visitor asked for (mirrored in the URL)
  const filters = {
    query: signal(initial.query),
    category: signal(initial.category),
    sort: signal(initial.sort),
    page: signal(initial.page),
  };
  // the search field's text while typing, before it becomes the query
  const draft = signal(initial.query);

  // what is on screen: kept until the next response, so paging doesn't flash empty
  const status = signal('loading'); // loading | loaded | empty | error
  const products = signal([]);
  const total = signal(0);
  const shownPage = signal(initial.page);
  const categories = signal([]);
  const attempt = signal(0); // bumped by "Try again" to re-run the load effect

  const pages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));
  const summary = computed(() => {
    if (!products.value.length) return '';
    const from = (shownPage.value - 1) * pageSize + 1;
    return format(labels['results-message'], {
      from, to: from + products.value.length - 1, count: total.value,
    }) ?? '';
  });
  // what screen readers hear in the live region
  const announcement = computed(() => ({
    loading: labels['loading-message'],
    loaded: summary.value,
    empty: labels['empty-message'],
    error: labels['error-message'],
  }[status.value] ?? ''));

  const currentFilters = () => Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [key, value.peek()]),
  );

  /**
   * Changes filters together (one load, not one per signal) and records them in the URL.
   * push: a new history entry (Back returns here); replace: updates the current one.
   */
  function commit(changes, mode) {
    batch(() => Object.entries(changes).forEach(([key, value]) => {
      filters[key].value = value;
    }));
    if (!syncUrl) return;
    const url = buildUrl(currentFilters());
    if (url.href === window.location.href) return;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }

  let searchTimer;
  // true once a typing session has its own history entry: later pauses refine that entry
  let typingEntry = false;
  const endTyping = () => {
    clearTimeout(searchTimer);
    typingEntry = false;
  };

  const actions = {
    // typing: search after a pause. The first search of a session is a new history entry
    // (Back returns to the results before it), later pauses replace it, so typing "phone"
    // doesn't leave "p", "ph", "pho"… in the history
    typeSearch(text) {
      draft.value = text;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        const changed = actions.search(typingEntry ? 'replace' : 'push');
        if (changed) typingEntry = true;
      }, SEARCH_DELAY_MS);
    },
    // Enter, or a pause while typing; returns whether the query changed
    search(mode = 'push') {
      clearTimeout(searchTimer);
      const query = draft.peek().trim();
      if (query === filters.query.peek()) return false;
      commit({ query, category: '', page: 1 }, mode);
      return true;
    },
    setCategory(category) {
      endTyping();
      draft.value = '';
      commit({ category, query: '', page: 1 }, 'push');
    },
    setSort(sort) {
      endTyping();
      commit({ sort, page: 1 }, 'push');
    },
    goTo(page) {
      endTyping();
      commit({ page }, 'push');
    },
    retry() {
      attempt.value += 1;
    },
    // Back / Forward: the URL changed, the signals follow (no new history entry)
    fromUrl() {
      endTyping();
      const next = readUrl();
      batch(() => {
        Object.entries(next).forEach(([key, value]) => { filters[key].value = value; });
        draft.value = next.query;
      });
    },
  };

  // Runs now and again whenever a signal it reads changes: the filters, or attempt.
  // The returned cleanup runs before the next run, so a slower, older request is aborted
  // and can never overwrite newer results (no race between responses).
  const dispose = effect(() => {
    const request = {
      query: filters.query.value,
      category: filters.category.value,
      sort: filters.sort.value,
      page: filters.page.value,
      attempt: attempt.value,
    };
    const controller = new AbortController();
    status.value = 'loading';

    fetchProducts(request, pageSize, controller.signal)
      .then(({ items, total: count }) => {
        const lastPage = Math.max(1, Math.ceil(count / pageSize));
        if (request.page > lastPage) {
          // ?page=99 on a 17-page list: correct the URL and load the last page instead
          commit({ page: lastPage }, 'replace');
          return;
        }
        batch(() => {
          products.value = items;
          total.value = count;
          shownPage.value = request.page;
          status.value = items.length ? 'loaded' : 'empty';
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return; // replaced by a newer request: not an error
        // eslint-disable-next-line no-console
        console.error('Product browser: loading failed', error);
        batch(() => {
          products.value = [];
          status.value = 'error';
        });
      });

    return () => controller.abort();
  });

  fetchCategories().then((list) => { categories.value = list; });

  return {
    filters,
    draft,
    status,
    products,
    shownPage,
    pages,
    summary,
    announcement,
    categories,
    actions,
    currentFilters,
    dispose: () => {
      endTyping();
      dispose();
    },
  };
}

/* ---------- components ---------- */

function Toolbar({ store, labels, id }) {
  const {
    filters, draft, categories, actions,
  } = store;
  return html`
    <form class="product-browser-toolbar" role="search"
      onSubmit=${(event) => { event.preventDefault(); actions.search(); }}>
      <div class="product-browser-field product-browser-search">
        ${labels['search-label'] && html`<label for=${`${id}-search`}>${labels['search-label']}</label>`}
        <input id=${`${id}-search`} type="search" autocomplete="off"
          value=${draft.value} placeholder=${labels['search-placeholder']}
          aria-label=${labels['search-label'] ? undefined : labels['search-placeholder']}
          onInput=${(event) => actions.typeSearch(event.currentTarget.value)} />
      </div>
      <div class="product-browser-field">
        ${labels['category-label'] && html`<label for=${`${id}-category`}>${labels['category-label']}</label>`}
        <select id=${`${id}-category`} value=${filters.category.value}
          onChange=${(event) => actions.setCategory(event.currentTarget.value)}>
          <option value="">${labels['category-all']}</option>
          ${categories.value.map(({ slug, name }) => html`<option key=${slug} value=${slug}>${name}</option>`)}
        </select>
      </div>
      <div class="product-browser-field">
        ${labels['sort-label'] && html`<label for=${`${id}-sort`}>${labels['sort-label']}</label>`}
        <select id=${`${id}-sort`} value=${filters.sort.value}
          onChange=${(event) => actions.setSort(event.currentTarget.value)}>
          ${Object.keys(SORTS).map((key) => html`<option key=${key} value=${key}>${labels[`sort-${key}`]}</option>`)}
        </select>
      </div>
    </form>
  `;
}

/**
 * A placeholder card: same elements and fixed line heights as a product card, so swapping
 * them moves nothing (module 4).
 */
function SkeletonCard() {
  return html`
    <li class="product-browser-item product-browser-skeleton" aria-hidden="true">
      <div class="product-browser-image"></div>
      <p class="product-browser-title"></p>
      <p class="product-browser-brand"></p>
      <p class="product-browser-meta"></p>
    </li>
  `;
}

function ProductCard({ product, labels, detailPage }) {
  const rating = Number.isFinite(product.rating) ? product.rating.toFixed(1) : '';
  const ratingText = rating && format(labels['rating-label'], { rating });
  const title = product.title || labels['untitled-label'];
  const href = detailHref(detailPage, product.id);
  // API text is rendered as text: Preact escapes it, it is never parsed as HTML
  return html`
    <li class="product-browser-item">
      <div class="product-browser-image">
        ${isHttpsUrl(product.thumbnail) && html`
          <img src=${product.thumbnail} alt="" width="300" height="300" loading="lazy" decoding="async" />
        `}
      </div>
      <h3 class="product-browser-title">
        ${href ? html`<a class="product-browser-link" href=${href}>${title}</a>` : title}
      </h3>
      <p class="product-browser-brand">${product.brand || ''}</p>
      <p class="product-browser-meta">
        ${Number.isFinite(product.price) && html`<span class="product-browser-price">${price.format(product.price)}</span>`}
        ${rating && html`
          <span class="product-browser-rating">
            <span aria-hidden="true">★ ${rating}</span>
            ${ratingText && html`<span class="product-browser-sr">${ratingText}</span>`}
          </span>
        `}
      </p>
    </li>
  `;
}

function Results({
  store, labels, pageSize, detailPage,
}) {
  const { status, products, actions } = store;

  if (status.value === 'error') {
    return html`
      <div class="product-browser-message">
        ${labels['error-message'] && html`<p>${labels['error-message']}</p>`}
        ${labels['retry-label'] && html`
          <button type="button" class="button secondary" onClick=${actions.retry}>${labels['retry-label']}</button>
        `}
      </div>
    `;
  }
  if (status.value === 'empty') {
    return html`
      <div class="product-browser-message">
        ${labels['empty-message'] && html`<p>${labels['empty-message']}</p>`}
      </div>
    `;
  }
  // first load, or loading after an error / empty result: placeholders
  if (!products.value.length) {
    return html`
      <ul class="product-browser-items">
        ${Array.from({ length: pageSize }, (_, index) => html`<${SkeletonCard} key=${index} />`)}
      </ul>
    `;
  }
  // loading another page: the current products stay, dimmed, until the new ones arrive
  return html`
    <ul class="product-browser-items" aria-busy=${status.value === 'loading' ? 'true' : undefined}>
      ${products.value.map((product) => html`<${ProductCard} key=${product.id} product=${product} labels=${labels} detailPage=${detailPage} />`)}
    </ul>
  `;
}

/** Page numbers to show: first, last, and the current one with its neighbours; null = gap. */
function pageItems(current, last) {
  const numbers = [...new Set([1, current - 1, current, current + 1, last])]
    .filter((page) => page >= 1 && page <= last)
    .sort((a, b) => a - b);
  return numbers.flatMap((page, index) => (
    index > 0 && page - numbers[index - 1] > 1 ? [null, page] : [page]
  ));
}

function Pagination({ store, labels, onNavigate }) {
  const { shownPage, pages, products } = store;
  // the wrapper is always there with a fixed height, so the page doesn't jump when it fills
  if (!products.value.length || pages.value < 2) {
    return html`<div class="product-browser-pagination"></div>`;
  }

  const current = shownPage.value;
  const last = pages.value;

  // real links: open in a new tab, copy and share all work; a plain click stays on the page
  const link = (page, text, extra = {}) => {
    const onClick = (event) => {
      const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (event.button !== 0 || modified) return; // let the browser open a new tab or window
      event.preventDefault();
      onNavigate(page);
    };
    const { href } = buildUrl({ ...store.currentFilters(), page });
    return html`<a href=${href} onClick=${onClick} ...${extra}>${text}</a>`;
  };
  // at the first or last page, previous / next is plain text, not a link to nowhere;
  // without its label it is left out (an empty link would be a nameless tab stop)
  const step = (page, text, rel) => {
    if (!text) return null;
    const content = page >= 1 && page <= last ? link(page, text, { rel }) : html`<span>${text}</span>`;
    return html`<li>${content}</li>`;
  };
  const pageItem = (page, index) => {
    if (page === null) {
      return html`<li key=${`gap-${index}`} class="product-browser-gap" aria-hidden="true">…</li>`;
    }
    const extra = {
      'aria-label': format(labels['page-label'], { page }),
      'aria-current': page === current ? 'page' : undefined,
    };
    return html`<li key=${page}>${link(page, page, extra)}</li>`;
  };

  return html`
    <div class="product-browser-pagination">
      <nav aria-label=${labels['pagination-label']}>
        <ul>
          ${step(current - 1, labels['previous-label'], 'prev')}
          ${pageItems(current, last).map(pageItem)}
          ${step(current + 1, labels['next-label'], 'next')}
        </ul>
      </nav>
    </div>
  `;
}

/*
 * The root component reads no signal value itself, so it renders once. Each child re-renders
 * only when a signal it reads changes, and the summary and the live region get the computed
 * signals themselves: Preact then updates those two text nodes directly, without re-rendering.
 */
function ProductBrowser({
  store, labels, pageSize, detailPage, id, block,
}) {
  const summaryRef = useRef(null);

  const onNavigate = (page) => {
    store.actions.goTo(page);
    // keyboard and screen reader users continue from the top of the new results
    summaryRef.current?.focus({ preventScroll: true });
    if (block.getBoundingClientRect().top < 0) block.scrollIntoView({ block: 'start' });
  };

  return html`
    <${Toolbar} store=${store} labels=${labels} id=${id} />
    <p class="product-browser-summary" tabindex="-1" ref=${summaryRef}>${store.summary}</p>
    <p class="product-browser-sr" role="status">${store.announcement}</p>
    <${Results} store=${store} labels=${labels} pageSize=${pageSize} detailPage=${detailPage} />
    <${Pagination} store=${store} labels=${labels} onNavigate=${onNavigate} />
  `;
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const { labels, pageSize, detailPage } = getConfig(block);
  // in the Universal Editor the state stays in memory: the editor's frame URL is left alone
  const syncUrl = !isInEditor(block);
  const store = createStore({ labels, pageSize, syncUrl });
  instanceCount += 1;
  const id = `product-browser-${instanceCount}`;

  // the key-value rows have been read: Preact renders into the empty block, synchronously,
  // so the toolbar and placeholders are in place before the block is shown (no layout shift)
  block.replaceChildren();
  render(html`
    <${ProductBrowser} store=${store} labels=${labels} pageSize=${pageSize} detailPage=${detailPage} id=${id} block=${block} />
  `, block);

  if (!syncUrl) return;
  const onPopState = () => {
    if (block.isConnected) {
      store.actions.fromUrl();
      return;
    }
    // the block was replaced (e.g. re-decorated): unmount it and stop listening
    window.removeEventListener('popstate', onPopState);
    store.dispose();
    render(null, block);
  };
  window.addEventListener('popstate', onPopState);
}
