/*
 * Authoring aids, for the Universal Editor only. Nothing here runs on aem.page / aem.live.
 *
 * warnMissingFields(block, values): a warning box at the top of a block that lists its
 * required fields left empty. "Required" comes from the block's model
 * ("required": true in _<block>.json), so the model stays the only place that says which
 * fields matter, and the block code holds no fallback texts.
 */

import { loadCSS, toClassName } from './aem.js';
import { isInEditor } from './scripts.js';

const WARNING_CLASS = 'authoring-warning';

let modelsRequest;

/**
 * The component models, as the Universal Editor loads them: from the model script in the
 * page head (the author's copy of component-models.json), else from the code base
 * (local drafts). Fetched once per page.
 */
function fetchModels() {
  const script = document.querySelector('script[type="application/vnd.adobe.aue.model+json"][src]');
  const src = script?.src || `${window.hlx.codeBasePath}/component-models.json`;
  modelsRequest ||= fetch(src)
    .then((response) => (response.ok ? response.json() : []))
    .then((models) => (Array.isArray(models) ? models : []))
    .catch(() => []); // no models: no warning, the block itself still works
  return modelsRequest;
}

/** The required fields of a model, with the tab each one is on (fields follow their tab). */
function requiredFields(model) {
  let tab = '';
  return (model?.fields || []).flatMap((field) => {
    if (field.component === 'tab') {
      tab = field.label || '';
      return [];
    }
    if (!field.required || !field.name) return [];
    return [{ name: field.name, label: field.label || field.name, tab }];
  });
}

const isEmpty = (value) => (Array.isArray(value)
  ? !value.length
  : !String(value ?? '').trim());

/**
 * The value of a model field. readBlockConfig() runs each key through toClassName(), so a
 * field "imageAlt" arrives as "imagealt": look up the field's name both ways.
 */
const valueOf = (values, name) => values[name] ?? values[toClassName(name)];

/**
 * In the Universal Editor, shows which required fields of a block are empty, in a box at the
 * top of the block. Call it from decorate() with the values the block read (for a key-value
 * block, readBlockConfig(block)). The editor re-decorates the block after every change, so
 * the box updates, and disappears, as the author fills the fields in.
 * Doesn't block publishing: it is a visual cue.
 * @param {Element} block the decorated block
 * @param {Object<string, *>} values field name → authored value
 */
export default async function warnMissingFields(block, values) {
  if (!isInEditor(block)) return;
  const modelId = block.dataset.aueModel || block.dataset.blockName;
  const models = await fetchModels();
  const missing = requiredFields(models.find(({ id }) => id === modelId))
    .filter(({ name }) => isEmpty(valueOf(values, name)));

  block.querySelector(`:scope > .${WARNING_CLASS}`)?.remove();
  if (!missing.length || !block.isConnected) return;

  await loadCSS(`${window.hlx.codeBasePath}/styles/authoring.css`);

  // authoring UI, not page content: built from the model's field labels, as text
  const box = document.createElement('div');
  box.className = WARNING_CLASS;
  const title = document.createElement('strong');
  title.textContent = missing.length === 1
    ? '1 required field is empty'
    : `${missing.length} required fields are empty`;
  const hint = document.createElement('p');
  hint.textContent = 'Fill them in the properties panel. Until then, these texts are missing from the published page:';
  const list = document.createElement('ul');
  list.append(...missing.map(({ label, tab }) => {
    const item = document.createElement('li');
    item.textContent = tab ? `${tab} › ${label}` : label;
    return item;
  }));
  box.append(title, hint, list);
  block.prepend(box);
}
