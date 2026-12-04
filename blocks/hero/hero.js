/*
 * Hero Block
 * Full-width image behind the text. The authored picture is replaced by one with
 * breakpoints that fit how the image is actually drawn.
 *
 * Why not the default picture: the image fills the block with object-fit: cover. On narrow
 * screens the block is taller than the image's aspect ratio, so the image is scaled up and
 * cropped at the sides: a 412 x 413 hero draws a 1.8:1 image about 745 CSS px wide, which
 * is ~1490 device pixels on a 2x phone (~1300 at 1.75x). The 750 px rendition is upscaled.
 */

import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

// first match wins: <source media> is evaluated top to bottom
const BREAKPOINTS = [
  { media: '(min-width: 600px)', width: '2000' },
  { media: '(min-resolution: 1.5dppx)', width: '1500' },
  { width: '750' },
];

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const img = block.querySelector('picture > img');
  if (!img) return;

  // only a hero in the first section is the LCP candidate: load it eagerly, at high priority.
  // Anywhere else it stays lazy, like any below-the-fold image.
  const main = block.closest('main');
  const isLcpCandidate = !!main && block.closest('.section') === main.querySelector('.section');

  // created lazy on purpose: createOptimizedPicture sets src right away, and an eager <img>
  // starts downloading even before it is in the document, so the priority set afterwards
  // would come too late. A detached lazy <img> waits; switch it once the priority is set.
  const picture = createOptimizedPicture(img.src, img.alt, false, BREAKPOINTS);
  const optimized = picture.querySelector('img');
  if (isLcpCandidate) {
    optimized.fetchPriority = 'high';
    optimized.loading = 'eager';
  }

  // keep the intrinsic size (aspect ratio) and the Universal Editor instrumentation
  ['width', 'height'].forEach((attr) => {
    if (img.hasAttribute(attr)) optimized.setAttribute(attr, img.getAttribute(attr));
  });
  moveInstrumentation(img, optimized);
  img.closest('picture').replaceWith(picture);
}
