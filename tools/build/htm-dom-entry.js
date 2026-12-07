/*
 * Entry point for the vendored htm bundle: scripts/vendor/htm-dom.min.js.
 * Rebuild with `npm run build:vendor:htm` after changing this file or the pinned htm version.
 *
 * htm (the 0.5 KB "mini" build) bound to h() below, which builds real DOM elements: the JSX-like
 * templates of the Preact blocks, without Preact, a virtual DOM or re-rendering. For blocks that
 * render once and then change a few properties by hand (Product Detail). Blocks with state that
 * re-renders many parts of the UI use scripts/vendor/preact.min.js instead.
 *
 *   html`<p class="price">${text}</p>`        → an HTMLParagraphElement
 *   html`<li>a</li><li>b</li>`                → an array of elements (several roots)
 *   html`<${Gallery} images=${images} />`     → Gallery({ images, children: [] })
 *
 * - Interpolated values are text nodes or attribute values, never parsed as HTML.
 *   Attribute values are not checked, though: a URL from data still needs checking
 *   (javascript: links), as in JSX.
 * - on<Event> props with a function become listeners: onClick → addEventListener('click').
 * - null, undefined and false leave an attribute or child out; true sets an empty attribute.
 * - htm/mini, not htm: the full build caches templates without interpolations and returns
 *   the same element each time, so two skeleton rows would be one node moved around.
 */
/* eslint-disable import/no-extraneous-dependencies */
import htm from 'htm/mini';

export function h(type, props, ...children) {
  if (typeof type === 'function') return type({ ...props, children });

  const element = document.createElement(type);
  Object.entries(props ?? {}).forEach(([name, value]) => {
    if (value == null || value === false) return;
    if (name.startsWith('on') && typeof value === 'function') {
      element.addEventListener(name.slice(2).toLowerCase(), value);
    } else {
      element.setAttribute(name, value === true ? '' : value);
    }
  });
  element.append(...children.flat(Infinity)
    .filter((child) => child != null && typeof child !== 'boolean'));
  return element;
}

export const html = htm.bind(h);
