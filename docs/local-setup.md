# Local setup: Edge Delivery Services + Universal Editor

Everything needed to work on this project from a fresh machine: how the pieces connect, how
to run and test locally, how authoring in the Universal Editor reaches the site, and the
pitfalls already hit on this setup (Windows, PowerShell, Git Bash).

Companion docs: [learning plan](learning-plan.md) · [content modeling cheatsheet](content-modeling-cheatsheet.md) ·
[Universal Editor reference](universal-editor-reference.md)

---

## 1. How the pieces connect

```
          CODE                                         CONTENT
  GitHub mariodeda/eds-ue (main)              AEM as a Cloud Service author
            │                                  (Universal Editor, JCR)
            │ push                                       │ Publish → Preview / Live
            ▼                                            ▼
     AEM Code Sync (GitHub App)          /bin/franklin.delivery (site config)
            │                                            │
            └──────────────►  Edge Delivery  ◄───────────┘
                     main--eds-ue--mariodeda.aem.page   (preview)
                     main--eds-ue--mariodeda.aem.live   (live)

  localhost:3000 (aem up) = code from your working copy + content from aem.page
```

| Environment | Code comes from | Content comes from |
|---|---|---|
| `http://localhost:3000` | your working copy, even uncommitted | `aem.page` (previewed content) |
| `https://main--eds-ue--mariodeda.aem.page` | `main` on GitHub, live seconds after a push | what authors **previewed** |
| `https://main--eds-ue--mariodeda.aem.live` | `main` on GitHub, live seconds after a push | what authors **published** |
| Universal Editor | `main` on GitHub (component JSON, block JS/CSS) | the AEM author (JCR), live as you edit |

Key consequence: **code goes live on push, content only when an author previews or
publishes.** A page on `aem.live` can run today's code on last week's content.

## 2. Prerequisites

