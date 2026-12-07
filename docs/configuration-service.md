# Configuration service reference

What the AEM configuration service is, everything it adds over `fstab.yaml` and the other
repository files, how to call it, and how this site moves to it. Written for EDS projects
authored in AEM with Universal Editor (xwalk), so most of it applies to any EDS site.

Markers: **✅** checked on this site · **📄** from the aem.live docs and the Admin API spec
(December 2026), not yet exercised here · **❓** open, with the way to check it.

Sources: [Setting up the configuration service](https://www.aem.live/docs/config-service-setup),
[Admin API](https://www.aem.live/docs/admin.html) (OpenAPI spec, schemas `site`, `content`,
`access-admin`…), [Repoless](https://www.aem.live/docs/repoless),
[Repoless with AEM authoring](https://www.aem.live/developer/repoless-authoring),
[Path mapping](https://www.aem.live/developer/authoring-path-mapping),
[Authentication for authors](https://www.aem.live/docs/authentication-setup-authoring),
[Site authentication](https://www.aem.live/docs/authentication-setup-site),
[Admin API keys](https://www.aem.live/docs/admin-apikeys),
[Content Fragment overlay](https://www.aem.live/developer/content-fragment-overlay),
[Sitemaps](https://www.aem.live/developer/sitemap),
[Publishing from AEM](https://www.aem.live/docs/publishing-from-authoring),
[Deprecations](https://www.aem.live/docs/deprecation).

---

## 1. In one paragraph

Every EDS site has a configuration: where its code and content come from, who may preview and
publish, which headers to send, how to index. In **document mode** that configuration is spread
over files (`fstab.yaml`, `helix-query.yaml`, `tools/sidekick/config.json`… in GitHub, and
formerly `.helix/config.xlsx` in the content) and the configuration service only *aggregates*
them. In **API mode** the configuration is one JSON document per site, stored in the service and
edited through the Admin API (`admin.hlx.page/config/…`) or the UIs on
[tools.aem.live](https://tools.aem.live). API mode is what Adobe recommends today, and several
features exist only there: content overlays (JSON2HTML), several sites on one repository,
shared profiles, roles and path ACLs, token-protected sites, API keys, custom headers for AEM
authored sites, configuration history.

**AEM analogy:** document mode is like OSGi configs committed under `/apps/…/config` next to the
code; API mode is like Context-Aware Configuration plus Cloud Manager environment variables: a
central store, edited without a code deployment, with inheritance (`/conf` → profile here).
Where it breaks: there is no per-environment run mode; an "environment" is a separate *site*.

**React analogy:** going from `.env` files and constants scattered in the repo to a remote
config service (LaunchDarkly-style) that every consumer reads, plus a public slice the browser
can fetch (`/config.json`).

## 2. Document mode vs API mode

| | Document mode | API mode |
|---|---|---|
| Where it lives | Files in GitHub (`fstab.yaml`, `helix-*.yaml`, `robots.txt`, `tools/sidekick/config.json`, `paths.json`, `xwalk.json`) and, for Word / Google Docs, `.helix/config` and `.helix/headers` sheets | One site config in the configuration service, plus `query.yaml` and `sitemap.yaml` next to the content |
| How it changes | A commit (code sync) or previewing a config sheet | `PUT` / `POST` to `admin.hlx.page/config/{org}/sites/{site}…`, or tools.aem.live |
| Site name | Must equal the GitHub repo: `{branch}--{repo}--{owner}` | Free: `{branch}--{site}--{org}`, code can come from any repo of the org |
| Turns on | Default for projects created from a repo | 📄 As soon as a site config is created (`PUT …/sites/{site}.json`): it then **overrides** the repo files |
| Status | `.helix/config.xlsx` sheets are *removed* (no longer supported); `fstab.yaml` still works ✅ | Recommended |

📄 Once a site config exists, "the configuration settings there override the settings you have
in configuration files in your GitHub repository and your content source". The files are then
dead weight and should be deleted (section 9, phase 2), but only after the move is verified:
while they exist, deleting the site config is a full rollback.

## 3. Concepts

- **Organization (`org`).** Same name as the GitHub org or user that owns the repo; created
  when AEM Code Sync is installed. The GitHub user who installed it becomes the org's admin
  📄. Holds users, sites and profiles. `GET/POST/PUT/DELETE /config/{org}.json`.
- **Site.** `org` + `site` name, the unit that gets URLs (`main--{site}--{org}.aem.page`). Holds
  `code`, `content` and every other section below. Each site has at most one profile.
- **Profile.** A reusable block of configuration (headers, index, metadata, access…) at
  `/config/{org}/profiles/{name}.json`. A site points to it with `"extends": { "profile":
  "{name}" }`. On conflict, the site wins. Think AEM `/conf` inheritance or a CSS cascade with
  two levels.
- **Aggregated config.** What a site really runs with (site + profile merged):
  `GET /config/{org}/aggregated/{site}.json`. Use it to debug inheritance.
- **Code source (`code`).** `owner` / `repo` on GitHub (or BYO Git with `source.type`, `url`,
  `secretId`). Several sites may share one repo: that's **repoless**. The site whose
  `org/site` equals the GitHub `owner/repo` is the **canonical** site; it must exist for code
  sync and CDN push invalidation to work for the others.
- **Content source (`content.source`).** One of `markup` (AEM authoring, BYOM, Experience
  Workspace / DA, with optional `suffix`), `google`, `onedrive`, or `sourcebus` (api.aem.live).
- **Content bus and `contentBusId`.** The storage where previewed and published content lives.
  📄 *Changing the content configuration of an existing site gives it a new `contentBusId`*:
  every page must be previewed and published again, and the index and sitemap configs (stored
  with the content) must be recreated. The schema also has a `fixedContentBusId` flag (❓
  undocumented; presumably keeps the ID when the source changes).
- **Overlay (`content.overlay`).** A second, `markup`-only source that preview asks **first**,
  falling back to `content.source` when the overlay has nothing. It's how JSON2HTML and the
  Content Fragment overlay put generated HTML into the content bus. 📄 It's tied to the content
  bus, not the site: two sites on the same content can't have different overlays.
- **Consumers.** The Admin API (preview, publish, index), the delivery and HTML pipeline (headers,
  metadata, CDN), the Sidekick, and AEM author (reads `/config.json` for path mapping and xwalk
  settings, cached per the cloud config's *Author Cache Duration*, 5 minutes by default 📄).
- **Versions.** Every write keeps a version: `GET …/sites/{site}/versions.json`, read one with
  `…/versions/{id}.json`, roll back with `POST …/sites/{site}.json?restoreVersion={id}`. Same for
  orgs and profiles. Document mode's history is `git log`.

## 4. What it adds: capability table

"xwalk" = what that means for a site authored in AEM with Universal Editor, like this one.

| Capability | Document mode (files) | API mode (site config section) | For an xwalk site |
|---|---|---|---|
| Content source | `fstab.yaml` mountpoint | `content.source` | Same result |
| **Content overlay** (JSON2HTML, CF overlay) | ✗ not possible | `content.overlay` | **API only.** Module 6 step 2 needs it |
| **Several sites, one repo** (repoless: markets, languages, stage/prod) | ✗ one site per repo | Several site configs with the same `code` | **API only** |
| **Shared settings** across sites | ✗ copy files | `profiles` + `extends.profile` | **API only** |
| Folder mapping (spreadsheet-driven URLs) | `fstab.yaml` `folders` | `folders` | Deprecated in both |
| AEM → public path mapping | `paths.json` in the repo | `public.paths` (served at `/config.json`) | Both; the AEM cloud config says which one is read |
| xwalk settings (multi-field) | `xwalk.json` | `public.xwalk` | Both ❓ (whether `xwalk.json` is still read in API mode: section 9 puts it in `public` to be safe) |
| **Public config for the browser** | ✗ | `public` → `GET /config.json` on every host | **API only.** No secrets: anyone can read it |
| Query index | `helix-query.yaml` | `PUT …/content/query.yaml` | Same YAML, moved |
| Sitemap | `helix-sitemap.yaml` | `PUT …/content/sitemap.yaml` | Same YAML, moved |
| robots.txt for the production host | `robots.txt` in the repo | `POST …/robots.txt` | Same; `*.aem.page` / `*.aem.live` always serve a disallow-all ✅ |
| Sidekick project name, edit link, plugins | `tools/sidekick/config.json` | `sidekick` (also `previewHost`, `liveHost`, `host`, `trustedHosts`, `specialViews`) | Same, plus host overrides |
| **Custom HTTP headers** (CORS, `x-robots-tag`, CSP report-only…) | `.helix/headers` sheet in the content | `headers`, keyed by path glob | **API only in practice**: `/.helix/headers.json` is a reserved path AEM won't publish 📄 |
| **CDN** (production host, push invalidation, custom preview/live/review hosts) | `.helix/config` sheet (removed) | `cdn.prod` (`managed`, `fastly`, `cloudflare`, `akamai`, `cloudfront`), `cdn.preview/live/review.host` | **API only in practice** (same reserved path) |
| Bulk metadata | `/metadata` sheet in the content | Same sheet; `metadata.source` lists *which* sheets (several allowed) | Choice of sheets is API only |
| **Author roles** (who may preview, publish, change code or config) | `.helix/config` (removed) | `access.admin.role`, `requireAuth`, `defaultRole` | **API only** |
| **Path ACLs** (publish rights per folder) | ✗ | `access.admin.acl` | **API only** |
| **Groups** of users, referenced in roles | ✗ | `groups` | **API only** |
| **Protected preview / live sites** (token auth, intranet) | ✗ (IDP-based auth retired) | `secrets` + `access.site` / `.preview` / `.live` | **API only**; AEM then needs the site token in its cloud config |
| **Admin API keys** for CI and scripts | ✗ | `apiKeys` (+ `access.admin.apiKeyId`) | **API only** |
| **Webhooks / events** on publish | GitHub Actions (deprecated) | `webhooks` (max 2), `events.github` | **API only** |
| Feature flags, editor and limits settings | ✗ | `features`, `editor`, `limits` (free-form, set by Adobe) | Rarely touched |
| **History and rollback** | `git log` / revert | `versions` + `restoreVersion` | **API only** |
| Editing UI | Text editor, commit | [tools.aem.live](https://tools.aem.live) (site admin, `admin-edit`, `robots-edit`…) | |

## 5. Section reference

The site config schema, section by section. Write a whole site with `PUT/POST
…/sites/{site}.json`, or one section with `POST …/sites/{site}/{section}.json` (`code.json`,
`content.json`, `public.json`, `headers.json`, `sidekick.json`, `access.json`,
`access/admin.json`, `access/site.json`, `cdn/prod.json`…). 📄 A section `POST`
**replaces** that section: read it first and send it back whole with your change.

### content

```json
"content": {
  "source": { "type": "markup", "url": "https://author-p…/bin/franklin.delivery/{org}/{site}/main", "suffix": ".html" },
  "overlay": { "type": "markup", "url": "https://json2html.adobeaem.workers.dev/{org}/{site}/main" }
}
```

`contentBusId` is set by the service. Changing `source` moves the site to a new content bus
(section 3). Prefer a new site and a CDN switch for production sites 📄.

### code

```json
"code": { "owner": "{owner}", "repo": "{repo}",
          "source": { "type": "github", "url": "https://github.com/{owner}/{repo}" } }
```

📄 Don't change `code` on a production site (globally cached code would mix); create a new site
and switch the CDN.

### public (and `/config.json`)

Anything under `public` is served at `https://{any host of the site}/config.json`. Used by:
- **AEM path mapping** (`public.paths`): `mappings` (`"/content/site/:/"`, prefix match, the last
  match wins, a document can map to a vanity path, a spreadsheet gets `.json` added),
  `includes` (what may be published, globs allowed, DAM folders for directly addressable
  assets), `excludes` (filtered after includes, globs and file-name patterns like `*.xml`).
  📄 Without a mapping, AEM publishes `/content/<site>/` at `/`.
- **xwalk** (`public.xwalk`): `multi-field.enabled`, `content-fragment-overlay` (which CF models
  are published under which path).
- **Your own client settings** (`public.custom…`), read with `fetch('/config.json')`.

📄 Reserved: a page or sheet mapping to `/config.json`, `/.helix/config.json` or
`/.helix/headers.json` is refused at publish. The `.helix/config` mapping in the older
repoless-authoring guide no longer works for that reason.

### headers

```json
"headers": { "/**": [{ "key": "access-control-allow-origin", "value": "*" }],
             "/fragments/**": [{ "key": "x-robots-tag", "value": "noindex" }] }
```

Keys are path globs. Applies on aem.page, aem.live and through the production CDN.

### cdn

`prod`: `{ "type": "managed" | "fastly" | "cloudflare" | "akamai" | "cloudfront", "host": "www.example.com", … }`
plus the CDN's purge credentials (push invalidation). 📄 `host` may not be an
`*--*--*.aem.live` URL. Used for canonical URLs in the sitemap, the Sidekick's Production
button, `robots.txt`. `preview.host`, `live.host`, `review.host` declare custom hosts in front of
those environments (for example a CDN that adds its own login).

### robots

`POST …/robots.txt` with `text/plain`. Served on the production host only; `*.aem.page` and
`*.aem.live` always answer with a disallow-all ✅.

### sidekick

`project`, `editUrlLabel`, `editUrlPattern` (placeholders `{{contentSourceUrl}}`,
`{{pathname}}`), `plugins`, `specialViews`, `host` / `previewHost` / `liveHost` / `reviewHost`
overrides, `trustedHosts`.

### metadata

`"metadata": { "source": ["/metadata.json", "/products/metadata.json"] }`: which bulk metadata
sheets apply, in order.

### access.admin: who may do what

```json
"access": { "admin": {
  "role": { "admin": ["owner@example.com"], "publish": ["*@example.com"],
            "config_admin": ["{tech-account-id}@techacct.adobe.com"] },
  "requireAuth": "auto",
  "defaultRole": ["basic_publish"],
  "acl": { "press": { "role": { "publish": ["press-team"] }, "paths": ["/press/**"] } },
  "apiKeyId": ["…"]
} }
```

Roles 📄 (each includes the one it names):

| Role | Can |
|---|---|
| `basic_author` | preview, purge cache, reindex, read status |
| `basic_publish` | `basic_author` + publish and unpublish |
| `author` | `basic_author` + list resources, read redacted config, logs, jobs, snapshots, media upload, code sync |
| `publish` | `author` + publish, unpublish, list live |
| `develop` | `author` + forced code delete |
| `config` | read redacted config only |
| `config_admin` | `publish` + read and write the config |
| `admin` | everything |

Evaluation 📄:
1. Not signed in and `requireAuth: true` → 401.
2. Not signed in, `requireAuth: auto` (the default) **and a role mapping exists** → 401.
3. Not signed in otherwise → `defaultRole`.
4. Signed in, and no role mapping or `requireAuth: false` → `defaultRole`.
5. Signed in with a role mapping → the matching roles combined. No match → no role (403 on
   everything).

`defaultRole` is `basic_publish` when nothing is configured, which is why **anyone can preview
and publish a fresh site** today. As soon as one `role` entry exists, everyone else is locked
out, AEM's technical account included: publishing from AEM then fails with *"The technical
account is missing the following permissions"* 📄 until the account gets a role
(`config_admin` in Adobe's xwalk guide). Its ID is in AEM → Tools → Cloud Services → Edge
Delivery Services Configuration → Properties → Authentication.

`acl` entries are additive: they grant roles on matching paths, never take them away. Values
may be email globs or `groups` names.

### groups

`"groups": { "press-team": { "members": [{ "email": "a@example.com", "name": "A" }] } }`,
referenced by name in `role` and `acl`, so membership changes in one place.

### access.site / preview / live: protected sites

1. `POST …/secrets.json` (empty body) → `{ id, value }`. The value is the site token.
2. `POST …/access/site.json` `{ "allow": ["*@example.com"], "secretId": ["{id}"] }` (both
   environments), or `access/preview.json` / `access/live.json` for one.
3. Requests need `Authorization: token {value}`; people sign in through the Sidekick.
4. The production CDN must send that header to the origin. AEM needs the token too (cloud
   config → Authentication → Site Authentication Token).

Limits 📄: authentication only (no per-page authorization), whole site only, no custom denied
page, and PageSpeed checks on PRs stop unless Adobe enables a flag.

### secrets, tokens, apiKeys

- `secrets`: hashed site tokens and webhook secrets (value shown once).
- `apiKeys`: `POST …/apiKeys.json` `{ "description": "CI", "roles": ["publish"] }` → a key
  shown once, with an expiry; send it as `X-Auth-Token: {key}` or `Authorization: token {key}`.
  Creating needs the `admin` role. Rotate before expiry.
- `tokens`: site access tokens, an older mechanism next to `secrets`.

### Index and sitemap

`PUT …/content/query.yaml` and `…/content/sitemap.yaml`, body = the YAML that was in
`helix-query.yaml` / `helix-sitemap.yaml`, `content-type: text/yaml`. Stored with the content
bus (so they don't follow a content source change). A sitemap entry can set `origin:
https://host` for its URLs when there is no `cdn.prod.host`.

### webhooks, events

`webhooks`: up to 2 `{ id, url, secretId }` called on publication events. `events.github.target`:
`owner/repo` that receives events as GitHub repository dispatches.

### features, editor, limits

Free-form objects, set with Adobe for specific features. Leave them alone unless told.

## 6. Calling the Admin API

| How | Header or mechanism | Use for |
|---|---|---|
| Browser session | Sign in at `https://admin.hlx.page/login` (Adobe, Google or Microsoft); the service sets an `auth_token` cookie that `admin.hlx.page` requests from that browser carry | tools.aem.live, ad-hoc reads |
| Personal token | `x-auth-token: {auth_token cookie value}`; the Sidekick's own requests carry the same header | curl for one-off changes. Highly sensitive, short-lived; never commit or paste in chats |
| API key | `X-Auth-Token: {key}` or `Authorization: token {key}` | CI, scripts |
| Site token | `Authorization: token {value}` | Reading a protected site, never the Admin API |

`admin.hlx.page` stays in service after the `*.hlx.*` retirement 📄; newer docs also use
`admin.aem.page`.

**Who may write the config:** a user with `admin` or `config_admin` on the site, or an org admin.
Before any access config exists, the org admin is the GitHub user who installed Code Sync,
signing in with an identity whose email Adobe knows for that org ❓ (checked at phase 0 below).

## 7. AEM (xwalk) specifics

- AEM's EDS cloud configuration has a **Path Mapping** field: *file based (paths.json)* or
  *Config Service*. Once switched to Config Service it disappears 📄. This site is already on
  Config Service ✅ (`projectType 5`), and with no `/config.json` the default mapping
  (`/content/aem-eds-test/` → `/`) applies ✅.
- The older repoless guide's last step ("change project type to *aem.live with repoless config
  setup*") is that same switch in an older UI.
- AEM publishes through a **technical account** (one per author environment). It needs a role
  as soon as `access.admin.role` exists.
- If the site is protected (`access.site`), AEM needs the site token in its cloud config, or the
  editor can't load code and JSON from aem.page.
- The editor reads `component-*.json` from the code and `config.json` for `public.xwalk` and
  `public.paths`; a broken `config.json` shows up as a white editor page or a 404 in the AEM
  `error.log` 📄.

## 8. This site today ✅ (2026-12-07)

| Item | Value |
|---|---|
| Org / site | `mariodeda` / `eds-ue`, canonical (equals the GitHub repo) |
| Mode | Document mode: `https://main--eds-ue--mariodeda.aem.page/config.json` returns 404 |
| `fstab.yaml` | `/` → `https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main`, `markup`, suffix `.html` |
| `paths.json` | none (AEM uses the Config Service default mapping) |
| `xwalk.json` | `public.xwalk.multi-field.enabled: true` (Field Lab, page model) |
| `helix-query.yaml` | index `pages`, include `/**`, exclude `/**.json`, properties `lastModified`, `robots` → `/query-index.json` |
| `helix-sitemap.yaml` | `default`: `/query-index.json` → `/sitemap.xml`, `lastmod: YYYY-MM-DD` |
| `tools/sidekick/config.json` | project "AEM XWalk Boilerplate", edit link "AEM Editor" `{{contentSourceUrl}}{{pathname}}?cmd=open` |
| `robots.txt` | none in the repo |
| Access | none: anyone can preview and publish (default `basic_publish`) |
| Known issues | `sitemap.xml` lists `https://undefined/…` (no production host); `/nav`, `/footer` and `/fragments/*` are in the index and the sitemap |

## 9. Migration plan for this site

Small steps, each verified before the next. Nothing here is done until marked ✅.

### Phase 0: read (no change)

Signed in to the Admin API:
1. `GET /config/mariodeda.json`: 200 means the identity used is an org admin; 401/403 means
   find out who is (the GitHub user who installed Code Sync).
2. `GET /config/mariodeda/sites/eds-ue.json`: 404 confirms document mode. 200 means a site
   config already exists: stop and read it.
3. Note `GET /status/mariodeda/eds-ue/main/` (code and content status) for later comparison.

### Phase 1: create the site config, same behaviour as today

```
PUT https://admin.hlx.page/config/mariodeda/sites/eds-ue.json
content-type: application/json
```
```json
{
  "code": {
    "owner": "mariodeda",
    "repo": "eds-ue",
    "source": { "type": "github", "url": "https://github.com/mariodeda/eds-ue" }
  },
  "content": {
    "source": {
      "type": "markup",
      "url": "https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main",
      "suffix": ".html"
    }
  },
  "public": {
    "xwalk": { "multi-field": { "enabled": true } }
  },
  "sidekick": {
    "project": "AEM XWalk Boilerplate",
    "editUrlLabel": "AEM Editor",
    "editUrlPattern": "{{contentSourceUrl}}{{pathname}}?cmd=open"
  }
}
```

Then, straight after (the index has no config in between):

```
PUT https://admin.hlx.page/config/mariodeda/sites/eds-ue/content/query.yaml
content-type: text/yaml
```
```yaml
version: 1

indices:
  pages:
    include:
      - '/**'
    exclude:
      - '/**.json'
    target: /query-index.json
    properties:
      lastModified:
        select: none
        value: parseTimestamp(headers["last-modified"], "ddd, DD MMM YYYY hh:mm:ss GMT")
      robots:
        select: head > meta[name="robots"]
        value: attribute(el, "content")
```
```
PUT https://admin.hlx.page/config/mariodeda/sites/eds-ue/content/sitemap.yaml
content-type: text/yaml
```
```yaml
sitemaps:
  default:
    source: /query-index.json
    destination: /sitemap.xml
    lastmod: YYYY-MM-DD
```

Deliberately left out of phase 1:
- `public.paths`: AEM keeps its default mapping, as today ❓ (whether a `config.json` without
  `paths` still means "default": the publish check below answers it; if not, add
  `"paths": { "mappings": ["/content/aem-eds-test/:/"], "includes": ["/content/aem-eds-test/"] }`).
- `access`: no roles yet, so the technical account keeps publishing.
- Anything that changes behaviour (sitemap host, index excludes, headers): phase 4.

**Verify** (each a ✅ when done):
1. `GET …/sites/eds-ue.json` shows the config with a `content.contentBusId`; the aggregated
   view matches.
2. **Content bus kept** ❓: `/`, `/products`, `/products/product?id=12` and `/fragments/product-page`
   answer 200 on aem.page **and** aem.live without re-previewing. If they 404, the move created a
   new content bus: bulk preview and publish everything (small site), then recheck the index.
3. `https://main--eds-ue--mariodeda.aem.page/config.json` returns the `public` section.
4. Code: a push to `main` still shows on aem.page (code sync now driven by `code`).
5. Universal Editor: Field Lab and the page's multi-fields still render as lists
   (`public.xwalk` read); edit a text, publish to **Preview**, see it on aem.page (path mapping
   and technical account still fine).
6. `query-index.json` and `sitemap.xml` still answer; a preview updates `lastModified`.
7. Sidekick: project name and "AEM Editor" link.
8. Local: `aem up` still serves the site (it proxies aem.page; ❓ whether it still wants
   `fstab.yaml`, checked again in phase 2).

**Rollback:** `DELETE /config/mariodeda/sites/eds-ue.json`. With `fstab.yaml` and the other files
still in the repo, the site goes back to document mode. (If the content bus changed, re-preview
again.)

### Phase 2: remove the repository files

After phase 1 has run for a while without surprises: delete `fstab.yaml`, `helix-query.yaml`,
`helix-sitemap.yaml`, `tools/sidekick/config.json` and `xwalk.json` in one commit; update
`docs/local-setup.md`. Check aem.page, the editor and `aem up` again. From here, rollback is
`restoreVersion` for config changes; going back to document mode means restoring the files
first.

### Phase 3: access (roles)

```
POST https://admin.hlx.page/config/mariodeda/sites/eds-ue/access/admin.json
```
```json
{
  "role": {
    "admin": ["{your Adobe ID email}"],
    "config_admin": ["{tech-account-id}@techacct.adobe.com"]
  },
  "requireAuth": "auto"
}
```

Effect: anonymous preview and publish stop (401), the Sidekick asks to sign in, AEM publishes
with its technical account. Verify by publishing from the editor to Preview **right after**; if
it fails with the technical account message, the ID is wrong. Rollback: `restoreVersion`.

### Phase 4: what the move makes possible here

- Sitemap host: `origin: https://main--eds-ue--mariodeda.aem.live` in `sitemap.yaml` (or a real
  `cdn.prod.host` once there is a domain) → fixes `https://undefined/`.
- Index: exclude `/nav`, `/footer`, `/fragments/**` in `query.yaml`.
- Headers: `x-robots-tag: noindex` on `/fragments/**` (an open item of module 6).
- Module 6 step 2: `content.overlay` → `https://json2html.adobeaem.workers.dev/mariodeda/eds-ue/main`.
  ❓ It's a content config change: check `contentBusId` before and after (section 3).
- Later modules: an API key for CI (module 10), site tokens if a gated preview is wanted
  (module 9), a second site on the same repo to try repoless.

## 10. Gotchas

- **The config overrides the files at once.** A `PUT` with a typo in `content.source` breaks
  preview for the whole site. Keep the files until verified; rollback is `DELETE`.
- **Section `POST`s replace the section.** Read, change, send back whole.
- **Changing `content` = new content bus** 📄: re-preview, re-publish, recreate index and sitemap.
  For production, make a new site and switch the CDN.
- **One role entry locks everyone else out** (`requireAuth: auto`), the AEM technical account
  included.
- **`public` is public.** Never secrets in it; it's at `/config.json` on every host.
- **Reserved paths:** `/config.json`, `/.helix/config.json`, `/.helix/headers.json` can't be
  published from AEM.
- **Personal tokens are powerful and short-lived.** Use them from the browser or a terminal you
  control; use API keys for anything automated.
- **Canonical site:** with repoless, the site named like the repo must keep existing.
- **Author cache:** AEM caches `config.json` (5 minutes by default); an editor change may lag.
