import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  getMetadata,
  toClassName,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
} from './aem.js';

/*
 * Page templates: what the "Page template" page property (the reserved `template` property,
 * models/_page.json) does for each value. One place for every template's settings:
 *
 * - layout:  an authored page whose content every page with this template shows, around the
 *            page's own content (scripts/template-layout.js). Authors edit it once, on that page.
 * - filters: editor only, which blocks authors can add (scripts/template-filters.js).
 *
 * "cms-page" (the default) and pages without a template have no entry: nothing changes for them.
 * The map lives here, not in a module of its own: every static import of scripts.js is one more
 * request in a row before any page can show (measured in docs/learning-plan.md, module 6).
 */
const TEMPLATES = {
  'product-page': {
    layout: '/fragments/product-page',
    filters: {
      section: 'product-page-section',
    },
  },
  // the all products page (/all-products, JSON2HTML: json2html/product-index.html)
  'product-index': {
    layout: '/fragments/product-index',
  },
};

/**
 * The settings of the current page's template.
 * @returns {{layout?: string, filters?: Object<string, string>}|undefined}
 */
export function getTemplate() {
  return TEMPLATES[toClassName(getMetadata('template'))];
}

/** True on the layout page itself (/fragments/product-page, or its /content/… path in AEM). */
const isLayoutPage = (layout) => window.location.pathname.replace(/\.html$/, '').endsWith(layout);

/**
 * Puts the page template's authored layout around the page's content. Call it on the
 * undecorated main, before decorateMain(). Pages without a layout, and the layout page itself,
 * load nothing. On the others, the layout's HTML and the code that merges it
 * (scripts/template-layout.js) are requested at the same time: one round trip, not three.
 * @param {Element} main The main element
 */
export async function applyTemplateLayout(main) {
  const path = getTemplate()?.layout;
  if (!main || !path || isLayoutPage(path)) return;
  const html = fetch(`${path}.plain.html`)
    .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`${response.status}`))));
  // mergeLayout handles a failed fetch; this catch only covers a failed import below
  html.catch(() => {});
  try {
    const { default: mergeLayout } = await import('./template-layout.js');
    await mergeLayout(main, path, html);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Template layout code could not be loaded; showing the page\'s own content', error);
  }
}

/**
 * Moves all the attributes from a given elmenet to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveAttributes(from, to, attributes) {
  if (!attributes) {
    // eslint-disable-next-line no-param-reassign
    attributes = [...from.attributes].map(({ nodeName }) => nodeName);
  }
  attributes.forEach((attr) => {
    const value = from.getAttribute(attr);
    if (value) {
      to?.setAttribute(attr, value);
      from.removeAttribute(attr);
    }
  });
}

/**
 * Move instrumentation attributes from a given element to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveInstrumentation(from, to) {
  moveAttributes(
    from,
    to,
    [...from.attributes]
      .map(({ nodeName }) => nodeName)
      .filter((attr) => attr.startsWith('data-aue-') || attr.startsWith('data-richtext-')),
  );
}

/**
 * Tells whether an element is rendered for editing in the Universal Editor.
 * Only the author-side rendering carries data-aue-* instrumentation (it is what lets the
 * editor select a component); aem.page and aem.live never do. So the markup itself is the
 * signal: no URL, hostname or iframe sniffing needed.
 * Call it before moving instrumentation off the element (e.g. before replacing rows).
 * @param {Element} element the element to check, usually the block
 * @returns {boolean} true if the element is instrumented for the Universal Editor
 */
export function isInEditor(element) {
  return !!element?.closest('[data-aue-resource]');
}

/**
 * Reads a boolean page metadata flag.
 * Accepts "true" (Universal Editor toggles) as well as "yes"/"on" (bulk metadata sheets).
 * @param {string} name the metadata name
 * @returns {boolean} true if the flag is set
 */
function isMetadataEnabled(name) {
  return ['true', 'yes', 'on'].includes(getMetadata(name).trim().toLowerCase());
}

/**
 * Applies the page-level header/footer switches (page properties "Hide header" / "Hide footer").
 * Runs in the eager phase, before the body is shown, so the CSS can drop the space
 * reserved for the header before first paint (no layout shift).
 * The body classes are the single source of truth for loadLazy() and styles.css.
 */
function decoratePageChrome() {
  document.body.classList.toggle('hide-header', isMetadataEnabled('hide-header'));
  document.body.classList.toggle('hide-footer', isMetadataEnabled('hide-footer'));
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks() {
  try {
    // TODO: add auto block, if needed
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
export function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateBlocks(main);
  decorateButtons(main);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  decoratePageChrome();
  const main = doc.querySelector('main');
  if (main) {
    // a page template's authored layout around the page's content (scripts/template-layout.js)
    await applyTemplateLayout(main);
    decorateMain(main);
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  // hidden header/footer: skip the block entirely, so header.js/css and /nav are never fetched
  if (!doc.body.classList.contains('hide-header')) loadHeader(doc.querySelector('header'));

  const main = doc.querySelector('main');
  await loadSections(main);

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  if (!doc.body.classList.contains('hide-footer')) loadFooter(doc.querySelector('footer'));

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  // eslint-disable-next-line import/no-cycle
  window.setTimeout(() => import('./delayed.js'), 3000);
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
