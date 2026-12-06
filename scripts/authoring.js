/*
 * Required-field check for the Universal Editor. Editor only: scripts/editor-support.js runs
 * it, and the author instance loads that file only into the editor canvas, never into
 * aem.page / aem.live.
 *
 * For every component on the page (page, sections, blocks, block items, default content),
 * it compares the model's required fields ("required": true in the _*.json models) with
 * what is stored for that component, and lists the empty ones in a box at the top of the
 * block, section or page they belong to. Blocks need no code for it.
 *
 * Why stored values and not the markup: the stored properties carry the model's field
 * names exactly (no positions, no class-name conversion, grouped and suffixed fields kept
 * apart), and a field that was never filled is simply absent. The editor's "required" is
 * only a hint: images, multiselects and multi-fields can be emptied, a refused empty value
 * is saved along with the next edit to the same component, edits on the canvas skip the
 * check, and fields stay empty when they were added to a model after components existed,
 * when a template has no default for them, or when content was written by imports or APIs.
 * The editor lists none of it; this does.
 * See docs/universal-editor-reference.md, sections 5 and 7.
 *
 * Sources, both read the way the editor itself reads them:
 * - models: the <script type="application/vnd.adobe.aue.model+json"> in the page head;
 * - content: <page>/jcr:content.infinity.json, the whole page in one request (Sling's
 *   default JSON output on the author, with the author's session). Each instrumented
 *   element names its node in data-aue-resource ("urn:aemconnection:<path>").
 */

import { loadCSS } from './aem.js';

const BOX_CLASS = 'authoring-warning';
const RESOURCE_PREFIX = 'urn:aemconnection:';
const CONTENT_NODE = '/jcr:content';
const SETTLE_POLL_MS = 250;
const SETTLE_TIMEOUT_MS = 15000;

let modelsRequest;
let runCount = 0;

/** The component models, from the model script in the head, else from the code base. */
function fetchModels() {
  const script = document.querySelector('script[type="application/vnd.adobe.aue.model+json"][src]');
  const src = script?.src || `${window.hlx.codeBasePath}/component-models.json`;
  modelsRequest ||= fetch(src)
    .then((response) => (response.ok ? response.json() : []))
    .then((models) => (Array.isArray(models) ? models : []))
    .then((models) => new Map(models.map((model) => [model.id, model])))
    .catch(() => new Map());
  return modelsRequest;
}

/** The JCR path an element is instrumented with, or null. */
function pathOf(element) {
  const resource = element.dataset.aueResource || '';
  return resource.startsWith(RESOURCE_PREFIX) ? resource.slice(RESOURCE_PREFIX.length) : null;
}

/** The page's jcr:content path, taken from the first instrumented element that has one. */
function contentPathOf(elements) {
  const path = elements.map(pathOf).find((value) => value?.includes(CONTENT_NODE));
  return path ? path.slice(0, path.indexOf(CONTENT_NODE) + CONTENT_NODE.length) : null;
}

/**
 * Everything stored for the page, in one request. Fresh every time (an edit just changed
 * it). Throws if the answer isn't JSON, e.g. a login page or a "too large" answer.
 */
async function fetchContent(contentPath) {
  const response = await fetch(`${contentPath}.infinity.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${response.status} for ${contentPath}.infinity.json`);
  return response.json();
}

/** The stored node for a JCR path, inside the page's content. */
function nodeAt(content, contentPath, path) {
  if (path === contentPath) return content;
  if (!path?.startsWith(`${contentPath}/`)) return null;
  return path.slice(contentPath.length + 1).split('/')
    .reduce((node, name) => (node && typeof node === 'object' ? node[name] : undefined), content);
}

/** A model's required fields, each with the label of the tab it sits on. */
function requiredFields(model) {
  let tab = '';
  return (model?.fields || []).flatMap((field) => {
    if (field.component === 'tab') {
      tab = field.label || '';
      return [];
    }
    if (!field.required || !field.name) return [];
    return [{
      name: field.name,
      label: field.label || field.name,
      tab,
      condition: field.condition,
      component: field.component,
    }];
  });
}

/**
 * Evaluates a field's condition, a JSON Logic rule over the component's values
 * (https://jsonlogic.com). Covers the common operators; an unknown one throws, and the
 * caller then treats the field as shown.
 */
function evaluate(rule, values) {
  if (Array.isArray(rule)) return rule.map((item) => evaluate(item, values));
  if (!rule || typeof rule !== 'object') return rule;
  const [operator] = Object.keys(rule);
  const args = [].concat(rule[operator]);
  if (operator === 'var') {
    const [name, fallback = null] = args;
    return values[evaluate(name, values)] ?? fallback;
  }
  if (operator === 'and') return args.every((arg) => evaluate(arg, values));
  if (operator === 'or') return args.some((arg) => evaluate(arg, values));
  const [a, b] = args.map((arg) => evaluate(arg, values));
  switch (operator) {
    // eslint-disable-next-line eqeqeq -- JSON Logic's == is loose equality
    case '==': return a == b;
    case '===': return a === b;
    // eslint-disable-next-line eqeqeq -- JSON Logic's != is loose inequality
    case '!=': return a != b;
    case '!==': return a !== b;
    case '!': return !a;
    case '!!': return !!a;
    case '<': return a < b;
    case '<=': return a <= b;
    case '>': return a > b;
    case '>=': return a >= b;
    case 'in': return (Array.isArray(b) || typeof b === 'string') && b.includes(a);
    default: throw new Error(`Unsupported condition operator "${operator}"`);
  }
}

