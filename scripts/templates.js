/*
 * Page templates: what the "Page template" page property (the reserved `template` property,
 * models/_page.json) does for each value. One place for every template's settings:
 *
 * - layout:  an authored page whose content every page with this template shows, around the
 *            page's own content (scripts/template-layout.js). Authors edit it once, on that page.
 * - filters: editor only, which blocks authors can add (scripts/template-filters.js).
 *
 * "cms-page" (the default) and pages without a template have no entry: nothing changes for them.
 */

import { getMetadata, toClassName } from './aem.js';

const TEMPLATES = {
  'product-page': {
    layout: '/fragments/product-page',
    filters: {
      section: 'product-page-section',
    },
  },
};

/**
 * The settings of the current page's template.
 * @returns {{layout?: string, filters?: Object<string, string>}|undefined}
 */
export default function getTemplate() {
  return TEMPLATES[toClassName(getMetadata('template'))];
}
