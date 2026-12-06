/*
 * Page templates for the Universal Editor: which blocks authors can add depends on the page's
 * "Page template" (the template property in page-metadata, models/_page.json). Editor only:
 * scripts/editor-support.js runs it.
 *
 * The editor reads the allowed components from the data-aue-filter attribute of each
 * container in the canvas (main → "main", sections → "section"), and looks the id up in
 * component-filters.json. Those attributes are rendered the same on every page, so this swaps
 * them for the page's template, e.g. "section" → "product-page-section" on a product page.
 *
 * Guidance, not enforcement: the page still renders whatever is stored. A block added before
 * the template changed, a copied page or an import can still put any block on the page.
 * AEM analogy: the allowed-components policy of an editable template.
 */

import { getMetadata, toClassName } from './aem.js';

/** Per template: canvas filter id → filter id to use instead (ids in component-filters.json). */
const TEMPLATE_FILTERS = {
  'product-page': {
    section: 'product-page-section',
  },
};

/**
 * Applies the page template's filters to the canvas. Call it once the page is decorated and
 * again after each change the editor applies, since re-rendered sections come back with the
 * default filter. Pages without a template, or with "cms-page", keep the default filters.
 */
export default function applyTemplateFilters() {
  const filters = TEMPLATE_FILTERS[toClassName(getMetadata('template'))];
  if (!filters) return;
  document.querySelectorAll('main [data-aue-filter], main[data-aue-filter]').forEach((element) => {
    const filter = filters[element.dataset.aueFilter];
    if (filter) element.dataset.aueFilter = filter;
  });
}
