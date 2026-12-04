/*
 * Callout Block
 * A highlighted note (info, success, warning, error) with an optional title, text and link.
 *
 * Authored structure (see _callout.json):
 *   - "classes" (Tone) is a block option, so it arrives as a class on the block, not as a row.
 *   - All "content_*" fields are element-grouped into ONE row with ONE cell, already semantic:
 *     <div class="callout warning">
 *       <div><div>
 *         <h3>Title</h3><p>Text…</p><p><strong><a href="…">Link</a></strong></p>
 *       </div></div>
 *     </div>
 */

const TONES = {
  info: 'Information',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  // tone comes from the block option; fall back to info if the author picked none
  let tone = Object.keys(TONES).find((name) => block.classList.contains(name));
  if (!tone) {
    tone = 'info';
    block.classList.add(tone);
  }

  // decorate in place instead of rebuilding: the authored elements (and their data-aue-*
  // instrumentation for the Universal Editor) stay where they are, so no moveInstrumentation()
  // is needed. Every cell is marked, so extra rows (e.g. from older content) still render.
  const cells = [...block.querySelectorAll(':scope > div > div')];
  cells.forEach((cell) => cell.classList.add('callout-content'));

  // colour and icon alone don't convey meaning to everyone (WCAG 1.4.1):
  // expose the block as a note and announce its tone before the content
  block.setAttribute('role', 'note');
  const label = document.createElement('span');
  label.className = 'callout-tone';
  label.textContent = `${TONES[tone]}: `;
  (cells[0] || block).prepend(label);
}
