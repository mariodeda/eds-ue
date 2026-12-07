/*
 * Links from product cards to product pages (learning plan, module 6), shared by the
 * Product List and Product Browser blocks, and the canonical of the Product Detail template.
 * Both targets are authored, in two different places on purpose:
 * - The product pages folder is one value for the whole site: the "product-folder" column of
 *   the Metadata spreadsheet (/content/aem-eds-test/metadata, row "/**"), delivered to every
 *   page as <meta name="product-folder" content="/products">. Cards then link to /products/12,
 *   the page the json2html overlay generates. It's a public path, like the worker's "path",
 *   and both must agree: the folder decides only the links, the worker which pages exist
 *   (docs/configuration-service.md). Moving the pages = edit the sheet + the worker config.
 * - The detail page stays a block setting (aem-content "Detail page"): the template page that
 *   reads the id from the URL, /products/product → /products/product?id=12. It's what cards
 *   use in the Universal Editor, where generated pages don't exist and the Metadata sheet
 *   isn't applied (AEM renders the head), and on the site when no folder is set.
 */
import { getMetadata } from './aem.js';

/** A trimmed string setting from readBlockConfig(), or ''. */
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * The link targets for a block: the site's product pages folder and the block's detail page.
 * @param {object} config the block's readBlockConfig() result
 * @returns {{folder: string, detailPage: string}}
 */
export function readProductLinks(config) {
  return { folder: getMetadata('product-folder'), detailPage: text(config['detail-page']) };
}

/** Same-origin URLs stay relative: they work on localhost, aem.page, aem.live and the author. */
const relative = (url) => (url.origin === window.location.origin
  ? `${url.pathname}${url.search}`
  : url.href);

/**
 * The generated page of one product in a folder, as a URL.
 * @param {string} folder a path or URL: /products, /products/ or /content/…/products.html
 * @param {number} id the product id
 * @returns {URL}
 */
function folderUrl(folder, id) {
  const url = new URL(folder, window.location.href);
  const path = url.pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  return new URL(`${path}/${id}`, url.origin);
}

/** Whether an id can be part of a product URL. */
const validId = (id) => Number.isInteger(id) && id > 0;

/**
 * The link to one product's page, or null when no target is set or the id isn't valid.
 * @param {{folder: string, detailPage: string}} links from readProductLinks()
 * @param {number} id the product id
 * @param {boolean} inEditor whether the block is in the Universal Editor
 * @returns {string|null}
 */
export function productHref({ folder, detailPage }, id, inEditor = false) {
  if (!validId(id)) return null;
  const useFolder = folder && !(inEditor && detailPage);
  try {
    if (useFolder) return relative(folderUrl(folder, id));
    if (detailPage) {
      const url = new URL(detailPage, window.location.href);
      url.searchParams.set('id', id);
      url.hash = '';
      return relative(url);
    }
  } catch {
    // an unusable authored value: no link rather than a broken one
  }
  return null;
}

/**
 * The absolute URL of a product's generated page, from the site's product pages folder, or
 * null when no folder is set. For a canonical that points at /products/12, not ?id=12.
 * @param {number} id the product id
 * @returns {string|null}
 */
export function productPageUrl(id) {
  const folder = getMetadata('product-folder');
  if (!folder || !validId(id)) return null;
  try {
    return folderUrl(folder, id).href;
  } catch {
    return null;
  }
}
