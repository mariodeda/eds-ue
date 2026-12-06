/*
 * Prints a Markdown doc to an A4 PDF next to it: docs/<name>.md → docs/<name>.pdf.
 * Run with `npm run build:pdf` (the cheatsheet) or `npm run build:pdf -- docs/<name>.md`.
 *
 * Markdown → HTML with marked (GitHub-flavoured, GitHub-style heading ids so links inside
 * the doc keep working), then the HTML is printed by a local Chrome or Edge in headless
 * mode. Set CHROME_PATH to use another Chromium-based browser.
 * Links to other docs (foo.md) point to GitHub, since only the PDF travels.
 */
/* eslint-env node */
/* eslint-disable import/no-extraneous-dependencies, no-console */
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
  basename, dirname, join, relative, resolve,
} from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';

const REPO = 'https://github.com/mariodeda/eds-ue/blob/main/';
const DEFAULT_DOC = 'docs/content-modeling-cheatsheet.md';

const CSS = `
@page { size: A4; margin: 13mm 14mm; }
* { box-sizing: border-box; }
body { font: 10.2pt/1.5 "Segoe UI", "Noto Sans", -apple-system, Helvetica, Arial, sans-serif; color: #1f2328; margin: 0; }
.doc-meta { font-size: 8.5pt; color: #59636e; padding-bottom: 5pt; border-bottom: 2.5pt solid #17296b; margin-bottom: 8pt; }
h1 { font-size: 21pt; line-height: 1.2; color: #17296b; margin: 0 0 6pt; }
h2 { font-size: 13.5pt; color: #fff; background: #17296b; padding: 5pt 9pt; border-radius: 3pt; margin: 16pt 0 8pt; break-after: avoid; }
h3 { font-size: 11.5pt; color: #17296b; margin: 12pt 0 6pt; padding-bottom: 3pt; border-bottom: 1px solid #cfd6e6; break-after: avoid; }
p, ul, ol { margin: 0 0 6pt; }
ul, ol { padding-left: 17pt; }
li { margin: 2pt 0; }
a { color: #0b5cd5; text-decoration: none; }
hr { display: none; }
code { font: 8.8pt/1.45 Consolas, ui-monospace, Menlo, monospace; color: #8a1538; background: #f2f3f6; padding: 0.5pt 2.5pt; border-radius: 3px; }
pre { background: #f5f6fa; border: 1px solid #dfe3ec; border-left: 4px solid #17296b; border-radius: 3px; padding: 7pt 10pt; white-space: pre-wrap; word-break: break-word; break-inside: avoid; margin: 0 0 8pt; }
pre code { color: #1f2328; background: none; padding: 0; font-size: 8.4pt; }
blockquote { margin: 0 0 8pt; padding: 6pt 12pt; background: #fdf6e3; border-left: 4px solid #d4a017; border-radius: 0 3px 3px 0; }
blockquote p { margin: 0; }
table { border-collapse: collapse; width: 100%; margin: 0 0 8pt; font-size: 9pt; }
th, td { border: 1px solid #d3d8e3; padding: 4pt 6pt; vertical-align: top; text-align: left; }
th { background: #e9edf7; color: #17296b; }
tr { break-inside: avoid; }
td code, th code { font-size: 8.3pt; word-break: break-word; }
input[type=checkbox] { margin: 0 4pt 0 -15pt; vertical-align: -1pt; }
li:has(> input[type=checkbox]) { list-style: none; }
`;

/** The first Chrome or Edge found on this machine, or CHROME_PATH. */
function findBrowser() {
  const { env, platform } = process;
  const candidates = {
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ],
    win32: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA]
      .filter(Boolean)
      .flatMap((base) => [
        join(base, 'Google/Chrome/Application/chrome.exe'),
        join(base, 'Microsoft/Edge/Application/msedge.exe'),
      ]),
    linux: [
      '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    ],
  }[platform] || [];
  return [env.CHROME_PATH, ...candidates].find((path) => path && existsSync(path));
}

/** GitHub's heading ids: lowercase, punctuation and emoji dropped, spaces to dashes. */
function slugger() {
  const seen = new Map();
  return (html) => {
    const text = html.replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
    const base = text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  };
}

function toHtml(markdown, docPath) {
  const title = (markdown.match(/^# (.+)$/m) || [])[1] || basename(docPath);
  const slug = slugger();
  const docDir = dirname(docPath).replace(/\\/g, '/');
  const body = marked.parse(markdown, { gfm: true })
    .replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (match, level, inner) => `<h${level} id="${slug(inner)}">${inner}</h${level}>`)
    .replace(/href="(?!https?:|#|mailto:)([^"#]+\.md)(#[^"]*)?"/g, (match, file, hash = '') => `href="${REPO}${docDir}/${file}${hash}"`);
  const date = new Date().toISOString().slice(0, 10);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>${title.replace(/:.*/, '')}</title><style>${CSS}</style></head>
<body><div class="doc-meta">eds-ue · ${docPath.replace(/\\/g, '/')} · generated ${date}</div>${body}</body></html>`;
}

const browser = findBrowser();
if (!browser) {
  console.error('No Chrome or Edge found. Set CHROME_PATH to a Chromium-based browser.');
  process.exit(1);
}

const docs = process.argv.slice(2);
(docs.length ? docs : [DEFAULT_DOC]).forEach((doc) => {
  const input = resolve(doc);
  const docPath = relative(process.cwd(), input);
  const output = input.replace(/\.md$/, '.pdf');
  const work = mkdtempSync(join(tmpdir(), 'build-pdf-'));
  try {
    const html = join(work, 'doc.html');
    writeFileSync(html, toHtml(readFileSync(input, 'utf8'), docPath));
    const result = spawnSync(browser, [
      '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${join(work, 'profile')}`, '--no-pdf-header-footer',
      `--print-to-pdf=${output}`, pathToFileURL(html).href,
    ], { encoding: 'utf8', timeout: 120000 });
    if (result.status !== 0 || !existsSync(output)) {
      throw new Error(result.error?.message || result.stderr || `exit code ${result.status}`);
    }
    console.log(`${docPath} → ${relative(process.cwd(), output)}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
