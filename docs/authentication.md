# Authentication on Edge Delivery Services

How visitor sign-in works on an EDS site, what EDS rules out, and the design for modules 8
(sign-in with DummyJSON) and 9 (a gated `/profile`). Written 2026-12-10, before any code;
section 8 records what module 8 built and verified (2026-12-12).

Legend: ✅ checked on this site · 📄 from the documentation · 🧪 to verify in module 8 or 9.

## 1. The short version

- **Edge Delivery serves files, not sessions.** Every visitor gets the same cached HTML for a
  URL 📄. There is no server code on aem.live where a login could run, so nothing on the
  page can depend on who is asking before JavaScript runs.
- **So the session lives in the browser.** Our code signs in against an auth API (DummyJSON
  here), keeps the tokens, and redraws the header and gated blocks from them.
- **Private data only ever comes from the API**, which checks the token. A "gated" page only
  controls what visitors see; the API is what protects the data. Its HTML stays public.
- **Real access control** needs one of two things: a layer in front of aem.live (your own
  CDN with an edge worker, or a small API of your own), or aem.live site authentication,
  which protects the whole site, for intranets.

AEM analogy: there is no AEM publish dispatcher with a CUG (closed user group) and no
Sling authentication handler. Think of a static SPA host such as Netlify or S3 plus
CloudFront, with an auth API next to it.

## 2. Where things run

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser (all session logic)"]
    P["Page code<br/>public HTML, then decorate"] --> A["Auth module<br/>login, refresh, logout"]
    A --> S["Token storage<br/>tokens, user, expiry"]
    S --> U["Session-aware UI<br/>header, gated blocks"]
  end
  E["Edge Delivery (aem.live)<br/>same cached page for all"] -- "public GET" --> P
  A <-- "Bearer token" --> D["DummyJSON auth API<br/>/auth/login, /auth/me, /auth/refresh"]
  W["Own CDN edge worker<br/>(optional: gate at the edge)"] -.-> E
  X["aem.live site authentication<br/>(optional: whole site only)"] -.-> E
```

## 3. Constraints EDS imposes

| Constraint | Why | Consequence for us |
|---|---|---|
| Same HTML for everyone 📄 | Pages are cached at the CDN by URL; JSON2HTML and BYOM render at preview time, not per request ✅ (module 6) | Personal content is drawn in the browser after load; never in authored or generated HTML |
| No server code on aem.live 📄 | Only files, the configuration service and the admin API | No backend to keep a client secret or set an `HttpOnly` session cookie: tokens are readable by page JavaScript |
| Authored content is public ✅ | Every page also answers as `.plain.html` and `.md`, and published pages are in `query-index.json` and the sitemap (module 7) | Never author private content, not even on a "gated" page. Keep `/profile` out of the index and mark it `noindex` |
| Site authentication is all-or-nothing 📄 | `access.site` (or `.preview`, `.live`) in the site config: authentication only, no authorization, the whole site, no custom error page; browsers get in only through a Sidekick sign-in with an allowed email; the CDN must send a site token; with AEM authoring the token is also set in AEM's Edge Delivery Services configuration | An intranet tool, not customer login. It also stops PageSpeed checks on pull requests |
| Cookies from DummyJSON are third-party ✅📄 | DummyJSON returns tokens in the body and also sets them as cookies on `dummyjson.com`. From `*.aem.live` those are third-party cookies: Safari and Firefox block them by default, and Chrome users can | Don't rely on cookies: send the token from the response body in an `Authorization: Bearer` header |
| CORS ✅ | Checked 2026-12-10: a preflight from `https://main--eds-ue--mariodeda.aem.live` to `POST /auth/login` → 204, `access-control-allow-origin` echoes the origin, credentials allowed; `GET /auth/me` without a token → 401 "Access Token is required" | Direct `fetch` from the page works. The author host origin too ✅ (2026-12-12: preflight 204, origin echoed) |
| Performance first 📄 | LCP gates the score; the header loads in the lazy phase | Read the stored session synchronously (no network) for the first paint of the header; validate with `/auth/me` afterwards; reserve the account link's space so nothing shifts |
| Code is cached ✅ | Browsers keep code up to 2 hours after a push (module 6) | A fix to the auth code reaches visitors late; keep the session format versioned |
| Universal Editor ✅ | Pages render on the author host; authors aren't signed in to DummyJSON | Gated blocks show a placeholder in the editor instead of redirecting (`isInEditor()`) |
| Content Security Policy (module 10) | A strict `connect-src` would block the API | Allow `https://dummyjson.com` when CSP is added |

Testing note: DummyJSON's demo accounts are public, but Claude doesn't type passwords into
sign-in forms that send them to another host. The owner signs in during module 8 tests.

## 4. Where the tokens can live

| Option | Survives reload | Readable by page scripts (XSS) | Shared across tabs | Needs |
|---|---|---|---|---|
| Memory (a module variable) | No | Yes, while the page runs | No | Nothing; sign in on every load |
| `sessionStorage` | Yes, per tab | Yes | No | Nothing |
| `localStorage` | Yes | Yes | Yes (`storage` event) | Nothing |
| `HttpOnly` cookie set by your own layer | Yes | **No** | Yes | An edge worker or API on the site's own domain (BFF) |