/** Whether the properties panel shows a field: no condition, or its condition holds. */
function isShown(field, values) {
  if (!field.condition) return true;
  try {
    return !!evaluate(field.condition, values);
  } catch {
    return true; // can't tell: check the field rather than miss it
  }
}

/**
 * Whether a stored value counts as empty: absent, blank text, rich text without text (e.g.
 * "<p></p>"), a list of empty values, or a node whose own values are all empty. A
 * multi-field container is stored as child nodes (entries/item0, item1, …), so an entry
 * added but never filled is a node holding only jcr:primaryType: namespaced properties
 * (jcr:, sling:, cq:) don't count. 0 and false are values.
 */
function isEmpty(value) {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.every(isEmpty);
  if (typeof value === 'object') {
    return Object.entries(value).every(([key, item]) => key.includes(':') || isEmpty(item));
  }
  if (typeof value !== 'string') return false;
  if (/<(img|picture|video|iframe)\b/i.test(value)) return false;
  return !value.replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, ' ').trim();
}

/**
 * Whether a required field is missing, as the editor sees it: a required boolean must be on
 * (the panel says "This is a mandatory switch"), so false is missing too.
 */
function isMissing(field, value) {
  if (field.component === 'boolean') return value !== true && value !== 'true';
  return isEmpty(value);
}

/** Where a component's warnings go: blocks and sections get their own box, the page goes
 * to <main>, anything else (items, default content) to its block or section. */
function hostOf(element, main) {
  if (element === document.body || element === main) return main;
  if (element.matches('.block, .section')) return element;
  return element.parentElement.closest('.block') || element.closest('.section') || main;
}

/** How to name a component inside its host's box: its label, numbered among its kind. */
function nameIn(element, host) {
  if (element === document.body) return 'Page';
  const { aueModel: model, aueLabel: label } = element.dataset;
  const same = [...host.querySelectorAll('[data-aue-model]')]
    .filter((other) => other.dataset.aueModel === model);
  const name = label || model;
  return same.length > 1 ? `${name} ${same.indexOf(element) + 1}` : name;
}

/** Waits until every section and block is decorated, so a box never becomes a block row. */
async function settled() {
  const pending = '.section:not([data-section-status="loaded"]), .block:not([data-block-status="loaded"])';
  const start = Date.now();
  while (document.querySelector(pending) && Date.now() - start < SETTLE_TIMEOUT_MS) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => { setTimeout(resolve, SETTLE_POLL_MS); });
  }
}

function renderBox(host, entries) {
  const box = document.createElement('div');
  box.className = BOX_CLASS;
  const title = document.createElement('strong');
  title.textContent = entries.length === 1
    ? '1 required field is empty'
    : `${entries.length} required fields are empty`;
  const hint = document.createElement('p');
  hint.textContent = entries.length === 1
    ? 'Fill it in the properties panel. Until then, it is missing from the published page:'
    : 'Fill them in the properties panel. Until then, these are missing from the published page:';
  const list = document.createElement('ul');
  list.append(...entries.map((entry) => {
    const item = document.createElement('li');
    item.textContent = entry;
    return item;
  }));
  box.append(title, hint, list);
  host.prepend(box);
}

/**
 * Checks every instrumented component on the page and shows the empty required fields.
 * Call it once the page is loaded and again after each change the editor applies; a newer
 * call supersedes a running one.
 */
export default async function checkRequiredFields() {
  runCount += 1;
  const run = runCount;
  const main = document.querySelector('main');
  if (!main || !document.querySelector('[data-aue-resource]')) return;

  try {
    await settled();
    const elements = [...document.querySelectorAll('[data-aue-model][data-aue-resource]')];
    const contentPath = contentPathOf(elements);
    if (!contentPath) return;
    const [models, content] = await Promise.all([fetchModels(), fetchContent(contentPath)]);
    if (run !== runCount) return; // a newer check started meanwhile

    const boxes = new Map(); // host element → entries
    elements.forEach((element) => {
      const required = requiredFields(models.get(element.dataset.aueModel));
      if (!required.length) return;
      const values = nodeAt(content, contentPath, pathOf(element));
      if (!values) return; // not stored (yet): nothing reliable to compare
      const missing = required
        .filter((field) => isShown(field, values) && isMissing(field, values[field.name]));
      if (!missing.length) return;
      const host = hostOf(element, main);
      const prefix = host === element ? '' : nameIn(element, host);
      const entries = boxes.get(host) || [];
      missing.forEach(({ label, tab }) => entries.push([prefix, tab, label].filter(Boolean).join(' › ')));
      boxes.set(host, entries);
    });

    if (boxes.size) await loadCSS(`${window.hlx.codeBasePath}/styles/authoring.css`);
    if (run !== runCount) return;
    document.querySelectorAll(`.${BOX_CLASS}`).forEach((box) => box.remove());
    boxes.forEach((entries, host) => { if (host.isConnected) renderBox(host, entries); });
  } catch (error) {
    // an authoring aid: never break the editor over it
    // eslint-disable-next-line no-console
    console.warn('Required-field check skipped:', error.message);
  }
}
