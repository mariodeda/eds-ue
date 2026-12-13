import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import { toPublicPath } from '../../scripts/query-index.js';
import { getSession, verifySession, SESSION_EVENT } from '../../scripts/auth.js';

// media query match that indicates mobile/tablet width
const isDesktop = window.matchMedia('(min-width: 900px)');

function closeOnEscape(e) {
  if (e.code === 'Escape') {
    const nav = document.getElementById('nav');
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections);
      navSectionExpanded.focus();
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections);
      nav.querySelector('button').focus();
    }
  }
}

function closeOnFocusLost(e) {
  const nav = e.currentTarget;
  if (!nav.contains(e.relatedTarget)) {
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections, false);
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections, false);
    }
  }
}

function openOnKeydown(e) {
  const focused = document.activeElement;
  const isNavDrop = focused.className === 'nav-drop';
  if (isNavDrop && (e.code === 'Enter' || e.code === 'Space')) {
    const dropExpanded = focused.getAttribute('aria-expanded') === 'true';
    // eslint-disable-next-line no-use-before-define
    toggleAllNavSections(focused.closest('.nav-sections'));
    focused.setAttribute('aria-expanded', dropExpanded ? 'false' : 'true');
  }
}

function focusNavSection() {
  document.activeElement.addEventListener('keydown', openOnKeydown);
}

/**
 * Toggles all nav sections
 * @param {Element} sections The container element
 * @param {Boolean} expanded Whether the element should be expanded or collapsed
 */
function toggleAllNavSections(sections, expanded = false) {
  if (!sections) return;
  sections.querySelectorAll('.nav-sections .default-content-wrapper > ul > li').forEach((section) => {
    section.setAttribute('aria-expanded', expanded);
  });
}

/**
 * Toggles the entire nav
 * @param {Element} nav The container element
 * @param {Element} navSections The nav sections within the container element
 * @param {*} forceExpanded Optional param to force nav expand behavior when not null
 */
function toggleMenu(nav, navSections, forceExpanded = null) {
  const expanded = forceExpanded !== null ? !forceExpanded : nav.getAttribute('aria-expanded') === 'true';
  const button = nav.querySelector('.nav-hamburger button');
  document.body.style.overflowY = (expanded || isDesktop.matches) ? '' : 'hidden';
  nav.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  toggleAllNavSections(navSections, expanded || isDesktop.matches ? 'false' : 'true');
  button.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
  // enable nav dropdown keyboard accessibility
  if (navSections) {
    const navDrops = navSections.querySelectorAll('.nav-drop');
    if (isDesktop.matches) {
      navDrops.forEach((drop) => {
        if (!drop.hasAttribute('tabindex')) {
          drop.setAttribute('tabindex', 0);
          drop.addEventListener('focus', focusNavSection);
        }
      });
    } else {
      navDrops.forEach((drop) => {
        drop.removeAttribute('tabindex');
        drop.removeEventListener('focus', focusNavSection);
      });
    }
  }

  // enable menu collapse on escape keypress
  if (!expanded || isDesktop.matches) {
    // collapse menu on escape press
    window.addEventListener('keydown', closeOnEscape);
    // collapse menu on focus lost
    nav.addEventListener('focusout', closeOnFocusLost);
  } else {
    window.removeEventListener('keydown', closeOnEscape);
    nav.removeEventListener('focusout', closeOnFocusLost);
  }
}

/**
 * The account link (learning plan, module 8): the nav link to the sign-in page, which is set
 * site-wide in the Metadata sheet (column "sign-in-page", e.g. /login), so authors write a
 * plain "Sign in" link in the nav. Signed in, the link shows the user's first name and still
 * opens the sign-in page, which offers Sign out. Drawn from the stored session (no network,
 * no layout shift), then confirmed with /auth/me once the page is idle.
 * In the Universal Editor the Metadata sheet isn't applied, so the link stays as authored.
 * @param {Element} nav The nav element
 */
function decorateAccount(nav) {
  const signInPage = toPublicPath(getMetadata('sign-in-page'));
  if (!signInPage) return;
  // an in-page link (#…) resolves to the current page, which may be the sign-in page itself
  const link = [...nav.querySelectorAll('a[href]:not([href^="#"])')]
    .find((a) => toPublicPath(a.getAttribute('href')) === signInPage);
  if (!link) return;
  // a link alone in a paragraph is decorated as a button; here it's a plain nav link
  link.classList.remove('button', 'primary', 'secondary');
  link.closest('.button-container')?.classList.remove('button-container');
  link.classList.add('nav-account');
  const label = link.textContent;

  const update = (session) => {
    if (session) {
      const name = session.user.firstName || session.user.username;
      link.textContent = name;
      link.setAttribute('aria-label', `Signed in as ${name}: account`);
    } else {
      link.textContent = label;
      link.removeAttribute('aria-label');
    }
    link.classList.toggle('nav-account-signed-in', Boolean(session));
  };
  update(getSession());
  window.addEventListener(SESSION_EVENT, (event) => update(event.detail));
  if (getSession()) {
    const check = () => verifySession();
    if (window.requestIdleCallback) window.requestIdleCallback(check);
    else setTimeout(check, 1000);
  }
}

