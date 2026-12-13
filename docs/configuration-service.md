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
| Turns on | Older projects created from a repo | As soon as a site config exists (`PUT …/sites/{site}.json`): it then **overrides** the repo files 📄. Today's onboarding creates it for you ✅ (section 8) |
| Status | `.helix/config.xlsx` sheets are *removed* (no longer supported); `fstab.yaml` still works ✅ | Recommended |

📄 Once a site config exists, "the configuration settings there override the settings you have
in configuration files in your GitHub repository and your content source", and Adobe advises
deleting the files. ✅ Where the config has no section of its own, a repo file can still apply:
this site's Sidekick settings come from `tools/sidekick/config.json` although the site is in API
mode. So a site can be **in API mode with repo files still doing part of the job**, and
"moving to the configuration service" can mean two things: creating the site config (often
already done by onboarding) and then moving the remaining settings out of the repo.

**How to tell which mode a site is in:** signed in, `GET
/config/{org}/sites/{site}.json`. 404 = document mode. 200 = API mode; `versions.json` says who
created it and when. `/config.json` on the site answering 404 does **not** mean document mode,
only that the config has no `public` section ✅.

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
  ✅ **How the ID is made:** this site's `contentBusId` is the first 59 hex characters of
  SHA-256 of `content.source.url`, nothing else (checked with
  `python3 -c "import hashlib; print(hashlib.sha256(b'<url>').hexdigest()[:59])"`). So what
  moves the content bus is a different source **URL**; adding an overlay or changing the
  `suffix` should not (❓ until observed, section 9 phase 3).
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
| xwalk settings (multi-field) | `xwalk.json` | `public.xwalk` | Both. ✅ AEM reads `public.xwalk` from `/config.json`; `xwalk.json` is read too when the config has no `public` (this site until phase 1) |
| **Public config for the browser** | ✗ | `public` → `GET /config.json` on every host | **API only.** No secrets: anyone can read it |
| Query index | `helix-query.yaml` | `…/content/query.yaml` (PUT creates, POST updates) | Same YAML, moved |
| Sitemap | `helix-sitemap.yaml` | `…/content/sitemap.yaml` (PUT creates, POST updates) | Same YAML, moved |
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
`POST …/headers.json` with that object answers 200 and the stored object ✅ (it replaces the
section). Content paths change at once, code paths (such as the json2html template in the
repo) after the next code sync 📄. Caveat found here: `*.aem.page` and `*.aem.live` already
answer **`x-robots-tag: noindex, nofollow` on every URL** (that's why their default
`robots.txt` says they are kept out of search engines), so a `noindex` header can't be told
apart there; it matters only on the production domain ✅.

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

