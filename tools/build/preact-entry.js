/*
 * Entry point for the vendored Preact bundle: scripts/vendor/preact.min.js.
 * Rebuild with `npm run build:vendor` after changing the pinned versions in package.json.
 *
 * Preact, its hooks, Signals and htm are bundled into one same-origin ES module, so a block
 * that uses them makes one request (no CDN, no import map, no chain of imports). htm gives a
 * JSX-like syntax in plain JavaScript, so the project code itself still has no build step.
 */
/* eslint-disable import/no-extraneous-dependencies */
import { h } from 'preact';
import htm from 'htm';

export { h, render, Fragment } from 'preact';
export {
  useEffect, useLayoutEffect, useMemo, useRef,
} from 'preact/hooks';
export {
  signal, computed, effect, batch, useSignal, useComputed, useSignalEffect,
} from '@preact/signals';

export const html = htm.bind(h);