Proposed for module 8 (to confirm): `localStorage` under one versioned key, holding the
access token, refresh token, expiry and the user's public fields. Short access tokens
(`expiresInMins`), one shared refresh at a time, and the `storage` event so a sign-out in
one tab signs out the others. Trade-off: an XSS bug could read the tokens. The defences are
`textContent` only for API data (as in every block so far) and, in module 10, a CSP.
Production would move the tokens into an `HttpOnly` cookie behind a backend-for-frontend.

## 5. Session lifecycle

```mermaid
sequenceDiagram
  participant UI as Header, login form
  participant Auth as Auth module
  participant API as DummyJSON
  Note over UI,API: Sign in
  UI->>Auth: username + password
  Auth->>API: POST /auth/login {username, password, expiresInMins}
  API-->>Auth: accessToken, refreshToken, user
  Auth-->>UI: store, emit "session changed"
  Note over UI,API: Every page load
  UI->>Auth: read session (sync, no network)
  Auth->>API: GET /auth/me (Authorization: Bearer)
  API-->>Auth: 200 user, or 401
  Note over UI,API: Access token expired
  Auth->>API: POST /auth/refresh {refreshToken, expiresInMins}
  API-->>Auth: new token pair
  Auth-->>UI: retry the request, or signed out if refresh fails
  Note over UI,API: Sign out
  UI->>Auth: sign out
  Auth-->>UI: clear storage, emit "session changed"
```

