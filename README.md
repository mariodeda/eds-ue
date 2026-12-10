# eds-ue

A practice site for AEM Edge Delivery Services with Universal Editor (xwalk) authoring, built
on the [aem-boilerplate-xwalk](https://github.com/adobe-rnd/aem-boilerplate-xwalk) and worked
through as a learning plan.

- **Set up and run it locally:** [docs/local-setup.md](docs/local-setup.md)
- **Learning plan and findings:** [docs/learning-plan.md](docs/learning-plan.md)
- **Content modeling cheatsheet:** [docs/content-modeling-cheatsheet.md](docs/content-modeling-cheatsheet.md) ([PDF](docs/content-modeling-cheatsheet.pdf), snapshot of 2026-12-06: the Markdown is current; rebuild with `npm run build:pdf`)
- **Universal Editor reference** (verified editor behaviour, reusable on other EDS + UE projects): [docs/universal-editor-reference.md](docs/universal-editor-reference.md)
- **Configuration service reference** (what it adds over `fstab.yaml`, Admin API, this site's migration plan): [docs/configuration-service.md](docs/configuration-service.md)
- **Query index reference** (what an index is, what it allows, configuring and reading it, limits): [docs/query-index.md](docs/query-index.md)
- **Authentication reference** (how sign-in works on EDS, what EDS rules out, token storage, gated pages, diagrams): [docs/authentication.md](docs/authentication.md)

## Environments
- Preview: https://main--eds-ue--mariodeda.aem.page/
- Live: https://main--eds-ue--mariodeda.aem.live/

## Documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on [www.aem.live](https://www.aem.live/docs/), more specifically:
1. [AEM Authoring](https://www.aem.live/docs/aem-authoring)
2. [Universal Editor Tutorial](https://www.aem.live/developer/ue-tutorial)
3. [Component Model Definitions](https://www.aem.live/developer/component-model-definitions)
4. [Authoring Path Mapping](https://www.aem.live/developer/authoring-path-mapping)

## Prerequisites

- nodejs 20 or newer
- AEM Cloud Service release 2026.4 or newer

## Installation

```sh
npm i
npm install -g @adobe/aem-cli
```

## Local development

```sh
aem up --no-open --forward-browser-logs
```

Opens nothing, serves `http://localhost:3000`. Full details, the Universal Editor workflow and
troubleshooting: [docs/local-setup.md](docs/local-setup.md).

## Linting

```sh
npm run lint
```