const SEARCH_LABELS = {
  open: 'Search',
  close: 'Close search',
  field: 'Search products',
  submit: 'Search',
};

/**
 * Site search: the authored search icon opens a search box that sends the visitor to the
 * search page with ?q=. The search page is set site-wide in the Metadata sheet (column
 * "search-page", e.g. /products); any page whose block reads ?q= can be it (Product Browser,
 * Index List with a search box). Without that metadata (in the Universal Editor, for one),
 * the icon stays as authored.
 * @param {Element} nav The nav element
 * @param {Function} closeMenu Closes the mobile menu
 */
function decorateSearch(nav, closeMenu) {
  const searchPage = toPublicPath(getMetadata('search-page'));
  const icon = nav.querySelector('.nav-tools .icon-search');
  if (!searchPage || !icon) return;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'nav-search-toggle';
  toggle.setAttribute('aria-controls', 'nav-search');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', SEARCH_LABELS.open);
  icon.replaceWith(toggle);
  toggle.append(icon);

  const form = document.createElement('form');
  form.id = 'nav-search';
  form.className = 'nav-search';
  form.setAttribute('role', 'search');
  form.action = searchPage;
  form.method = 'get';
  form.hidden = true;
  form.innerHTML = `<label for="nav-search-field">${SEARCH_LABELS.field}</label>
    <input id="nav-search-field" type="search" name="q" maxlength="100" autocomplete="off"
      enterkeyhint="search" placeholder="${SEARCH_LABELS.field}">
    <button type="submit">${SEARCH_LABELS.submit}</button>`;
  const field = form.querySelector('input');
  // on the search page itself, show what is being searched for
  if (toPublicPath(window.location.pathname) === searchPage) {
    field.value = new URLSearchParams(window.location.search).get('q') || '';
  }
  // right after the icon, so the tab order is icon → field → button; laid out against the nav
  (toggle.closest('p') || toggle).after(form);

  const setOpen = (open, { returnFocus = false } = {}) => {
    form.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? SEARCH_LABELS.close : SEARCH_LABELS.open);
    if (open) {
      field.focus();
      field.select();
    } else if (returnFocus) {
      toggle.focus();
    }
  };

  toggle.addEventListener('click', () => {
    const open = form.hidden;
    if (open) closeMenu();
    setOpen(open);
  });
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // only the search box closes, not the menu behind it
    event.stopPropagation();
    setOpen(false, { returnFocus: true });
  });
  form.addEventListener('focusout', (event) => {
    if (!form.contains(event.relatedTarget) && event.relatedTarget !== toggle) setOpen(false);
  });
  form.addEventListener('submit', (event) => {
    field.value = field.value.trim();
    if (!field.value) {
      event.preventDefault();
      field.focus();
    }
  });
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : '/nav';
  const fragment = await loadFragment(navPath);

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  const classes = ['brand', 'sections', 'tools'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section) section.classList.add(`nav-${c}`);
  });

  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    brandLink.closest('.button-container').className = '';
  }

  const navSections = nav.querySelector('.nav-sections');
  if (navSections) {
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li').forEach((navSection) => {
      if (navSection.querySelector('ul')) navSection.classList.add('nav-drop');
      navSection.addEventListener('click', () => {
        if (isDesktop.matches) {
          const expanded = navSection.getAttribute('aria-expanded') === 'true';
          toggleAllNavSections(navSections);
          navSection.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        }
      });
    });
    // the link to the page being viewed: announced as the current page and styled. Compared as
    // public paths, so it also matches in the editor (/content/<site>/products.html → /products)
    const here = toPublicPath(window.location.pathname);
    navSections.querySelectorAll('a[href]:not([href^="#"])').forEach((link) => {
      if (toPublicPath(link.getAttribute('href')) === here) link.setAttribute('aria-current', 'page');
    });
  }

  decorateAccount(nav);

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  hamburger.innerHTML = `<button type="button" aria-controls="nav" aria-label="Open navigation">
      <span class="nav-hamburger-icon"></span>
    </button>`;
  hamburger.addEventListener('click', () => toggleMenu(nav, navSections));
  nav.prepend(hamburger);
  nav.setAttribute('aria-expanded', 'false');
  // prevent mobile nav behavior on window resize
  toggleMenu(nav, navSections, isDesktop.matches);
  isDesktop.addEventListener('change', () => toggleMenu(nav, navSections, isDesktop.matches));

  decorateSearch(nav, () => {
    if (!isDesktop.matches && nav.getAttribute('aria-expanded') === 'true') {
      toggleMenu(nav, navSections, false);
    }
  });

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  navWrapper.append(nav);
  block.append(navWrapper);
}