DummyJSON endpoints 📄 (https://dummyjson.com/docs/auth):

- `POST /auth/login`: `username`, `password`, optional `expiresInMins` (default 60). Returns
  the user (`id`, `username`, `email`, `firstName`, `lastName`, `image`…) plus `accessToken`
  and `refreshToken`. The tokens are also set as cookies.
- `GET /auth/me`: the current user, with `Authorization: Bearer <accessToken>` (or the
  cookie).
- `POST /auth/refresh`: optional `refreshToken` (else the cookie) and `expiresInMins`.
  Returns a new token pair.
- No logout endpoint: signing out is forgetting the tokens. They stay valid until they
  expire, another reason to keep them short.

## 6. A gated page (module 9)

```mermaid
flowchart TD
  V["Visitor opens /profile"] --> C["CDN returns public HTML<br/>(no private data in it)"]
  C -.-> PUB["Public anyway:<br/>.plain.html, .md, query index"]
  C --> B["Profile block decorates<br/>reads the session first"]
  B --> Q{"Session stored?"}
  Q -- No --> R["Redirect to sign in<br/>?next=/profile (same-origin paths only)"]
  Q -- Yes --> M["GET /auth/me<br/>Bearer token"]
  M -- 200 --> OK["Render profile<br/>data only in the DOM"]
  M -- 401 --> RF["Refresh, then retry<br/>or redirect to sign in"]
```

What "gated" can mean here:

- **Hide and redirect (client only):** what modules 8 and 9 build. Anyone can still fetch the
  page's HTML, so it must hold no secrets; the user's data comes from the API only after a
  valid token.
- **Gate at the edge:** your own CDN in front of aem.live runs a worker that checks a
  session cookie and returns a redirect or a 401 before the page is served. Adobe documents
  this pattern with Cloudflare Zero Trust (the worker verifies Cloudflare's JWT) 📄.
- **Whole-site gate:** aem.live site authentication, see section 3.

## 7. Production options compared

| | Client only (modules 8, 9) | Own edge or API as BFF | aem.live site authentication |
|---|---|---|---|
| Who it's for | Public sites with a customer account area | Public sites with protected areas | Intranets |
| Pages per user | Same HTML, data from the API | Same cached HTML, gated per path | Same HTML, whole site gated |
| Token storage | Browser storage | `HttpOnly` cookie | Sidekick sign-in or site token |
| Protects page HTML | No | Yes, per path | Yes, everything |
| Extra infrastructure | None | CDN worker or serverless API | None (config only) |

## 8. The module 8 build (2026-12-12)

What the design above turned into. Commit `bdf03eb`; content on aem.page, not Live.

### Files and content

| Piece | Where | What it does |
|---|---|---|
| Session store | `scripts/auth.js` | One `localStorage` key, `eds-ue.session.v1`: `{ user, accessToken, refreshToken, expiresAt }`, the user cut to id, username, first and last name, image (no email). `getSession()` (sync), `signIn()`, `signOut()`, `authFetch()`, `verifySession()`, a `session-changed` event on `window`, the `storage` event for other tabs |
| Sign In block | `blocks/sign-in/` | Key-value config block: optional `redirect` (aem-content) and 8 optional labels. Shows the form, or "You are signed in as {name}." and *Sign out* |
| Account link | `blocks/header/header.js` | The nav link to the sign-in page shows the first name when signed in |
| `/login` page | AEM author, `/content/aem-eds-test/login` | `Sign in` h1 (Title, h1) and the Sign In block, every field empty |
| Nav link | `/nav`, tools section | Button component: link `/content/aem-eds-test/login`, text "Sign in", no type. The rest of the nav got real page links on 2026-12-13 (learning plan, module 8) |
| Metadata sheet | `/metadata` | New columns `sign-in-page` and `robots`: row `/**` → `sign-in-page` `/login`; new row `/login` → `robots` `noindex` |

### Decisions

- **Tokens:** 30-minute access tokens (`expiresInMins: 30`), treated as expired 30 s early.
  Every request uses `credentials: 'omit'`, so DummyJSON's own cookies are never sent or
  stored; an 8 s timeout.
- **One refresh at a time:** expired or 401 → `POST /auth/refresh`, shared by every caller
  waiting on it, then one retry. A refresh rejected with 401 or 403 signs out; a network
  failure keeps the session (offline isn't signed out).
- **Errors the form tells apart:** wrong details (400/401 from `/login`) and everything else
  (network, timeout, 5xx). The password is cleared and focused after either.
- **Where the sign-in page is:** a site-wide fact, so it lives in the Metadata sheet
  (`sign-in-page`), like `product-folder`. The header finds the nav link whose path equals
  it; authors write a plain "Sign in" link. No per-page setting, no hard-coded `/login`.
- **Signed in, the link keeps its target.** It shows the first name (`aria-label`
  "Signed in as {name}: account") and still opens `/login`, where *Sign out* is. A menu
  can come with module 9's `/profile`.
- **Redirect after sign-in:** `?next=` first, the block's `redirect` second, otherwise stay
  and show the signed-in view. `?next=` is accepted only as a same-origin path (`/…`, not
  `//…`, `/\…`, a scheme or another host) and never the sign-in page itself, so it can't be
  turned into an open redirect or a loop.
- **In the editor:** the block renders the form but never redirects; the header link stays
  as authored because AEM renders the head and the Metadata sheet isn't applied there.

### Verified

| Check | Result |
|---|---|
| Wrong details, network failure (locally, `fetch` stubbed in the page) | The right message in a `role=alert` region, `aria-invalid` and `aria-describedby` on both inputs, password cleared and focused ✅ |
| Sign in (stubbed) | Session stored as above, header shows the first name, focus moves to the signed-in message ✅ |
| Empty submit | Native validation; no request sent ✅ |
| `/auth/me` 401 → refresh → retry | One refresh, then `/me` with the new token, tokens replaced ✅ |
| Three calls with an expired token | One refresh shared by all three ✅ |
| Refresh rejected | Signed out; header and block redrawn ✅ |
| Two tabs | Signing in or out in one redraws the header and every Sign In block in the other ✅ |
| `?next=` | A local path wins over the block's `redirect`; `//example.com`, `https://…`, `javascript:…`, `/\example.com` and the page itself fall back to `redirect` ✅ |
| Authored labels, dark section | Labels replace the defaults; the error colour switches on `.section.dark` ✅ |
| Layout shift | 0 on a signed-out and a signed-in load (mobile, locally) ✅. A session rejected mid-visit redraws the block, by design |
| Universal Editor | Sign In in the section's Add list; the canvas renders the form; a label typed in the panel shows at once, clearing it removes the property and the default comes back ✅ |
| aem.page `/login` | `<meta name="robots" content="noindex">` and `sign-in-page` from the sheet; the nav link is the account link ✅ |
| aem.page, real API | A stored session with a fake token: the header drew "Fake" from storage, `/auth/me` and the refresh were rejected, the header went back to "Sign in" and the key was removed ✅ |

**Real sign-in, by the owner** ✅ (2026-12-13; Claude doesn't type passwords that go to
another host): signed in with DummyJSON's demo user on aem.page `/login`; the first name
showed in the header and survived a reload. Still open, optional: a real expiry (set
`TOKEN_MINUTES` to 1 locally, wait, then reload a page).

### Gotchas

- **An in-page link resolves to the current page.** The brand link is `href="#"`; on
  `/login` itself it matched the sign-in path and became the account link. The header
  ignores links starting with `#`.
- **The page template's starter button stores `text`/`href`,** which the renderer ignores:
  the nav's brand link renders "Button" (on author and aem.page alike) although the node
  says `text: AEM`. Fields written by the editor are `link`/`linkText`.
- **The Metadata sheet is two things in the JCR:** a `columns` string array on
  `…/metadata/jcr:content` and one `row_<timestamp>` node per row. A new column needs both.
  The sheet editor read the change back as written.

## Sources

- https://www.aem.live/docs/authentication-setup (overview)
- https://www.aem.live/docs/authentication-setup-site (site authentication, limitations)
- https://www.aem.live/developer/authentication-setup-site-for-aem-authoring
- https://www.aem.live/developer/cloudflare-zero-trust (gate at the edge)
- https://www.aem.live/developer/keeping-it-100 (loading phases)
- https://dummyjson.com/docs/auth
