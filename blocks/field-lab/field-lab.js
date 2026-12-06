/*
 * Field Lab: a learning block that shows the markup it receives.
 *
 * It answers "what does field type X render?" on the real pipeline (editor canvas,
 * aem.page, aem.live): the authored rows and cells stay as they are (so the editor can
 * still select and edit them), and under each row the block prints the HTML of every cell,
 * without the editor's data-aue-* / data-richtext-* attributes, plus the field names those
 * attributes carried. A caption shows the block's classes.
 *
 * Model (_field-lab.json), a container block:
 *   - block: classes (Mode: "" or "advanced"), title (text, required),
 *     note (text, required, only shown when Mode is Advanced: a JSON Logic condition),
 *     tags (multiselect, option labels differ from values)
 *   - item (Field Lab Item): flavor (select), enabled (boolean, no default),
 *     date (date-time), count (number)
 *   - two more item types test "required" per field type: Required Types A (number,
 *     select, multiselect, boolean) and Required Types B (image, link, a multi-field);
 *   - three more cover the rest: Field Types C (date-time with a time, textarea,
 *     checkbox-group, radio-group), Field Types D (validation rules and readOnly) and
 *     Field Types E (aem-tag, a non-image reference, required rich text, a time);
 *   - a second definition, field-lab-alias, has the same template name ("Field Lab"): its
 *     class shows whether the block class comes from the definition id or the template name.
 *
 * What gets printed is the markup after aem.js decorateBlock(), which already wrapped bare
 * text cells in <p> (wrapTextNodes). For the markup as delivered, compare with the page's
 * .plain.html.
 */

const INSTRUMENTATION = /^data-(aue|richtext)-/;
const PROP_ATTRIBUTES = ['data-aue-prop', 'data-richtext-prop'];

/**
 * A cell's HTML without the editor's attributes, and the field names they named.
 * @param {Element} cell
 * @returns {{ html: string, props: string[] }}
 */
function inspect(cell) {
  const props = new Set();
  const copy = cell.cloneNode(true);
  [copy, ...copy.querySelectorAll('*')].forEach((element) => {
    [...element.attributes].forEach(({ name, value }) => {
      if (PROP_ATTRIBUTES.includes(name)) props.add(value);
      if (INSTRUMENTATION.test(name)) element.removeAttribute(name);
    });
  });
  return { html: copy.innerHTML.replace(/\s+/g, ' ').trim(), props: [...props] };
}

function describeRow(row, index) {
  const cells = [...row.children];
  const lines = cells.map((cell, position) => {
    const { html, props } = inspect(cell);
    const fields = props.length ? `  ← ${props.join(', ')}` : '';
    return `cell ${position + 1}: ${html || '(empty)'}${fields}`;
  });
  const kind = row.dataset.aueModel ? ` (${row.dataset.aueLabel || row.dataset.aueModel})` : '';
  return `row ${index + 1}${kind}, ${cells.length} cell${cells.length === 1 ? '' : 's'}\n${lines.join('\n')}`;
}

export default function decorate(block) {
  const rows = [...block.children];

  const caption = document.createElement('p');
  caption.className = 'field-lab-caption';
  caption.textContent = `class="${block.className}" · ${rows.length} row${rows.length === 1 ? '' : 's'}`;

  rows.forEach((row, index) => {
    row.classList.add('field-lab-row');
    const output = document.createElement('pre');
    output.className = 'field-lab-markup';
    output.textContent = describeRow(row, index);
    row.append(output);
  });

  block.prepend(caption);
}
