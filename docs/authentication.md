# Authentication on Edge Delivery Services

How visitor sign-in works on an EDS site, what EDS rules out, and the design for modules 8
(sign-in with DummyJSON) and 9 (a gated `/profile`). Written 2026-12-10, before any code.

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
| CORS ✅ | Checked 2026-12-10: a preflight from `https://main--eds-ue--mariodeda.aem.live` to `POST /auth/login` → 204, `access-control-allow-origin` echoes the origin, credentials allowed; `GET /auth/me` without a token → 401 "Access Token is required" | Direct `fetch` from the page works. The author host origin 🧪 |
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

## 8. Proposed build for module 8

1. `scripts/auth.js`: the session store. Read and write one `localStorage` key; `signIn()`,
   `signOut()`, `getSession()` (sync), `authFetch()` (adds the bearer token, refreshes once
   on 401, one refresh shared by all callers); a `session-changed` event; the `storage`
   event for other tabs.
2. A sign-in block on `/login`: an accessible form, errors announced, `?next=` honoured for
   same-origin paths only, `noindex`, out of the query index.
3. The header: "Sign in", or the user's name and "Sign out", drawn from the stored session
   with no network on first paint, then confirmed with `/auth/me`.
4. Tests: sign in, reload, two tabs, expired token (`expiresInMins: 1`), refresh failure,
   sign out; in the editor; Lighthouse on a page with the header signed in.

## Sources

- https://www.aem.live/docs/authentication-setup (overview)
- https://www.aem.live/docs/authentication-setup-site (site authentication, limitations)
- https://www.aem.live/developer/authentication-setup-site-for-aem-authoring
- https://www.aem.live/developer/cloudflare-zero-trust (gate at the edge)
- https://www.aem.live/developer/keeping-it-100 (loading phases)
- https://dummyjson.com/docs/auth
