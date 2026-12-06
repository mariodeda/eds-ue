/*
 * Template layouts: a page whose template has a layout (scripts/templates.js) shows that
 * authored page's content, with its own content filled in.
 *
 * Why: product pages (/products/product?id=12 today, /products/12 from JSON2HTML in step 2)
 * carry only product data. Everything around it (the back link, the labels of the Product Detail
 * block, any section added later) is authored once on /fragments/product-page and shows on
 * every product page. Publishing that one page updates them all; no product page is re-previewed.
 * AEM analogy: the structure of an editable template, with the page's own content in its slots.
 *
 * How the page and the layout combine (outside the editor):
 * - a block on the page fills the layout's block of the same name: its rows are added after the
 *   layout's rows, so for key-value blocks (readBlockConfig) a row on the page wins over the
 *   layout's row with the same name. That is how product data meets the authored labels.
 * - everything else on the page (sections, default content) follows the layout.
 *
 * In the Universal Editor the layout is shown but not editable here (the .plain.html of a page
 * carries no instrumentation), with a note saying where to edit it. The page's own content stays
 * after it, unmerged, so authors can still select and edit it.
 *
 * Runs in the eager phase, before the page is decorated, so the layout and the page's content
 * are decorated and shown together (no layout shift). The cost is one request before LCP.
 */

import { loadCSS } from './aem.js';
import getTemplate from './templates.js';

/** True on the layout page itself (/fragments/product-page, or its /content/… path in AEM). */
function isLayoutPage(layout) {
  return window.location.pathname.replace(/\.html$/, '').endsWith(layout);
}

/** Fetches the layout's authored content, or null if it can't be loaded. */
async function fetchLayout(path) {
  try {
    const response = await fetch(`${path}.plain.html`);
    if (!response.ok) throw new Error(`${response.status}`);
    const layout = document.createElement('div');
    layout.innerHTML = await response.text();
    // media of the layout page are relative to it, not to this page (as in the Fragment block)
    const base = new URL(path, window.location);
    layout.querySelectorAll('img[src^="./media_"], source[srcset^="./media_"]').forEach((element) => {
      const attribute = element.tagName === 'IMG' ? 'src' : 'srcset';
      element.setAttribute(attribute, new URL(element.getAttribute(attribute), base).href);
    });
    return layout;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(`Template layout ${path} could not be loaded; showing the page's own content`, error);
    return null;
  }
}

/** The blocks of an undecorated main: the elements with a class, directly in a section. */
const blocksOf = (container) => [...container.querySelectorAll(':scope > div > div[class]')];

/** Adds each page block's rows to the layout block of the same name; removes the page block. */
function fillSlots(main, layout) {
  const slots = new Map();
  blocksOf(layout).forEach((block) => {
    const name = block.classList[0];
    if (!slots.has(name)) slots.set(name, block);
  });
  blocksOf(main).forEach((block) => {
    const slot = slots.get(block.classList[0]);
    if (!slot) return;
    slot.append(...block.children);
    block.remove();
  });
}

/** Editor only: a section at the top saying where the layout is edited. */
function editorNote(path) {
  const section = document.createElement('div');
  const note = document.createElement('p');
  note.className = 'template-layout-note';
  note.textContent = `Page template layout: the content below comes from ${path} and is edited there. This page's own content follows it.`;
  section.append(note);
  return section;
}

/**
 * Puts the template's layout around the page's own content. Call it on the undecorated main,
 * before decorateMain(). Pages without a layout, and the layout page itself, are left as they are.
 * @param {Element} main The main element
 */
export default async function applyTemplateLayout(main) {
  const path = getTemplate()?.layout;
  if (!main || !path || isLayoutPage(path)) return;
  const layout = await fetchLayout(path);
  if (!layout) return;

  const inEditor = main.matches('[data-aue-resource]');
  if (inEditor) {
    loadCSS(`${window.hlx.codeBasePath}/styles/authoring.css`);
    main.prepend(editorNote(path), ...layout.children);
    return;
  }
  fillSlots(main, layout);
  // sections emptied by fillSlots (or authored empty) would only add space
  const own = [...main.children].filter((section) => section.childElementCount);
  main.replaceChildren(...layout.children, ...own);
}