`…/content/query.yaml` and `…/content/sitemap.yaml`, body = the YAML that was in
`helix-query.yaml` / `helix-sitemap.yaml`, `content-type: text/yaml`. **`PUT` creates** the
file and answers `409 Config already exists` when it's there; **`POST` replaces** it (204) ✅.
Stored with the content bus (so they don't follow a content source change). A sitemap entry
can set `origin: https://host` for its URLs when there is no `cdn.prod.host`. Both only take
effect when the index or sitemap is rebuilt: excludes apply to pages indexed from then on,
and the index is written on **publish to Live**, so a config change alone leaves
`query-index.json` and `sitemap.xml` as they were ✅.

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

**Who may read and write the config:** a user with `admin` or `config_admin` on the site, or an
org admin. ✅ On this site the Adobe ID with the site `admin` role reads and writes the site
config but gets 403 on the org (`/config/mariodeda.json`, `/config/mariodeda/sites.json`): site
admin is enough for everything in section 9.

✅ **From the browser:** after signing in at `/login` (Adobe SSO), a `fetch('/config/…')` from a
tab on `admin.hlx.page` carries the `auth_token` cookie, so the token never has to be copied
anywhere. That's how this site's config was read.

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

**Already in API mode.** Read signed in on 2026-12-07:

| Item | Value |
|---|---|
| Site config | Exists since 2026-12-03 14:09 UTC, version 6. Versions 1–5 by `helix@adobe.com` (Adobe's onboarding, within two minutes of each other); version 6 at 14:17 by the site admin, adding the technical account (the [UE tutorial's](https://www.aem.live/developer/ue-tutorial#setting-the-technical-account) "Setting the technical account" step) |
| `code` | `mariodeda/eds-ue`, source `github` |
| `content.source` | `markup`, `https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main`, suffix `.html` (same as `fstab.yaml`) |
| `content.contentBusId` | `602ae288…` |
| `access.admin` | `role.admin`: the owner's Adobe ID; `role.config_admin`: the AEM technical account (`…@techacct.adobe.com`); `requireAuth: auto`. So anonymous preview and publish are refused, and everything goes through signed-in users or AEM |
| `apiKeys` | none |
| `content/query.yaml`, `content/sitemap.yaml` | Present, same content as `helix-query.yaml` / `helix-sitemap.yaml` |
| `robots.txt` | none (404) |
| `public` | none, so `/config.json` is 404 and AEM uses its default path mapping (`/content/aem-eds-test/` → `/`) |
| `sidekick` | none in the config; the Sidekick config (`/sidekick/mariodeda/eds-ue/main/config.json`) shows the repo file's values (project "AEM XWalk Boilerplate", "AEM Editor" link) plus the default preview and live hosts |
| Repo files | `fstab.yaml` (same source as the config), `xwalk.json` (`multi-field` on, and multi-fields do render as lists ✅, so something still reads it), `helix-query.yaml`, `helix-sitemap.yaml`, `tools/sidekick/config.json`. No `paths.json`, no `robots.txt` |
| Known issues | `sitemap.xml` lists `https://undefined/…` (no production host); `/nav` and `/footer` are in the index and the sitemap, and `/fragments/*` would be once published to Live (all fixed 2026-12-07, section 9 steps 9–10) |

What that changes: no content source change and no new content bus are needed, and access is
already set up. What's left is moving the last settings out of the repo and deleting the files
the config overrides.

## 9. Finishing the move on this site

Small steps, each verified before the next. Nothing here is done until marked ✅. Every config
write is undone with `POST /config/mariodeda/sites/eds-ue.json?restoreVersion=6` (6 = the
version before this work); every file deletion with `git revert`.

### Phase 0: read ✅

Done on 2026-12-07, results in section 8.

### Phase 1: put the repo-only settings in the config (additive) ✅

```
POST https://admin.hlx.page/config/mariodeda/sites/eds-ue/public.json
content-type: application/json

{ "xwalk": { "multi-field": { "enabled": true } } }
```
```
POST https://admin.hlx.page/config/mariodeda/sites/eds-ue/sidekick.json
content-type: application/json

{ "project": "AEM XWalk Boilerplate",
  "editUrlLabel": "AEM Editor",
  "editUrlPattern": "{{contentSourceUrl}}{{pathname}}?cmd=open" }
```

`public.paths` is deliberately left out: AEM keeps its default mapping, as today.

Sent on 2026-12-07 at 09:45 UTC from the signed-in browser tab (`fetch` with the session
cookie): both `200`, the response is the section as stored.

Verify:
1. ✅ `versions.json`: version 7 (`public`) and 8 (`sidekick`); the site config now has both
   sections; `contentBusId` unchanged (`602ae288…`).
2. ✅ `/config.json` answers 200 on aem.page **and** aem.live (it was 404), with the body wrapped
   in a `public` key: `{ "public": { "xwalk": { "multi-field": { "enabled": true } } } }`.
3. ✅ The Sidekick config is unchanged: project, edit label and pattern, plus the default
   preview and live hosts and the content source it adds itself.
4. ✅ A `config.json` without `paths` still means "default mapping": after waiting out the
   author cache (09:52 UTC), the home page published from the editor to **Preview** reached
   aem.page (`last-modified` 09:52:09 GMT), with no `public.paths`.
5. ✅ Field Lab's multiselect still renders as `<ul><li>red-value</li>…` on aem.page.
6. ✅ `/status/…` shows the preview made by a `…@techacct.adobe.com` identity: AEM's
   technical account still has the rights it needs.

Phase 1 done ✅ (2026-12-07). Two notes from it:
- ❓ The technical account that published is **not** the one listed under
  `access.admin.role.config_admin` (the IDs differ), yet publishing works. Either AEM publishes
  with another account that gets its rights elsewhere (org level, which this Adobe ID can't
  read), or the stored entry is stale. To find out: compare with the ID in AEM → Tools → Cloud
  Services → Edge Delivery Services Configuration → Properties → Authentication.
- ✅ Not caused by this change, found while checking it: the `query-index.json` row for `/`
  says `lastModified` 2026-12-03 14:18 UTC, although the page was previewed on Dec 6 and
  today. Explained in phase 2 step 4: the index is built on **publish to Live**, and this
  site only publishes to Preview.

### Phase 2: delete the repo files, each answering a question ✅

One commit per group, checked before the next:
1. ✅ `xwalk.json` (commit `cc35b91`, 2026-12-07). Code sync removed it from aem.page at
   09:54:14 UTC (404). At 10:01:48, past the 5-minute author cache, AEM's own render of the home
   page (`/content/aem-eds-test/index.html` on author, the HTML EDS ingests on publish) still
   has the multiselect as `<ul><li>red-value</li><li>blue-value</li></ul>`: AEM takes the
   multi-field switch from `public.xwalk` in `/config.json`. (The contrast test, turning
   `public.xwalk` off to see the lists disappear, was not run.)
   Found on the way: with **Preview** selected, the editor's Publish dialog lists **0 items**
   for a page unchanged since its last preview, and the Publish button stays disabled; it only
   sends what changed. With Live selected the same page counts as 1 item.
2. ✅ `tools/sidekick/config.json` (commit `ff65412`, 2026-12-07). Code sync removed it from
   aem.page at 10:13:38 UTC (404). Right after, the Sidekick config the extension reads
   (`GET admin.hlx.page/sidekick/mariodeda/eds-ue/main/config.json`) is identical to before:
   project, "AEM Editor" label and `{{contentSourceUrl}}{{pathname}}?cmd=open` pattern (now from
   the `sidekick` section), plus `previewHost`, `liveHost`, `contentSourceUrl` and
   `contentSourceType`, which the service adds itself. No cache to wait for: the admin
   service builds this file on request.
3. ✅ `fstab.yaml` (commit `83681c6`, 2026-12-07). The admin API's code status for the file
   is 404 (`GET /code/mariodeda/eds-ue/main/fstab.yaml`; it was never served on aem.page, so a
   404 there proves nothing). Then a preview of `/` from the signed-in admin tab
   (`POST /preview/mariodeda/eds-ue/main/`, no content edit needed) returned 200, fetched from
   `markup:https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main/index.html`
   (the site config's `content.source`), same content bus; aem.page's `last-modified` moved to
   10:14:32 GMT with the Field Lab lists intact. `aem up` (AEM CLI 16.22.32), restarted
   without the file, proxies to `main--eds-ue--mariodeda.aem.page` and serves `/` and
   `/products/product?id=12`.
   Re-previewing an unchanged page through the API is the way to test the content path when
   the editor won't (its Preview list skips unchanged pages).
4. ✅ `helix-query.yaml`, `helix-sitemap.yaml` (commit `6debdb5`, 2026-12-07). Code status 404
   for both by 10:18 UTC. `content/query.yaml` and `content/sitemap.yaml` in the service are
   byte-identical before and after (same SHA-256), so code sync does not write or delete them
   once the site is in API mode. `GET /index/mariodeda/eds-ue/main/` (what the indexer would
   store for `/`) still returns the `pages` record with `lastModified` and `robots`. After a
   preview of `/` through the API, `query-index.json` and `sitemap.xml` answer 200 on aem.page
   and aem.live.
   **The index is built on publish to Live, not on preview** ✅: aem.page and aem.live serve
   the same `query-index.json`, 3 rows (`/`, `/footer`, `/nav`) dated 2026-12-03, the only
   pages ever published to Live here; the previews of Dec 6 and today changed nothing in it.
   So `/products`, `/products/product` and the fragments are not in the index or the sitemap
   until they are published to Live. (Module 7 starts here.)

`docs/local-setup.md` section 5 now lists the former files and where each setting went.

Phase 2 done ✅ (2026-12-07): the repository holds no site configuration any more; all of it is
in the site config (version 8).

### Phase 3: what the configuration service makes possible here

Each its own change, each approved before it's written:
- Sitemap host: `origin: https://main--eds-ue--mariodeda.aem.live` in `sitemap.yaml` (or a real
  `cdn.prod.host` once there is a domain) → fixes `https://undefined/`.
- Index: exclude `/nav`, `/footer`, `/fragments/**` in `query.yaml` (then publish to Live, or
  the index won't change: it's built on Live publish).
- Headers: `x-robots-tag: noindex` on `/fragments/**` (an open item of module 6).
- Module 6 step 2: the JSON2HTML overlay, below.

All four done on 2026-12-07 (section 9: the overlay in steps 2–5, the rest in step 9).

#### The JSON2HTML overlay (module 6 step 2)

Goal: `/products/{id}` pages generated at preview from `https://dummyjson.com/products/{id}`
with the repo's Mustache template `json2html/product.html` (contract and block changes in the
learning plan, module 6, "Step 2"). Staged so that nothing on the site changes until the
worker's output has been checked:

1. ✅ Template and block pushed (commit `2ad45ff`); the template is served at
   `https://main--eds-ue--mariodeda.aem.page/json2html/product.html` (the worker fetches it from
   there, so it is public, Mustache tags and all).
2. **json2html config** (the worker's own store, not the site config). The worker accepts only
   `Authorization: token <admin token>`, and that header can't come from the browser session
   (the cookie isn't readable by scripts, and the worker is another origin), so this one call
   is run by the site admin in a terminal:
   ```bash
   read -rs AEM_TOKEN   # paste the auth_token value from admin.hlx.page, then Enter
   curl -sS -X POST https://json2html.adobeaem.workers.dev/config/mariodeda/eds-ue/main \
     -H "Authorization: token $AEM_TOKEN" -H 'Content-Type: application/json' \
     --data '[{"path":"/products/","endpoint":"https://dummyjson.com/products/{{id}}",
               "regex":"/\\d+$/","template":"/json2html/product.html"}]'
   unset AEM_TOKEN
   ```
   `path` is a prefix; `regex` picks the id from the end of the path; `{{id}}` goes into the
   endpoint. `/products/product` (the `?id=` template page) is under the same prefix but has no
   digits at the end, so the worker should answer 404 for it and preview falls back to AEM ❓.
   Baseline before any config ✅ (2026-12-07): the worker answers **500** "Internal Server
   Error" for every path of this site (`/products/12`, `/products/product`), and 401 for an
   unauthenticated config request.
3. **Check the worker directly**, before the site uses it (public `GET`s). Only a **404** for
   paths it doesn't handle is safe: preview falls back to AEM on "not found", and a 500 for
   `/` would likely break the preview of every AEM page, so the overlay goes in only if this
   check passes:
   `https://json2html.adobeaem.workers.dev/mariodeda/eds-ue/main/products/12` → the rendered
   page; `…/products/product`, `…/products`, `…/` → 404.
   ✅ Config set by the site admin on 2026-12-07 (the worker answered `Config updated`; the
   token went in from the clipboard with `$(pbpaste)`, never on screen). Then:
   - `/products/12` → 200 `text/html`: the template filled in as expected (title, description,
     template meta, 3 pictures, 9 data rows). Mustache escapes `/` in the image URLs as
     `&#x2F;`, which any HTML parser decodes.
   - 404 for `/`, `/nav`, `/products`, `/fragments/product-page` ("Not found": outside
     `path`) and for `/products/product`, `/products/99999`, `/products/abc`,
     `/products/categories`, `/products/search`, `/products/12/x` ("Failed to fetch endpoint
     data: 404": inside `path`, but the regex finds no id, or DummyJSON has none). So
     `/products/categories`, a real DummyJSON endpoint, can't leak into a page.
4. ✅ **Overlay in the site config**, sent from the signed-in browser tab on 2026-12-07 (the
   source sent back unchanged, because a section `POST` replaces the section):
   ```
   POST /config/mariodeda/sites/eds-ue/content.json
   { "source": { "type": "markup", "suffix": ".html",
       "url": "https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main" },
     "overlay": { "type": "markup", "url": "https://json2html.adobeaem.workers.dev/mariodeda/eds-ue/main" } }
   ```
   Result: version 9. **`contentBusId` unchanged** (`602ae288a341…`), confirming that only the
   source URL makes the ID. The stored source is identical (key order aside). aem.page still
   answers 200 for `/`, `/products`, `/products/product`, `/fragments/product-page`; aem.live for
   `/` (the others were never published to Live and were 404 there before too).
   Rollback: `POST /config/mariodeda/sites/eds-ue.json?restoreVersion=8`.
5. ✅ **Preview `/products/12`** (`POST /preview/mariodeda/eds-ue/main/products/12`): 200,
   `sourceLocation` `markup:https://json2html.adobeaem.workers.dev/mariodeda/eds-ue/main/products/12`.
   The delivered HTML on aem.page has the title, description, `template` meta, the product rows
   and, added by EDS, a canonical (`/products/12`) and an `og:image`. DummyJSON's `.webp` images
   were copied to the media bus (`./media_….webp` with `srcset`, `loading="lazy"`,
   `width/height 1000`). In the browser: state `loaded`, the layout's back link and labels,
   price $2,499.99, rating, 4 detail rows, 3 thumbnails (160 px renditions), main image 750 px
   with `fetchpriority="high"` and it is the LCP element, **no request to dummyjson.com**, no
   console errors. Full screen loads the 2000 px rendition and gets 1000×1000: the media bus
   doesn't upscale past the original.
6. ✅ **Preview `/products/product` and `/`**: `sourceLocation` is the AEM source
   (`…/franklin.delivery/…/products/product.html`, `…/index.html`): the worker's 404 sends them
   back to AEM. `/products/product?id=7` on aem.page still fetches from the API, as before.

7. ✅ **All products:** ids 1–194 previewed (193 calls in 83 s, all from the worker); every
   `/products/{id}` answers 200 on aem.page. A plain loop of single previews with 3 in parallel
   met no rate limit at this size; for thousands of pages the admin API's bulk preview job
   (`POST /preview/{org}/{site}/{ref}/*` with a list of paths) is the tool.

8. ✅ **Card links:** Product List and Product Browser link to `/products/{id}`. The folder
   is one site-wide value: the `product-folder` column of the **Metadata sheet**
   (`/content/aem-eds-test/metadata`, row `/**`), delivered as `<meta name="product-folder">`
   on every page, the overlay's pages included (learning plan, module 6 step 2). The sheet
   and the worker's `path` are two halves of one decision: the sheet says where cards point,
   the overlay config says which paths the worker generates. Moving the products elsewhere
   means editing the sheet, POSTing a new worker config with the new `path`, and previewing
   the new URLs; the old ones keep answering until they are unpublished.

9. ✅ **Discoverability config** (2026-12-07): `sitemap.yaml` gets
   `origin: https://main--eds-ue--mariodeda.aem.live` (no production host yet, hence the
   `https://undefined/` URLs); `query.yaml` excludes `/nav`, `/footer`, `/fragments/**`,
   `/json2html/**` and the template `/products/product`; `headers.json` sets
   `x-robots-tag: noindex` on `/json2html/**` and `/fragments/**`. All three saved and read
   back; none is visible yet: index and sitemap change on the next publish to Live, and the
   header is masked by the hosts' own `noindex` (see "headers" above).

10. ✅ **Live** (2026-12-07, owner's go-ahead): the layout fragment, the Metadata sheet,
    `/products` and the 194 products published. The index picked up every product within
    seconds; rows indexed *before* the excludes (`/nav`, `/footer`) stay until removed with
    `DELETE /index/{org}/{site}/{ref}/{path}` (re-indexing an excluded path with `POST` is a
    no-op). Result: `query-index.json` and `sitemap.xml` list 196 URLs, all on
    `main--eds-ue--mariodeda.aem.live`.

11. ✅ **All products page** (2026-12-07, preview, then Live): `/all-products`, every product as a plain
    link in the server HTML, for crawlers that don't run JavaScript (the Product Browser draws
    its cards in the browser). A second worker rule; the whole worker config now lives in the
    repo as `json2html/_worker-config.json` (`_*` keeps it off the code bus, `.hlxignore`) and
    is sent with
    ```bash
    curl -sS -X POST https://json2html.adobeaem.workers.dev/config/mariodeda/eds-ue/main -H "Authorization: token $(pbpaste)" -H 'Content-Type: application/json' --data @json2html/_worker-config.json
    ```
    (token copied to the clipboard first, `pbcopy < /dev/null` after). The `POST` replaces
    the whole config: always send every rule. Answer: `Config updated`.
    - The URL is outside `/products/` on purpose: the worker matches `path` as a prefix and
      the docs don't say which rule wins when two match, so `/products/all` could have hit the
      product rule (its `\d+$` regex fails → 404). `/all-products` matches only its own rule.
    - Endpoint `https://dummyjson.com/products?limit=0&select=title&sortBy=title&order=asc`
      (194 × id and title, A to Z); no `regex`, no `{{id}}`, which the worker accepts ✅.
    - Template `json2html/product-index.html`: `<meta name="template"
      content="product-index">` and one `<ul>` of `<a href="/products/{{id}}">`; no `<title>`.
    - Authored around it: the layout `/fragments/product-index` (back link, `All products`
      h1, intro), merged by `scripts/template-layout.js` like the product pages' layout; the
      `<title>` and description come from the Metadata sheet row `/all-products` (new
      `title` and `description` columns). Empty cells in the `/**` row don't blank other
      pages' titles ✅.
    - Checked: worker direct `GET /all-products` 200 with 194 `<li>`, `/products/12` still
      200, `/products/product` and `/` 404 (AEM fallback kept); admin preview answered with
      `sourceLocation: markup:https://json2html…/all-products`; aem.page server HTML has the
      sheet's title and description, a canonical, 194 links, the template's comment stripped;
      in the browser the layout shows above the list (3 columns from 900 px), no errors.
    - `/products` got an authored link to it (a Text after the Product Browser, link typed as
      the public path `/all-products`, since the page doesn't exist in AEM), so the listing's
      server HTML now leads crawlers to every product.
    - Live (owner's go-ahead), in dependency order: `/fragments/product-index`,
      `/metadata.json`, `/all-products`, `/products` (all 200). On aem.live: title and
      description from the sheet, 194 links in the server HTML, `/products` links to it;
      index and sitemap 197 URLs (`/`, `/products`, `/all-products`, 194 products).
    - Browser cache: the first look on aem.live showed the list without layout or columns.
      The server was right; the browser reused `scripts.js` / `styles.css` cached on an
      earlier aem.live visit (`cache-control: max-age=7200`), from before the code push.
      Fetching them with `cache: 'reload'` fixed it. Returning visitors get new code up to
      2 hours late (see Gotchas).

- Later modules: an API key for CI (module 10), site tokens if a gated preview is wanted
  (module 9), a second site on the same repo to try repoless.

## 10. Gotchas

- **The config overrides the files at once.** A `PUT` with a typo in `content.source` breaks
  preview for the whole site. Roll back with `restoreVersion`.
- **Check before you migrate.** A site may already be in API mode without anyone noticing (this
  one was, from day one): `GET` the site config first.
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
- **`PUT` creates, `POST` replaces** a config file such as `content/query.yaml`: a `PUT` on an
  existing one answers `409 Config already exists`.
- **Index and sitemap settings act at the next indexing.** Excludes don't remove rows already
  indexed (`DELETE /index/…/{path}` does); the index is written on publish to Live.
- **The json2html config is one array, replaced whole** by each `POST`. Keep it in the repo
  (`json2html/_worker-config.json`) and send the file, never a hand-typed subset.
- **Browsers cache code for 2 hours.** `scripts.js`, `styles.css` and friends are served with
  `max-age=7200`: a visitor who loaded the site recently runs the old code for up to 2 hours
  after a push. Content that needs new code can look broken to them meanwhile; ship code
  first, content later, or keep new content working with old code. When testing, bypass the
  cache (DevTools "Disable cache", or `fetch(url, { cache: 'reload' })`).
- **A page and what it loads go Live together.** A generated product page loads its layout
  fragment; publishing one without the other leaves the Live page without its layout.

## 11. Outside the repository: what exists and where (2026-12-07)

The repository holds the code, the templates and the worker config file. Everything below lives
elsewhere and is not restored by a `git clone`; this is the list to check or rebuild from.

**Site config** (`https://admin.hlx.page/config/mariodeda/sites/eds-ue.json`, version 10;
read it signed in, versions and `restoreVersion` for history):

| Section | Value |
|---|---|
| `code` | GitHub `mariodeda/eds-ue` |
| `content.source` | `markup`, `https://author-p88352-e749866.adobeaemcloud.com/bin/franklin.delivery/mariodeda/eds-ue/main`, suffix `.html` |
| `content.overlay` | `markup`, `https://json2html.adobeaem.workers.dev/mariodeda/eds-ue/main` |
| `access.admin` | roles `admin` (the owner's Adobe ID) and `config_admin` (AEM technical account) |
| `public` | `{ "xwalk": { "multi-field": { "enabled": true } } }`, served at `/config.json` |
| `sidekick` | `project: "AEM XWalk Boilerplate"`, `editUrlLabel: "AEM Editor"`, `editUrlPattern: "{{contentSourceUrl}}{{pathname}}?cmd=open"` |
| `headers` | `x-robots-tag: noindex` on `/fragments/**` and `/json2html/**` |
| `content/query.yaml` | index `pages`: include `/**`; exclude `/**.json`, `/nav`, `/footer`, `/fragments/**`, `/json2html/**`, `/products/product`; target `/query-index.json`; properties `lastModified`, `robots`, `title`, `description`, `image`, `template` (since 2026-12-10). Index `products`: include `/products/**`; exclude `/products`, `/products/product`, `/products/**.json`; target `/products/query-index.json`; properties `title`, `description`, `image`, `category`, `brand`, `price` (since 2026-12-10). Repo copy: `config/_query.yaml`; how to change it: [Query index reference](query-index.md), section 7 |
| `content/sitemap.yaml` | `default`: origin `https://main--eds-ue--mariodeda.aem.live`, source `/query-index.json`, destination `/sitemap.xml`, `lastmod: YYYY-MM-DD` |
| not set | `cdn` (no production host), `robots.txt`, `public.paths` (AEM's default mapping `/content/aem-eds-test/` → `/` applies), `metadata` (default `/metadata.json`) |

**json2html worker** (`https://json2html.adobeaem.workers.dev/config/mariodeda/eds-ue/main`):
exactly `json2html/_worker-config.json` (rules `/products/` and `/all-products`). Writing needs
the owner's admin token; reading isn't possible anonymously, so the file is the record.

**AEM author content** (`/content/aem-eds-test`, site `aem-eds-test`) made for module 6:

| Page | What it holds | Edited in |
|---|---|---|
| `/products` | Product Browser (page size, Detail page `…/products/product`, all labels) + Text link "All products, A to Z" → `/all-products` | Universal Editor |
| `/products/product` | Product Detail template page (`?id=`), Page template "Product Page" | Universal Editor |
| `/fragments/product-page` | layout of every product page: back link "← All products" + Product Detail labels + "Related products" h2 and Index List (Products, same category, 3; module 7) | Universal Editor |
| `/fragments/product-index` | layout of `/all-products`: "← Product browser" link, `All products` h1, intro | Universal Editor |
| `/metadata` | Metadata sheet, columns `url`, `product-folder`, `title`, `description`, `sign-in-page`, `robots`, `search-page`; rows `/**` → `product-folder` `/products`, `sign-in-page` `/login` (module 8), `search-page` `/products` (2026-12-13); `/all-products` → title "All products", description "Every product in the catalog, A to Z, each linked to its own page."; `/login` → `robots` `noindex` (module 8) | Sites console (spreadsheet) |
| `/login` | `Sign in` h1 and the Sign In block, every field empty (module 8) | Universal Editor |
| `/nav` | brand: Button "eds-ue" → `/content/aem-eds-test/index` (renders `/`); sections: list "Products" → `/products`, "All products" → `/all-products` (2026-12-13, replacing the boilerplate's Examples / Getting Started / Documentation); tools: search icon (opens the site search when the sheet sets `search-page`), then a Button "Sign in" → `/content/aem-eds-test/login` (module 8) | Universal Editor (the list's `text` written directly) |

**Published state:**

| | Preview (aem.page) | Live (aem.live) |
|---|---|---|
| `/`, `/nav`, `/footer` | ✅ (`/` with every test component, Index List included; `/nav` with the Sign in link 2026-12-12 and real page links 2026-12-13) | ✅ (`/` kept on the 7 December version on purpose; `/nav`, `/footer` removed from the index only) |
| `/products` | ✅ with the all-products link | ✅ with the all-products link |
| `/products/product` | ✅ | ✗ (on purpose) |
| `/products/1` … `/products/194` | ✅ (from the worker) | ✅ |
| `/all-products` | ✅ (from the worker) | ✅ |
| `/fragments/product-page` | ✅ | ✅ (with Related products, 2026-12-10) |
| `/fragments/product-index` | ✅ | ✅ |
| `/metadata.json` | ✅ with the `/all-products` row, `sign-in-page` and the `/login` row (2026-12-12), `search-page` (2026-12-13) | ✅ with the `/all-products` row only |
| `/login` | ✅ (2026-12-12) | ✗ |

Index and sitemap on Live: 197 URLs, `/`, `/products`, `/all-products` and the 194 products.
Products index (`/products/query-index.json`): the 194 products (module 7).

Generated pages don't change when DummyJSON does: re-preview (and re-publish) them, one
`POST /preview/…/{path}` each, or the bulk job for many.
