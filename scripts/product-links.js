/*
 * Links from product cards to product pages (learning plan, module 6), shared by the
 * Product List and Product Browser blocks. Both targets are authored (aem-content links), so
 * moving the product pages means changing a link in the editor, not the code:
 * - "Product pages folder" (product-folder): where the generated pages live (JSON2HTML),
 *   /products → /products/12
 * - "Detail page" (detail-page): the template page that reads the id from the URL,
 *   /products/product → /products/product?id=12
 * On the site the folder wins when it's set. In the Universal Editor the template page wins:
 * generated pages exist only on Edge Delivery (made at preview), not on the author, so a
 * folder link would lead nowhere there.
 * Note: the folder only decides the links. Which path the pages are generated under is the
 * json2html worker's "path" setting (docs/configuration-service.md); both must agree.
 */

/** A trimmed string setting from readBlockConfig(), or ''. */
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * The two link settings of a block.
 * @param {object} config the block's readBlockConfig() result
 * @returns {{folder: string, detailPage: string}}
 */
export function readProductLinks(config) {
  return { folder: text(config['product-folder']), detailPage: text(config['detail-page']) };
}

/** Same-origin URLs stay relative: they work on localhost, aem.page, aem.live and the author. */
const relative = (url) => (url.origin === window.location.origin
  ? `${url.pathname}${url.search}`
  : url.href);

/**
 * The link to one product's page, or null when no target is set or the id isn't valid.
 * @param {{folder: string, detailPage: string}} links from readProductLinks()
 * @param {number} id the product id
 * @param {boolean} inEditor whether the block is in the Universal Editor
 * @returns {string|null}
 */
export function productHref({ folder, detailPage }, id, inEditor = false) {
  if (!Number.isInteger(id) || id < 1) return null;
  const useFolder = folder && !(inEditor && detailPage);
  try {
    if (useFolder) {
      const url = new URL(folder, window.location.href);
      // a page link may come as /products, /products/ or /content/…/products.html
      const path = url.pathname.replace(/\.html$/, '').replace(/\/+$/, '');
      return relative(new URL(`${path}/${id}`, url.origin));
    }
    if (detailPage) {
      const url = new URL(detailPage, window.location.href);
      url.searchParams.set('id', id);
      url.hash = '';
      return relative(url);
    }
  } catch {
    // an unusable authored link: no link rather than a broken one
  }
  return null;
}
