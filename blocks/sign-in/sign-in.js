/*
 * Sign In Block (learning plan, module 8; design in docs/authentication.md)
 * A sign-in form against DummyJSON, or, when the visitor is signed in, who they are and a
 * Sign out button. The session itself is scripts/auth.js; this block is only its UI.
 *
 * Authored structure (see _sign-in.json): a key-value block, every row optional.
 *   <div class="sign-in">
 *     <div><div>redirect</div><div><a href="/profile">/profile</a></div></div>
 *     <div><div>username-label</div><div>Username</div></div>
 *     …one row per label in LABELS
 *   </div>
 * After signing in the visitor goes to ?next= (a path on this site only, never another
 * origin), else to the Redirect page, else stays here and sees the signed-in view.
 * In the Universal Editor there is no redirect: the signed-in view shows instead.
 */

import { readBlockConfig } from '../../scripts/aem.js';
import { isInEditor } from '../../scripts/scripts.js';
import { toPublicPath } from '../../scripts/query-index.js';
import {
  AuthError, getSession, signIn, signOut, SESSION_EVENT,
} from '../../scripts/auth.js';

// every label can be authored; these are the defaults
const LABELS = {
  'username-label': 'Username',
  'password-label': 'Password',
  'submit-label': 'Sign in',
  'busy-label': 'Signing in…',
  'invalid-message': 'The username or password is incorrect.',
  'error-message': 'Signing in failed. Check your connection and try again.',
  'signed-in-message': 'You are signed in as {name}.',
  'sign-out-label': 'Sign out',
};

let instances = 0;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function createElement(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

/**
 * A path on this site, or '' for anything else (another origin, javascript:, a protocol-
 * relative //host): ?next= comes from the address bar, so it must not send visitors away.
 */
export function safeLocalPath(value) {
  if (!value) return '';
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return '';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '';
  }
}

/** Where to go after signing in: ?next=, else the Redirect page, else nowhere (''). */
function redirectTarget(config) {
  const here = window.location.pathname;
  const next = safeLocalPath(new URLSearchParams(window.location.search).get('next'));
  if (next && new URL(next, window.location.origin).pathname !== here) return next;
  const { redirect } = config;
  const authored = toPublicPath(Array.isArray(redirect) ? redirect[0] : redirect);
  return authored && authored !== toPublicPath(here) ? authored : '';
}

const fullName = (user) => [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username;

function renderField(id, label, attributes) {
  const field = createElement('div', 'sign-in-field');
  const labelElement = createElement('label', 'sign-in-label', label);
  labelElement.htmlFor = id;
  const input = createElement('input', 'sign-in-input');
  Object.assign(input, { id, required: true, ...attributes });
  field.append(labelElement, input);
  return { field, input };
}

function renderSignedIn(block, labels, session) {
  const greeting = labels['signed-in-message'].replace('{name}', fullName(session.user));
  const message = createElement('p', 'sign-in-message', greeting);
  message.tabIndex = -1;
  const button = createElement('button', 'button secondary sign-in-sign-out', labels['sign-out-label']);
  button.type = 'button';
  button.addEventListener('click', () => signOut());
  block.replaceChildren(message, button);
  return message;
}

function renderForm(block, labels, onSuccess) {
  instances += 1;
  const prefix = `sign-in-${instances}`;
  const form = createElement('form', 'sign-in-form');
  const username = renderField(`${prefix}-username`, labels['username-label'], {
    name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: false,
  });
  const password = renderField(`${prefix}-password`, labels['password-label'], {
    name: 'password', type: 'password', autocomplete: 'current-password',
  });
  // announced when its text is set; empty (and hidden) otherwise
  const error = createElement('p', 'sign-in-error');
  error.id = `${prefix}-error`;
  error.setAttribute('role', 'alert');
  error.hidden = true;
  const submit = createElement('button', 'button sign-in-submit', labels['submit-label']);
  submit.type = 'submit';
  form.append(username.field, password.field, error, submit);

  const showError = (message) => {
    error.textContent = message;
    error.hidden = false;
    [username.input, password.input].forEach((input) => {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    });
  };

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    // aria-disabled, not disabled: the button keeps focus while the request runs
    submit.setAttribute('aria-disabled', 'true');
    submit.textContent = labels['busy-label'];
    error.hidden = true;
    try {
      await signIn(username.input.value.trim(), password.input.value);
      onSuccess();
    } catch (failure) {
      const invalid = failure instanceof AuthError && failure.reason === 'invalid';
      showError(labels[invalid ? 'invalid-message' : 'error-message']);
      password.input.value = '';
      password.input.focus();
    } finally {
      busy = false;
      submit.removeAttribute('aria-disabled');
      submit.textContent = labels['submit-label'];
    }
  });

  block.replaceChildren(form);
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const config = readBlockConfig(block);
  const labels = Object.fromEntries(Object.entries(LABELS)
    .map(([key, value]) => [key, text(config[key]) || value]));
  const editing = isInEditor(block);

  const render = (focus) => {
    const session = getSession();
    if (session) {
      const message = renderSignedIn(block, labels, session);
      if (focus) message.focus();
    } else {
      renderForm(block, labels, () => {
        const target = editing ? '' : redirectTarget(config);
        if (target) window.location.assign(target);
        // without a target the session-changed event renders the signed-in view
      });
    }
  };

  render(false);
  // signed in or out here or in another tab: show the matching view
  window.addEventListener(SESSION_EVENT, () => {
    const focusInside = block.contains(document.activeElement);
    render(focusInside);
    if (focusInside && !getSession()) block.querySelector('input')?.focus();
  });
}
