/*
 * Accordion Block
 * A list of question/answer items built on native <details>/<summary>.
 *
 * Authored structure (see _accordion.json):
 *   - Block options come from the block model and arrive as classes on the block:
 *     "classes" (Style: "" or "boxed") and the "classes_single" toggle ("single" when on).
 *     The block model has no other fields, so the block has no rows of its own:
 *     every row is an item.
 *   - Each item is one row, each item field one cell, in model order:
 *     <div class="accordion boxed single">
 *       <div>                                 ← item (Accordion Item)
 *         <div><p>Question</p></div>          ← title (text)
 *         <div><p>Answer…</p></div>           ← text (richtext)
 *         <div><p>open</p></div>              ← classes_open, expected as a value list cell
 *       </div>
 *     </div>
 *   - The item option cell is located defensively (see itemCells) until its exact markup
 *     is verified on a previewed page.
 */

import { isInEditor, moveInstrumentation } from '../../scripts/scripts.js';

const ITEM_OPTIONS = ['open'];

let accordionCount = 0;

const isEmpty = (cell) => !cell.textContent.trim() && !cell.querySelector('img');

/**
 * True if the cell only holds item option names, e.g. "open".
 * @param {Element} cell
 */
function isOptionCell(cell) {
  if (cell.querySelector('a, img')) return false;
  const tokens = cell.textContent.trim().split(/[\s,]+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => ITEM_OPTIONS.includes(token));
}

/**
 * Splits an item row into its question cell, answer cell and options.
 * Question and answer are required in the model, so they are the first two non-empty
 * cells once the option cell (if any) is taken out, whatever position it renders at.
 * @param {Element} row
 */
function itemCells(row) {
  const cells = [...row.children];
  const optionCell = cells.length > 2 ? cells.find(isOptionCell) : undefined;
  const [titleCell, textCell] = cells.filter((cell) => cell !== optionCell && !isEmpty(cell));
  const options = optionCell ? optionCell.textContent.trim().split(/[\s,]+/) : [];
  return { titleCell, textCell, options };
}

/**
 * Builds the <summary> from the question cell. <summary> only allows phrasing content,
 * so a single wrapping <p> is unwrapped (its instrumentation moves to the label).
 * @param {Element} cell
 */
function buildSummary(cell) {
  const summary = document.createElement('summary');
  summary.className = 'accordion-item-label';
  if (!cell) return summary;
  moveInstrumentation(cell, summary);
  const label = document.createElement('span');
  const only = cell.children.length === 1 ? cell.firstElementChild : null;
  if (only?.matches('p')) {
    moveInstrumentation(only, label);
    label.append(...only.childNodes);
  } else {
    label.append(...cell.childNodes);
  }
  summary.append(label);
  return summary;
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  accordionCount += 1;
  // native exclusive accordion: <details> sharing a name close each other, no JS needed
  const group = block.classList.contains('single') ? `accordion-${accordionCount}` : '';

  [...block.children].forEach((row) => {
    const { titleCell, textCell, options } = itemCells(row);

    // the row is replaced by <details>, so its instrumentation (the item resource) moves
    // with it, otherwise the Universal Editor can no longer select or reorder the item
    const details = document.createElement('details');
    details.className = 'accordion-item';
    moveInstrumentation(row, details);
    if (group) details.name = group;
    if (options.includes('open')) details.open = true;

    details.append(buildSummary(titleCell));
    if (textCell) {
      // decorate the answer cell in place: it keeps its own instrumentation
      textCell.className = 'accordion-item-body';
      details.append(textCell);
    }

    // cells not rendered (the option cell, empty cells) go away with the row
    row.replaceWith(details);
  });

  if (block.children.length) return;

  // no items: show authors a hint in the editor, render nothing for visitors
  if (isInEditor(block)) {
    const placeholder = document.createElement('p');
    placeholder.className = 'accordion-placeholder';
    placeholder.textContent = 'Accordion: add items to make it visible';
    block.append(placeholder);
  } else {
    block.classList.add('accordion-empty');
  }
}