| Tool | Version on this setup | Notes |
|---|---|---|
| Node.js | 26.x (README asks ≥ 20; CI uses 24) | needed by npm scripts and the git pre-commit hook |
| npm | 11.x | |
| AEM CLI (`aem`) | 16.x | `npm install -g @adobe/aem-cli` |
| Git | 2.5x, `core.autocrlf=true` on Windows | see [line endings](#8-linting-and-committing) |
| GitHub CLI (`gh`) | 2.8x | optional; used to push with the right account |
| Edge or Chrome | any current | browser testing and local Lighthouse |

Access needed:
- **GitHub:** write access to `mariodeda/eds-ue`. The **AEM Code Sync** GitHub App must be
  installed on the repository, or pushes never reach `aem.page` / `aem.live`.
- **AEM:** an author account on the AEM as a Cloud Service environment in the site config's
  `content.source` (see [Configuration service reference](configuration-service.md#8-this-site-today--2026-12-07)), with
  the Universal Editor (AEM release 2026.4 or newer).

**Agent skills (optional):** Adobe's official skills for coding agents, installed user-wide:

```bash
claude plugin marketplace add adobe/skills
claude plugin install aem-edge-delivery-services@adobe-skills
claude plugin install aem-eds-content-ops@adobe-skills
```

Update them with `claude plugin marketplace update adobe-skills`.

## 3. First-time setup

```powershell
git clone https://github.com/mariodeda/eds-ue.git
cd eds-ue
npm install                      # also installs the husky git hooks ("prepare" script)
npm install -g @adobe/aem-cli    # the local dev server
```

Check the toolchain:

```powershell
node -v; npm -v; aem --version; git config --get core.autocrlf
```

## 4. Running the site locally

```powershell
aem up --no-open --forward-browser-logs
```

- Serves `http://localhost:3000`, reloads on file changes, and prints browser console logs in
  the terminal (`--forward-browser-logs`). `npx -y @adobe/aem-cli up ...` works without the
  global install.
- Any file in the working copy is served as is, so test pages in `drafts/` open directly:
  `http://localhost:3000/drafts/accordion.html`. Draft files are full HTML pages that mimic
  the markup AEM renders (see the existing ones for the pattern).
- `drafts/*` and `docs/*` are in `.hlxignore`, so they are never served on `aem.page` /
  `aem.live`.

Inspect what the backend delivers for a page, before any JS runs:

```powershell
curl.exe -s http://localhost:3000/index.plain.html      # the section/block markup
curl.exe -s http://localhost:3000/index.md              # the Markdown it was converted from
curl.exe -s --compressed https://main--eds-ue--mariodeda.aem.page/index.plain.html
```

`--compressed` is required for `aem.page` / `aem.live`: without it, curl prints the gzip bytes.

**Windows: `aem` or `node` not found** in a shell opened before the install (or in tools that
start with a reduced PATH): reload PATH from the registry, then run the command again.

```powershell
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
```

## 5. Configuration files

The site's configuration lives in the configuration service (API mode since it was created),
not in repository files; the [Configuration service reference](configuration-service.md) has all
of it and how to read and change it. The files that used to hold it are deleted:

| Former file | Now in the site config |
|---|---|
| `fstab.yaml` | `content.source`: the AEM `/bin/franklin.delivery/mariodeda/eds-ue/main` endpoint, `markup`, suffix `.html` |
| `xwalk.json` | `public.xwalk` (`multi-field` enabled), served at `/config.json` |
| `tools/sidekick/config.json` | `sidekick`: project name and the "AEM Editor" link |
| `helix-query.yaml` | `content/query.yaml`: query index `/query-index.json` (pages, `lastModified`, `robots`) |
| `helix-sitemap.yaml` | `content/sitemap.yaml`: `/sitemap.xml` built from the query index |

What is still configured in the repository:

| File | What it does |
|---|---|
| `head.html` | Injected into every page's `<head>`: CSP with the `aem` nonce, viewport, `aem.js`, `scripts.js`, `styles.css`. |
| `models/_*.json` | Models for default content, sections and page metadata (`_page.json`, `_section.json`, …). |
| `blocks/<name>/_<name>.json` | Each block's definition, model and filter for the Universal Editor. |
| `component-definition.json`, `component-models.json`, `component-filters.json` | **Generated** from the partials above by `npm run build:json`. Never edit by hand. |
| `scripts/vendor/preact.min.js` | **Generated** by `npm run build:vendor:preact` from `tools/build/preact-entry.js`: Preact, Signals and htm in one file, used by the Product Browser block. Rebuild only when upgrading the pinned versions in `package.json`. |
| `scripts/vendor/htm-dom.min.js` | **Generated** by `npm run build:vendor:htm` from `tools/build/htm-dom-entry.js`: `htm/mini` and an `h()` that builds real DOM, used by the Product Detail block. Rebuild after changing the entry or upgrading htm. `npm run build:vendor` builds both. |
| `docs/content-modeling-cheatsheet.pdf` | **Generated** by `npm run build:pdf` from the Markdown (`tools/build/build-pdf.mjs`): marked renders it, a local Chrome or Edge prints it headless on A4 (`CHROME_PATH` for another Chromium browser). `npm run build:pdf -- docs/<name>.md` prints any other doc. Rebuild after changing the cheatsheet. |
| `json2html/product.html`, `json2html/product-index.html` | Mustache templates the json2html worker fetches from aem.page to generate `/products/{id}` and `/all-products` (module 6 step 2). `product.html` also writes `category`, `brand`, `price` head metadata for the products index (module 7 step 2). Served on purpose; `x-robots-tag: noindex` on `/json2html/**` comes from the site config. |
| `json2html/_worker-config.json` | The json2html worker's whole config, the only record of it (the worker can't be read anonymously). Not served (`_*` in `.hlxignore`). Changing it means the owner sends it with their token: `--data @json2html/_worker-config.json` (configuration reference, section 9 step 11). |
| `.hlxignore` | Files never served on `aem.page` / `aem.live` (same syntax as `.gitignore`). |
| `.husky/pre-commit.mjs` | Git hook: rebuilds and stages the component JSON when a `_*.json` is staged. |
| `.github/workflows/main.yaml` | CI on every push: `npm ci` and `npm run lint` on Ubuntu, Node 24. |

## 6. Universal Editor workflow

**Opening a page:** in AEM, *Sites* console → the site → select a page → *Edit*: it opens in
the Universal Editor. From a previewed page, the Sidekick's **AEM Editor** button does the same.

**Where the editor gets its components:** the Universal Editor loads
`component-definition.json`, `component-models.json` and `component-filters.json`, and the
block JS/CSS, from the branch the page is served from. This project works on `main` only, so
a push is enough; no `?ref=` parameter. (`?ref=<branch>` would load a feature branch's code
in the editor.)

**Changing a model:**

1. Edit the partial: `blocks/<name>/_<name>.json`, or `models/_*.json`.
2. `npm run build:json` (the pre-commit hook also does it).
3. `npm run lint`: the xwalk rules check field names, cell counts, orphan suffix fields.
4. Commit and push `main`.
5. Reload the Universal Editor. New fields only get their template defaults on **new**
   instances; existing ones keep what is stored.

**Publishing content:** in the Universal Editor, *Publish* → **Preview** (to `aem.page`) or
**Live** (to `aem.live`). Until then, `localhost` and `aem.page` show the previous version.
The dialog **preselects Live**: choose Preview on purpose while testing. Empty required
fields don't stop either.

**Required fields:** mark a field `"required": true` in the model; the panel shows an
asterisk and turns red when it's empty, but that's a hint, not a constraint: images,
multiselects and multi-fields can be emptied, a refused empty value is saved with the
next edit to the same component, editing on the canvas skips the check entirely, publishing is never blocked, and fields that never had a
value stay empty. The content tree shows none of it. In the editor,
`scripts/authoring.js` (run by `editor-support.js`) lists the empty required fields of
every component in a box on its page, section or block, from the stored content. Blocks
need no code for it, and none should fill in hidden default texts instead.

**Edit and Preview mode:** the editor sets `adobe-ue-edit` or `adobe-ue-preview` on the
canvas's `<html>`. Hide authoring aids under `.adobe-ue-preview`.

**Debugging the canvas:** the page sits in the innermost of three nested frames, all on
the author origin: the editor app (`/ui#/…`), a shell frame (`/canvas/…`) and the page
itself (`/content/<site>/<page>.html`). In devtools, switch the console's context to the
innermost one before running anything against the page; in the outer two,
`location.pathname` is `/ui` or `/canvas/…`. From there, the page's stored content is one
request away: `fetch('/content/<site>/<page>/jcr:content.infinity.json')` (author session,
property names = model field names, unauthored fields absent; a cleared field is deleted,
so it's absent too). More recipes: [Universal Editor reference](universal-editor-reference.md#9-debugging-recipes).

**After a panel edit the selection is gone:** `editor-support.js` replaces the edited block,
and the panel shows "No component selected". Select the component again before typing:
otherwise the keys go to the editor's keyboard shortcuts.

**Detecting the editor in block code:** use `isInEditor(element)` from `scripts/scripts.js`
(checks for `data-aue-*` instrumentation). When a block replaces an authored element, move
the instrumentation with `moveInstrumentation(from, to)` or the editor loses it.

## 7. The day-to-day loop

1. Run `aem up` and change code; check on `localhost:3000` (drafts for markup that isn't
   authored yet).
2. `npm run lint`.
3. Commit (see [next section](#8-linting-and-committing)) and push `main`.
4. Check the code is served: `curl.exe -s --compressed "https://main--eds-ue--mariodeda.aem.page/blocks/<name>/<name>.js?v=1"`.
5. Author in the Universal Editor, then *Publish → Preview*.
6. Verify the real markup (`.plain.html`, `.md`) on `aem.page` before trusting a prediction.
7. Record what you learned in [learning-plan.md](learning-plan.md).

## 8. Linting and committing

- `npm run lint` runs ESLint (JS and the model JSON, with the xwalk rules) and Stylelint.
  `npm run lint:fix` fixes what it can.
- **Line endings on Windows:** with `core.autocrlf=true`, Git checks files out with CRLF and
  ESLint's `linebreak-style` rule fails on every file locally (CI on Linux is unaffected).
  Lint without that rule:

  ```powershell
  npx eslint . --ext .json,.js,.mjs --rule "linebreak-style: off"; npx stylelint "blocks/**/*.css" "styles/*.css"
  ```

- **Commit from PowerShell (or any shell with `node` on PATH).** The pre-commit hook runs
  `node`; Git Bash may not have it on PATH, and the commit then fails.
- **Multi-line or quoted commit messages in PowerShell 5.1:** `-m` mangles embedded quotes.
  Write the message to a file and use `git commit -F message.txt`.
- **No pull requests, no feature branches:** this is a practice repository, so work goes
  straight to `main` (this overrides the PR flow in `AGENTS.md`).
- No AI or tool attribution lines in commit messages.

## 9. Pushing

```powershell
git push origin main
```

- A `403` means the stored Git credential belongs to an account without write access. Check
  with `gh auth status`, switch with `gh auth switch`, and push through the GitHub CLI's
  credentials:

  ```powershell
  git -c credential.helper= -c "credential.helper=!gh auth git-credential" push origin main
  ```

- After a history rewrite (force-push), **GitHub Desktop** offers "Pull origin" and merges the
  old history back. Rewrite and force-push from the terminal only.
- Code Sync is fast: the new code is on `aem.page` / `aem.live` within seconds.

## 10. Measuring performance

- **PageSpeed Insights** (the target is 100):
  `https://pagespeed.web.dev/analysis?url=https://main--eds-ue--mariodeda.aem.live/`.
  Its anonymous API has a daily quota; when it runs out, use Lighthouse locally.
- **Lighthouse locally** with Edge (mobile emulation by default):

  ```powershell
  $env:CHROME_PATH = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  npx -y lighthouse@12 "https://main--eds-ue--mariodeda.aem.live/" --output=json --output-path=lh.json --chrome-flags="--headless=new" --only-categories=performance,accessibility,best-practices,seo
  ```

  On macOS (no Chrome installed here):

  ```bash
  CHROME_PATH="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" npx -y lighthouse@12 "https://main--eds-ue--mariodeda.aem.page/" --output=json --output-path=lh.json --chrome-flags="--headless=new" --only-categories=performance
  ```

  Measure `aem.live` (or `aem.page`), not `localhost`: the dev server proxies images and is
  slower than the CDN. Run it more than once: LCP varies by ~100 ms between runs, and on the
  product pages it jumps between ~2.45 s and ~3.19 s (the third-party DummyJSON chain).
- **The mobile score can't see some delays.** It simulates the load from which script started
  each request, so a request a script *awaits* before going on (a `fetch()`, a chain of
  imports) doesn't count. For those, compare the request timeline instead
  (`audits["network-requests"]` in the JSON: start and end of each request). Learning plan,
  module 6, "Cost of the layout, measured".
- **SEO 69 on `aem.page` / `aem.live` is expected:** both send `X-Robots-Tag: noindex, nofollow`.
  Only a production domain is indexed.

## 11. Caching and verification gotchas

| Symptom | Cause | What to do |
|---|---|---|
| Pushed code not visible in your browser on `aem.live` | the browser cached the old file (`max-age=7200`) | hard reload, or a fresh profile / private window |
| curl shows binary output for `aem.page` | gzip response | add `--compressed` |
| curl shows an old file right after a push | CDN copy | add a throwaway query string (`?v=2`) to check the origin |
| Universal Editor shows old fields | editor loaded the JSON before the push | reload the editor after the push |
| Page content unchanged on `aem.page` | not previewed yet | *Publish → Preview* in the Universal Editor |
| `aem` / `node` not found | stale PATH in the shell | reload PATH ([section 4](#4-running-the-site-locally)) |

## 12. Troubleshooting log (already hit on this setup)

- **Lint fails everywhere with `linebreak-style`:** CRLF checkout on Windows, see section 8.
- **`git commit -m` breaks in PowerShell:** use `git commit -F <file>`.
- **Commit fails in Git Bash:** the pre-commit hook needs `node`; commit from PowerShell.
- **Push returns 403:** wrong GitHub account in the Git credential; push via `gh` (section 9).
- **GitHub Desktop re-merged rewritten history:** only "Pull origin" was offered after a
  force-push; don't pull, the remote is already correct.
- **Block option or item markup not as expected:** the docs describe some rendering in one
  sentence. Preview and read the `.plain.html` (see the cheatsheet, section 11).
- **A test page or doc was publicly reachable:** add its folder to `.hlxignore`.
