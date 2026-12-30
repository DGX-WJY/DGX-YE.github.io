// scripts/validate-site.mjs
// 站点契约校验：
// - 文章/工具模块与手写页面数据
// - 生成物（articles.json / tools.json / feed.xml / sitemap.xml）一致性
// - 页面清单、注入区域、资源版本与本地链接
// - JS 行为约束、CSS 约束、资源清单与 package.json
// 收集全部错误后统一输出 ERROR 行并以 exitCode=1 退出；全部通过时打印一行摘要。

import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSET_VERSION,
  HEADER_ICON,
  PAGES,
  SITEMAP_ROUTES,
  SITE_URL,
  injectRegions
} from './pages.mjs';
import {
  BACKGROUND_FILES,
  IMAGE_MAX_BYTES,
  articleUrl,
  latestUpdate,
  loadArticles,
  loadPageData,
  loadTools,
  toIndexEntry,
  toToolEntry
} from './lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const fail = (message) => {
  errors.push(message);
};

const ALLOWED_BREAKPOINTS = new Set([1024, 760, 480]);
const EXPECTED_HEADER_ICON = '/assets/brand/Yehack.svg';
const LEGACY_SITE_ARTICLE_RE = /https:\/\/www\.yehack\.com\/articles\/[a-z0-9-]+\//;
const MALFORMED_ATTR = /\b(?:class|href|src|rel|id|aria-[a-z-]+|data-[a-z-]+)\("/;
const MARKERS = [
  ['<!-- SITE_HEAD_START -->', '<!-- SITE_HEAD_END -->'],
  ['<!-- SITE_HEADER_START -->', '<!-- SITE_HEADER_END -->'],
  ['<!-- SITE_FOOTER_START -->', '<!-- SITE_FOOTER_END -->']
];
const REQUIRED_JS_FILES = [
  'site.js', 'pet.js', 'utils.js', 'reader.js', 'articles.js',
  'home.js', 'about.js', 'catalog.js', 'toolbox.js'
];
const KNOWN_TOOL_SLUGS = ['json-formatter', 'base64-codec', 'color-converter'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonEmptyStringArray(value) {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isHttpsUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || /\s/.test(value)) return false;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return parsed.protocol === 'https:' && parsed.hostname.length > 0;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a).sort();
    const bKeys = Object.keys(b).sort();
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key, index) => key === bKeys[index] && deepEqual(a[key], b[key]));
  }
  return false;
}

async function statSafe(absolutePath) {
  try {
    return await stat(absolutePath);
  } catch {
    return null;
  }
}

async function isFile(absolutePath) {
  const info = await statSafe(absolutePath);
  return Boolean(info && info.isFile());
}

async function readText(relativePath, label = relativePath) {
  try {
    return await readFile(resolve(root, relativePath), 'utf8');
  } catch (error) {
    fail(`${label}: could not read file (${error.code || error.message})`);
    return null;
  }
}

async function loadJsonFile(relativePath) {
  let text;
  try {
    text = await readFile(resolve(root, relativePath), 'utf8');
  } catch (error) {
    fail(`${relativePath}: could not read file (${error.code || error.message})`);
    return { ok: false, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    fail(`${relativePath}: invalid JSON (${error.message})`);
    return { ok: false, value: null };
  }
}

function countOccurrences(text, needle) {
  let count = 0;
  let index = 0;
  while ((index = text.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length;
  }
  return count;
}

function extractRegion(html, startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start + startMarker.length) return null;
  return html.slice(start + startMarker.length, end);
}

function toPosixRelative(absolutePath) {
  const rel = absolutePath.slice(root.length + 1);
  return rel.split(sep).join('/');
}

async function findHtmlFiles(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) found.push(...await findHtmlFiles(absolutePath));
    else if (entry.isFile() && entry.name.endsWith('.html')) found.push(absolutePath);
  }
  return found;
}

function resolveRootReference(raw, { directoryIndex = true } = {}) {
  const withoutQuery = raw.split(/[?#]/, 1)[0];
  if (!withoutQuery) return { error: `empty path in ${raw}` };
  let decoded;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return { error: `invalid URL encoding in ${raw}` };
  }
  let relativePath = decoded.slice(1);
  if (directoryIndex) {
    if (relativePath === '') relativePath = 'index.html';
    else if (relativePath.endsWith('/')) relativePath += 'index.html';
  }
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    return { error: `path escapes the site root: ${raw}` };
  }
  return { target };
}

async function checkRootRelativeReference(file, raw) {
  const result = resolveRootReference(raw);
  if (result.error) {
    fail(`${file}: invalid local reference ${raw} (${result.error})`);
    return;
  }
  if (!(await isFile(result.target))) {
    fail(`${file}: references missing local file ${raw}`);
  }
}

async function checkVersionedAsset(file, kind, value) {
  const [pathname, rest = ''] = value.split('?');
  const query = rest.split('#')[0];
  const version = new URLSearchParams(query).get('v');
  if (version !== ASSET_VERSION) {
    const detail = version === null ? 'missing ?v=' : `found ?v=${version}`;
    fail(`${file}: ${kind} ${value} must use ?v=${ASSET_VERSION} (${detail})`);
  }
  const pathResult = resolveRootReference(pathname, { directoryIndex: false });
  if (pathResult.error) {
    fail(`${file}: ${kind} ${value} has an invalid path (${pathResult.error})`);
    return;
  }
  if (!(await isFile(pathResult.target))) {
    fail(`${file}: ${kind} references missing file ${pathname}`);
  }
}

function validateIntro(intro, label) {
  if (!isPlainObject(intro)) {
    fail(`${label}: intro must be an object`);
    return;
  }
  if (!isNonEmptyString(intro.eyebrow)) fail(`${label}: intro.eyebrow must be a non-empty string`);
  const titleLines = intro.titleLines;
  if (!Array.isArray(titleLines) || titleLines.length < 1 || titleLines.length > 2) {
    fail(`${label}: intro.titleLines must be an array of 1-2 non-empty strings`);
  } else if (!titleLines.every(isNonEmptyString)) {
    fail(`${label}: intro.titleLines must contain only non-empty strings`);
  }
  if (typeof intro.intro !== 'string') fail(`${label}: intro.intro must be a string`);
}

function validateLink(link, label) {
  if (!isPlainObject(link)) {
    fail(`${label}: must be an object with label and href`);
    return;
  }
  if (!isNonEmptyString(link.label)) fail(`${label}.label must be a non-empty string`);
  if (!isNonEmptyString(link.href)) fail(`${label}.href must be a non-empty string`);
}

function requireNonEmptyString(data, field, label) {
  if (!isNonEmptyString(data[field])) fail(`${label}: ${field} must be a non-empty string`);
}

function requireNeedles(file, html, needles) {
  for (const needle of needles) {
    if (!html.includes(needle)) fail(`${file}: missing required ${needle}`);
  }
}

function forbidNeedles(file, html, needles) {
  for (const needle of needles) {
    if (html.includes(needle)) fail(`${file}: must not contain ${needle}`);
  }
}

const pageDataCache = new Map();
async function getPageData(relativePath) {
  if (!pageDataCache.has(relativePath)) {
    const result = await loadPageData(root, relativePath);
    if (result.error) fail(result.error);
    pageDataCache.set(relativePath, result.data);
  }
  return pageDataCache.get(relativePath);
}

// ---------------------------------------------------------------------------
// A. Article modules & article page data
// ---------------------------------------------------------------------------
const { articles, errors: articleErrors } = await loadArticles(root);
for (const message of articleErrors) fail(message);

try {
  const articleHtmlFiles = await findHtmlFiles(resolve(root, 'articles'));
  for (const absolutePath of articleHtmlFiles) {
    const relativePath = toPosixRelative(absolutePath);
    if (relativePath !== 'articles/index.html') {
      fail(`${relativePath}: unexpected HTML file under articles/ (articles are rendered by /article/?slug=<slug>)`);
    }
  }
} catch (error) {
  fail(`articles/: could not scan for HTML files (${error.code || error.message})`);
}

for (const article of articles) {
  if (!article.cover) continue;
  const coverRelative = decodeURIComponent(article.cover).replace(/^\/+/, '');
  const coverAbs = resolve(root, coverRelative);
  const coverName = basename(coverAbs);
  const coverExt = extname(coverName);
  const coverStem = coverName.slice(0, coverName.length - coverExt.length);
  const thumbName = coverName.toLowerCase() === 'cover.webp' ? 'cover-480.webp' : `${coverStem}-480.webp`;
  const thumbAbs = resolve(dirname(coverAbs), thumbName);
  // The 480px cover thumbnail is optional; when present it must be non-empty and within the image size limit.
  if (!(await isFile(thumbAbs))) continue;
  const thumbRelative = `${dirname(coverRelative).split(sep).join('/')}/${thumbName}`.replace(/^\.\//, '');
  let thumbInfo;
  try {
    thumbInfo = await stat(thumbAbs);
  } catch {
    fail(`article ${article.slug}: could not read 480px cover thumbnail ${thumbRelative}`);
    continue;
  }
  if (thumbInfo.size === 0) {
    fail(`article ${article.slug}: 480px cover thumbnail ${thumbRelative} is empty`);
  } else if (thumbInfo.size > IMAGE_MAX_BYTES) {
    fail(`article ${article.slug}: 480px cover thumbnail ${thumbRelative} size ${thumbInfo.size} bytes exceeds the ${IMAGE_MAX_BYTES} byte limit`);
  }
}

{
  const label = 'articles/data/page.js';
  const articlesPageData = await getPageData(label);
  if (articlesPageData) {
    validateIntro(articlesPageData.intro, label);
    requireNonEmptyString(articlesPageData, 'searchPlaceholder', label);
  }
}

// ---------------------------------------------------------------------------
// B. Tool modules & tools page data
// ---------------------------------------------------------------------------
const { tools, errors: toolErrors } = await loadTools(root);
for (const message of toolErrors) fail(message);
if (tools.length === 0) fail('tools/: no valid tool modules found (expected at least one)');

const expectedToolEntries = tools.map(toToolEntry);
const toolsJsonResult = await loadJsonFile('tools/data/tools.json');
if (toolsJsonResult.ok) {
  const toolsJson = toolsJsonResult.value;
  if (!isPlainObject(toolsJson) || !Array.isArray(toolsJson.tools)) {
    fail('tools/data/tools.json: must contain a tools array');
  } else {
    if (toolsJson.tools.length !== expectedToolEntries.length) {
      fail(`tools/data/tools.json: has ${toolsJson.tools.length} entries but ${expectedToolEntries.length} tools were found; run npm run build`);
    }
    expectedToolEntries.forEach((expected, index) => {
      const actual = toolsJson.tools[index];
      if (!deepEqual(actual, expected)) {
        fail(`tools/data/tools.json: entry #${index} (${expected.slug}) is stale or malformed (metadata must match toToolEntry without mount/order); run npm run build`);
      }
    });
  }
}

try {
  const toolEntries = await readdir(resolve(root, 'tools'), { withFileTypes: true });
  for (const entry of toolEntries) {
    if (!entry.isDirectory() || entry.name === 'data') continue;
    const relativePath = `tools/${entry.name}/tool.js`;
    let source;
    try {
      source = await readFile(resolve(root, relativePath), 'utf8');
    } catch {
      continue; // loadTools 已经报告缺失的 tool.js
    }
    if (source.includes('innerHTML')) fail(`${relativePath}: must not use innerHTML`);
  }
} catch (error) {
  fail(`tools/: could not scan tool modules (${error.code || error.message})`);
}

{
  const label = 'tools/data/page.js';
  const toolsPageData = await getPageData(label);
  if (toolsPageData) {
    validateIntro(toolsPageData.intro, label);
    for (const field of ['searchPlaceholder', 'filterAllLabel', 'loadingText', 'workspaceLoadingText']) {
      requireNonEmptyString(toolsPageData, field, label);
    }
  }
}

// ---------------------------------------------------------------------------
// C. Page data & legacy path removal
// ---------------------------------------------------------------------------
for (const [relativePath, reason] of [
  ['data', 'legacy root data/ directory must not exist'],
  ['article.html', 'legacy /article.html must not exist'],
  ['scripts/build-articles.mjs', 'legacy scripts/build-articles.mjs must not exist']
]) {
  const info = await statSafe(resolve(root, relativePath));
  if (info) fail(`${relativePath}: ${reason}`);
}

{
  const label = 'about/data/page.js';
  const aboutPageData = await getPageData(label);
  if (aboutPageData) {
    validateIntro(aboutPageData.intro, label);

    const copy = aboutPageData.copy;
    if (!isPlainObject(copy)) {
      fail(`${label}: copy must be an object`);
    } else {
      if (!isNonEmptyString(copy.eyebrow)) fail(`${label}: copy.eyebrow must be a non-empty string`);
      if (!isNonEmptyStringArray(copy.titleLines)) {
        fail(`${label}: copy.titleLines must be a non-empty array of non-empty strings`);
      }
      if (!isNonEmptyStringArray(copy.paragraphs)) {
        fail(`${label}: copy.paragraphs must be a non-empty array of non-empty strings`);
      }
      validateLink(copy.action, `${label}: copy.action`);
    }

    const aside = aboutPageData.aside;
    if (!isPlainObject(aside)) {
      fail(`${label}: aside must be an object`);
    } else {
      const image = aside.image;
      if (!isPlainObject(image)) {
        fail(`${label}: aside.image must be an object`);
      } else {
        if (!isNonEmptyString(image.src)) fail(`${label}: aside.image.src must be a non-empty string`);
        if (typeof image.alt !== 'string') fail(`${label}: aside.image.alt must be a string`);
        if (typeof image.width !== 'number' || !Number.isFinite(image.width) || image.width <= 0) {
          fail(`${label}: aside.image.width must be a positive number`);
        }
        if (typeof image.height !== 'number' || !Number.isFinite(image.height) || image.height <= 0) {
          fail(`${label}: aside.image.height must be a positive number`);
        }
        if (isNonEmptyString(image.src) && image.src.startsWith('/') && !image.src.startsWith('//')) {
          const imageResult = resolveRootReference(image.src, { directoryIndex: false });
          if (imageResult.error) {
            fail(`${label}: aside.image.src is invalid (${imageResult.error})`);
          } else {
            const info = await statSafe(imageResult.target);
            if (!info || !info.isFile() || info.size === 0) {
              fail(`${label}: aside.image.src must resolve to an existing non-empty file (${image.src})`);
            }
          }
        }
      }
      if (!isNonEmptyString(aside.eyebrow)) fail(`${label}: aside.eyebrow must be a non-empty string`);
      if (!isNonEmptyStringArray(aside.items)) {
        fail(`${label}: aside.items must be a non-empty array of non-empty strings`);
      }
      validateLink(aside.link, `${label}: aside.link`);
    }

    const contact = aboutPageData.contact;
    if (!isPlainObject(contact)) {
      fail(`${label}: contact must be an object`);
    } else {
      for (const field of ['eyebrow', 'title', 'text']) {
        if (!isNonEmptyString(contact[field])) fail(`${label}: contact.${field} must be a non-empty string`);
      }
      validateLink(contact.link, `${label}: contact.link`);
    }
  }
}

{
  const label = 'games/data/page.js';
  const gamesPageData = await getPageData(label);
  if (gamesPageData) {
    validateIntro(gamesPageData.intro, label);
    for (const field of ['searchPlaceholder', 'filterAllLabel', 'loadingText']) {
      requireNonEmptyString(gamesPageData, field, label);
    }
    const note = gamesPageData.note;
    if (!isPlainObject(note)) {
      fail(`${label}: note must be an object`);
    } else {
      if (!isNonEmptyString(note.symbol)) fail(`${label}: note.symbol must be a non-empty string`);
      if (!isNonEmptyString(note.text)) fail(`${label}: note.text must be a non-empty string`);
      validateLink(note.link, `${label}: note.link`);
    }
  }
}

const gamesJsonResult = await loadJsonFile('games/data/games.json');
if (gamesJsonResult.ok) {
  const gamesJson = gamesJsonResult.value;
  if (!Array.isArray(gamesJson) || gamesJson.length === 0) {
    fail('games/data/games.json: must be a non-empty JSON array');
  } else {
    gamesJson.forEach((game, index) => {
      const where = `games/data/games.json: entry #${index}`;
      if (!isPlainObject(game)) {
        fail(`${where} must be an object`);
        return;
      }
      for (const field of ['title', 'platform', 'description', 'url', 'cover']) {
        if (!isNonEmptyString(game[field])) fail(`${where}: ${field} must be a non-empty string`);
      }
      if (!isHttpsUrl(game.cover)) fail(`${where}: cover must be a valid https image URL`);
      if (!isNonEmptyStringArray(game.tags)) {
        fail(`${where}: tags must be a non-empty array of non-empty strings`);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// D. Generated artifact consistency
// ---------------------------------------------------------------------------
const articlesJsonResult = await loadJsonFile('articles/data/articles.json');
if (articlesJsonResult.ok) {
  const indexData = articlesJsonResult.value;
  const expectedEntries = articles.map(toIndexEntry);
  const expectedUpdatedAt = latestUpdate(articles);
  if (!isPlainObject(indexData) || !Array.isArray(indexData.articles)) {
    fail('articles/data/articles.json: must contain a string updatedAt and an articles array');
  } else {
    if (typeof indexData.updatedAt !== 'string' || indexData.updatedAt !== expectedUpdatedAt) {
      fail(`articles/data/articles.json: updatedAt is stale (expected "${expectedUpdatedAt}"); run npm run build`);
    }
    if (indexData.articles.length !== expectedEntries.length) {
      fail(`articles/data/articles.json: has ${indexData.articles.length} entries but ${expectedEntries.length} articles were found; run npm run build`);
    }
    indexData.articles.forEach((entry, index) => {
      if (!isPlainObject(entry)) {
        fail(`articles/data/articles.json: entry #${index} must be an object`);
        return;
      }
      if ('content' in entry) {
        fail(`articles/data/articles.json: entry ${entry.slug || `#${index}`} must not include content`);
      }
    });
    expectedEntries.forEach((expected, index) => {
      const actual = indexData.articles[index];
      if (isPlainObject(actual) && !deepEqual(actual, expected)) {
        fail(`articles/data/articles.json: entry for ${expected.slug} is stale or malformed; run npm run build`);
      }
    });
    const knownSlugs = new Set(expectedEntries.map((entry) => entry.slug));
    for (const entry of indexData.articles) {
      if (isPlainObject(entry) && typeof entry.slug === 'string' && !knownSlugs.has(entry.slug)) {
        fail(`articles/data/articles.json: contains slug not found in source (${entry.slug}); run npm run build`);
      }
    }
  }
}

const feedXml = await readText('feed.xml');
if (feedXml !== null) {
  const items = feedXml.match(/<item>[\s\S]*?<\/item>/g) || [];
  if (items.length !== articles.length) {
    fail(`feed.xml: expected ${articles.length} <item> entries, found ${items.length}; run npm run build`);
  }
  const expectedUrls = articles.map((article) => articleUrl(article.slug));
  const guids = [];
  const links = [];
  items.forEach((item, index) => {
    const itemGuids = [...item.matchAll(/<guid>([\s\S]*?)<\/guid>/g)].map((match) => match[1].trim());
    const itemLinks = [...item.matchAll(/<link>([\s\S]*?)<\/link>/g)].map((match) => match[1].trim());
    if (itemGuids.length !== 1) {
      fail(`feed.xml: <item> #${index + 1} must contain exactly one <guid> (found ${itemGuids.length}); run npm run build`);
    }
    if (itemLinks.length !== 1) {
      fail(`feed.xml: <item> #${index + 1} must contain exactly one <link> (found ${itemLinks.length}); run npm run build`);
    }
    guids.push(...itemGuids);
    links.push(...itemLinks);
  });
  const countMultiplicity = (values) => {
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    return counts;
  };
  const compareFeedUrls = (tag, actualValues) => {
    const expectedCounts = countMultiplicity(expectedUrls);
    const actualCounts = countMultiplicity(actualValues);
    const urls = new Set([...expectedCounts.keys(), ...actualCounts.keys()]);
    for (const url of urls) {
      const expectedCount = expectedCounts.get(url) || 0;
      const actualCount = actualCounts.get(url) || 0;
      if (expectedCount === actualCount) continue;
      const detail = expectedCount === 0
        ? 'unexpected URL'
        : actualCount === 0
          ? 'missing URL'
          : actualCount > expectedCount
            ? 'duplicate URL'
            : 'missing occurrences';
      fail(`feed.xml: <${tag}> mismatch for ${url}: expected ${expectedCount}, found ${actualCount} (${detail}); run npm run build`);
    }
  };
  compareFeedUrls('guid', guids);
  compareFeedUrls('link', links);
  for (const [tag, urls] of [['link', links], ['guid', guids]]) {
    for (const url of urls) {
      if (url.includes('/article.html')) {
        fail(`feed.xml: <${tag}> contains legacy ${SITE_URL}/article.html URL (${url}); run npm run build`);
      }
      if (LEGACY_SITE_ARTICLE_RE.test(url)) {
        fail(`feed.xml: <${tag}> contains legacy ${SITE_URL}/articles/<slug>/ URL (${url}); run npm run build`);
      }
    }
  }
}

const sitemapXml = await readText('sitemap.xml');
if (sitemapXml !== null) {
  const locs = [...sitemapXml.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map((match) => match[1].trim());
  const requiredLocs = [
    ...SITEMAP_ROUTES.map((route) => `${SITE_URL}${route}`),
    ...articles.map((article) => articleUrl(article.slug))
  ];
  for (const loc of requiredLocs) {
    if (!locs.includes(loc)) fail(`sitemap.xml: missing <loc>${loc}</loc>`);
  }
  if (locs.length !== SITEMAP_ROUTES.length + articles.length) {
    fail(`sitemap.xml: expected ${SITEMAP_ROUTES.length + articles.length} <loc> entries, found ${locs.length}; run npm run build`);
  }
  for (const loc of locs) {
    if (loc.includes('/article.html')) fail(`sitemap.xml: contains legacy article.html URL ${loc}`);
    if (LEGACY_SITE_ARTICLE_RE.test(loc)) fail(`sitemap.xml: contains legacy article URL ${loc}`);
  }
}

// ---------------------------------------------------------------------------
// E. Pages & manifest consistency
// ---------------------------------------------------------------------------
const pageHtml = new Map();
for (const page of PAGES) {
  try {
    pageHtml.set(page.file, await readFile(resolve(root, page.file), 'utf8'));
  } catch {
    fail(`${page.file}: missing HTML page`);
  }
}

if (HEADER_ICON !== EXPECTED_HEADER_ICON) {
  fail(`scripts/pages.mjs: HEADER_ICON must be "${EXPECTED_HEADER_ICON}" (got ${JSON.stringify(HEADER_ICON)})`);
}

for (const page of PAGES) {
  const html = pageHtml.get(page.file);
  if (html === undefined) continue;
  const file = page.file;

  const malformed = html.match(MALFORMED_ATTR);
  if (malformed) fail(`${file}: malformed attribute syntax "${malformed[0]}"`);

  // Injection markers exist exactly once each
  let markersOk = true;
  for (const [startMarker, endMarker] of MARKERS) {
    const startCount = countOccurrences(html, startMarker);
    const endCount = countOccurrences(html, endMarker);
    if (startCount !== 1) {
      fail(`${file}: marker ${startMarker} must appear exactly once (found ${startCount})`);
      markersOk = false;
    }
    if (endCount !== 1) {
      fail(`${file}: marker ${endMarker} must appear exactly once (found ${endCount})`);
      markersOk = false;
    }
  }

  // Anti-drift: current file must be the fixed point of injectRegions(fileText, page)
  if (markersOk) {
    try {
      const injected = injectRegions(html, page);
      if (injected !== html) {
        fail(`${file}: injection regions are out of sync with scripts/pages.mjs (or the page was not built); run npm run build`);
      }
    } catch (error) {
      fail(`${file}: injectRegions failed (${error.message})`);
    }
  }

  // <body ... data-page="...">
  const bodyMatch = html.match(/<body\b[^>]*>/i);
  if (!bodyMatch) {
    fail(`${file}: missing <body> element`);
  } else {
    const dataPageMatch = bodyMatch[0].match(/\bdata-page="([^"]*)"/);
    if (!dataPageMatch) {
      fail(`${file}: <body> is missing data-page="${page.dataPage}"`);
    } else if (dataPageMatch[1] !== page.dataPage) {
      fail(`${file}: <body data-page> is "${dataPageMatch[1]}", expected "${page.dataPage}"`);
    }
  }

  // Local stylesheets & scripts must carry the exact ?v=ASSET_VERSION and exist
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\brel="stylesheet"/.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref="([^"]+)"/);
    if (!hrefMatch) {
      fail(`${file}: stylesheet <link> is missing href`);
      continue;
    }
    const href = hrefMatch[1];
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    await checkVersionedAsset(file, 'stylesheet', href);
  }
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)) {
    const src = match[1];
    if (!src.startsWith('/') || src.startsWith('//')) continue;
    await checkVersionedAsset(file, 'script', src);
  }

  // Every root-relative href/src must resolve to an existing file
  for (const match of html.matchAll(/\b(?:href|src)="([^"]*)"/gi)) {
    const raw = match[1];
    if (!raw.startsWith('/') || raw.startsWith('//')) continue;
    await checkRootRelativeReference(file, raw);
  }

  // Generated <head> assertions
  const headRegion = extractRegion(html, MARKERS[0][0], MARKERS[0][1]);
  if (headRegion !== null) {
    if (!headRegion.includes('type="image/svg+xml"') || !headRegion.includes(`href="${EXPECTED_HEADER_ICON}"`)) {
      fail(`${file}: generated head must contain <link rel="icon" type="image/svg+xml" href="${EXPECTED_HEADER_ICON}">`);
    }
    if (page.robots === 'noindex' && !headRegion.includes('<meta name="robots" content="noindex">')) {
      fail(`${file}: generated head must contain <meta name="robots" content="noindex">`);
    }
  }

  // Canonical appears only when page.canonical is true and equals SITE_URL + page.route
  const canonicalTags = [...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*>/gi)].map((match) => match[0]);
  if (page.canonical) {
    const expectedCanonical = `${SITE_URL}${page.route}`;
    if (canonicalTags.length !== 1) {
      fail(`${file}: expected exactly one canonical <link> (found ${canonicalTags.length})`);
    } else {
      const hrefMatch = canonicalTags[0].match(/\bhref="([^"]*)"/);
      if (!hrefMatch || hrefMatch[1] !== expectedCanonical) {
        fail(`${file}: canonical href must be ${expectedCanonical}`);
      }
    }
  } else if (canonicalTags.length > 0) {
    fail(`${file}: must not define a canonical <link> (page.canonical is false)`);
  }

  // Page-specific structure assertions
  switch (file) {
    case 'index.html':
      requireNeedles(file, html, [
        'data-home-articles',
        'data-source="/articles/data/articles.json"',
        '/js/home.js?v=',
        '<noscript'
      ]);
      forbidNeedles(file, html, ['HOME_ARTICLES_START', 'class="home-article"']);
      break;
    case 'articles/index.html':
      requireNeedles(file, html, [
        'data-article-list',
        'data-source="/articles/data/articles.json"',
        'data-page-content="/articles/data/page.js"',
        '/js/articles.js?v=',
        '<noscript'
      ]);
      forbidNeedles(file, html, ['ARTICLE_CARDS_START', 'class="article-card"']);
      break;
    case 'article/index.html':
      requireNeedles(file, html, [
        'reader-page',
        'data-reader-root',
        'reading-progress',
        'data-progress',
        '/js/reader.js?v=',
        '<noscript'
      ]);
      break;
    case 'about/index.html':
      requireNeedles(file, html, [
        'data-page-content="/about/data/page.js"',
        '/js/about.js?v=',
        '<noscript'
      ]);
      break;
    case 'games/index.html':
      requireNeedles(file, html, [
        'data-catalog="games"',
        'data-source="/games/data/games.json"',
        'data-page-content="/games/data/page.js"',
        '/js/catalog.js?v=',
        '<noscript'
      ]);
      break;
    case 'tools/index.html':
      requireNeedles(file, html, [
        'data-catalog="tools"',
        'data-source="/tools/data/tools.json"',
        'data-page-content="/tools/data/page.js"',
        'data-tool-workspace',
        '/js/catalog.js?v=',
        '/js/toolbox.js?v=',
        '<noscript'
      ]);
      break;
    case '404.html':
      requireNeedles(file, html, [
        '/article.html',
        '/article/?slug=',
        '/articles/',
        'encodeURIComponent'
      ]);
      break;
    default:
      break;
  }
}

// 404.html: behavioral test of the legacy-link redirect inline script
{
  const html404 = pageHtml.get('404.html');
  if (html404 !== undefined) {
    const inlineScripts = [...html404.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((match) => match[1]);
    const redirectScript = inlineScripts.find((script) => script.includes('location.replace'));
    if (!redirectScript) {
      fail('404.html: could not find the inline redirect script containing location.replace');
    } else {
      const redirectCases = [
        { pathname: '/articles/javascript-event-loop', search: '', expected: ['/article/?slug=javascript-event-loop'] },
        { pathname: '/articles/javascript-event-loop/', search: '', expected: ['/article/?slug=javascript-event-loop'] },
        { pathname: '/articles/javascript-event-loop/index.html', search: '', expected: ['/article/?slug=javascript-event-loop'] },
        { pathname: '/articles/', search: '', expected: [] },
        { pathname: '/articles/index.html', search: '', expected: [] },
        { pathname: '/article.html', search: '?slug=javascript-event-loop', expected: ['/article/?slug=javascript-event-loop'] },
        { pathname: '/article.html', search: '', expected: ['/article/'] },
        { pathname: '/article.html', search: '?foo=1', expected: ['/article/'] },
        { pathname: '/about/', search: '', expected: [] },
        { pathname: '/articles/javascript-event-loop/extra', search: '', expected: [] },
        { pathname: '/article.html', search: `?slug=${encodeURIComponent('a b')}`, expected: ['/article/?slug=a%20b'] }
      ];
      for (const testCase of redirectCases) {
        const calls = [];
        const location = {
          pathname: testCase.pathname,
          search: testCase.search,
          replace(url) { calls.push(url); }
        };
        try {
          new Function('location', 'URLSearchParams', redirectScript)(location, URLSearchParams);
        } catch (error) {
          fail(`404.html: redirect script threw for pathname "${testCase.pathname}" search "${testCase.search}": ${error.message}`);
          continue;
        }
        if (!deepEqual(calls, testCase.expected)) {
          fail(
            `404.html: redirect for pathname "${testCase.pathname}" search "${testCase.search}" ` +
            `expected ${JSON.stringify(testCase.expected)}, got ${JSON.stringify(calls)}`
          );
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// F. JS modules
// ---------------------------------------------------------------------------
let jsFiles = [];
try {
  const entries = await readdir(resolve(root, 'js'), { withFileTypes: true });
  jsFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => entry.name)
    .sort();
} catch (error) {
  fail(`js/: could not read directory (${error.code || error.message})`);
}
const jsNames = new Set(jsFiles);
for (const name of REQUIRED_JS_FILES) {
  if (!jsNames.has(name)) fail(`js/${name}: missing required script`);
}

const jsSourceCache = new Map();
async function readJsSource(name) {
  if (!jsSourceCache.has(name)) {
    jsSourceCache.set(name, await readText(`js/${name}`));
  }
  return jsSourceCache.get(name);
}

const siteJs = await readJsSource('site.js');
if (siteJs !== null) {
  if (!siteJs.includes('/js/pet.js')) fail('js/site.js: must load /js/pet.js');
  const derivesVersion = /searchParams\.get\(\s*['"]v['"]\s*\)/.test(siteJs) ||
    /\.src[^\n]*[?&]v=/.test(siteJs);
  if (!derivesVersion) {
    fail('js/site.js: must derive the /js/pet.js version from its own script ?v= parameter (searchParams.get("v"))');
  }
  if (/pet\.js\?v=\d/.test(siteJs)) {
    fail('js/site.js: must not hardcode a numeric ?v= version for /js/pet.js');
  }
  for (const background of BACKGROUND_FILES) {
    if (!siteJs.includes(background)) fail(`js/site.js: background list is missing ${background}`);
  }
  if (/aigei|qiubiaoqing/i.test(siteJs)) {
    fail('js/site.js: must not reference legacy remote pet/background hosts');
  }
}

const articlesJs = await readJsSource('articles.js');
if (articlesJs !== null) {
  if (!articlesJs.includes('/article/?slug=')) fail('js/articles.js: must link articles via /article/?slug=');
  if (!articlesJs.includes('/articles/data/articles.json')) fail('js/articles.js: must load /articles/data/articles.json');
  if (articlesJs.includes('setInterval')) fail('js/articles.js: must not poll with setInterval');
  if (/no-store|no-cache/.test(articlesJs)) fail('js/articles.js: must not bypass caches with no-store/no-cache');
  if (/\.content\b/.test(articlesJs)) fail('js/articles.js: must not read full article content from the index');
}

const homeJs = await readJsSource('home.js');
if (homeJs !== null) {
  if (!homeJs.includes('/article/?slug=')) fail('js/home.js: must link articles via /article/?slug=');
  if (!homeJs.includes('/articles/data/articles.json')) fail('js/home.js: must load /articles/data/articles.json');
}

const aboutJs = await readJsSource('about.js');
if (aboutJs !== null) {
  if (!aboutJs.includes('/about/data/page.js')) fail('js/about.js: must load /about/data/page.js');
}

const readerJs = await readJsSource('reader.js');
if (readerJs !== null) {
  if (!readerJs.includes('/^[a-z0-9]+(?:-[a-z0-9]+)*$/')) {
    fail('js/reader.js: missing slug validation pattern /^[a-z0-9]+(?:-[a-z0-9]+)*$/');
  }
  if (!readerJs.includes('/articles/') || !readerJs.includes('article.js') || !/\bimport\s*\(/.test(readerJs)) {
    fail('js/reader.js: must dynamically import /articles/<slug>/article.js');
  }
  for (const needle of ['/article/?slug=', '/articles/data/articles.json', 'data-media-preview', 'data-copy-link', 'data-print']) {
    if (!readerJs.includes(needle)) fail(`js/reader.js: missing ${needle}`);
  }
  const siteUrlQuoted = readerJs.includes(`'${SITE_URL}'`) || readerJs.includes(`"${SITE_URL}"`);
  if (!siteUrlQuoted) fail(`js/reader.js: SITE_URL must be defined as '${SITE_URL}' to match scripts/pages.mjs`);
}

const catalogJs = await readJsSource('catalog.js');
if (catalogJs !== null) {
  if (!/dataset\.source|data-source/.test(catalogJs)) {
    fail('js/catalog.js: must read the catalog source from dataset.source (data-source)');
  }
  if (/(?:^|[^A-Za-z0-9_-])\/data\/(?:games|tools)\.json\b/.test(catalogJs)) {
    fail('js/catalog.js: must not reference legacy /data/games.json or /data/tools.json paths');
  }
  if (/no-store|no-cache/.test(catalogJs)) {
    fail('js/catalog.js: must not bypass caches with no-store/no-cache');
  }
}

const toolboxJs = await readJsSource('toolbox.js');
if (toolboxJs !== null) {
  if (!/\bimport\s*\(/.test(toolboxJs)) {
    fail('js/toolbox.js: must dynamically import tool modules with import()');
  }
  if (!toolboxJs.includes('/tools/') || !toolboxJs.includes('tool.js')) {
    fail('js/toolbox.js: must import /tools/<slug>/tool.js');
  }
  if (!/dataset\.source|data-source/.test(toolboxJs)) {
    fail('js/toolbox.js: must read the tools source from dataset.source (data-source)');
  }
  if (/no-store|no-cache/.test(toolboxJs)) {
    fail('js/toolbox.js: must not bypass caches with no-store/no-cache');
  }
  const forbiddenSlugs = new Set([...KNOWN_TOOL_SLUGS, ...tools.map((tool) => tool.slug)]);
  for (const slug of forbiddenSlugs) {
    if (isNonEmptyString(slug) && toolboxJs.includes(slug)) {
      fail(`js/toolbox.js: must not hardcode the tool slug ${slug}`);
    }
  }
}

const petJs = await readJsSource('pet.js');
if (petJs !== null) {
  for (const needle of ['/assets/pet/explosion.gif', 'prefers-reduced-motion', 'visibilitychange']) {
    if (!petJs.includes(needle)) fail(`js/pet.js: missing ${needle}`);
  }
}

// Global bans across every js/*.js (tools/<slug>/tool.js is checked in section B)
for (const name of jsFiles) {
  const source = await readJsSource(name);
  if (source === null) continue;
  if (source.includes('innerHTML')) fail(`js/${name}: must not use innerHTML`);
  if (source.includes('setInterval')) fail(`js/${name}: must not poll with setInterval`);
  if (/no-store|no-cache/.test(source)) fail(`js/${name}: must not bypass caches with no-store/no-cache`);
}

// ---------------------------------------------------------------------------
// G. Assets, CSS & package.json
// ---------------------------------------------------------------------------
let backgroundEntries = [];
try {
  backgroundEntries = await readdir(resolve(root, 'assets/backgrounds'));
} catch (error) {
  fail(`assets/backgrounds/: could not read directory (${error.code || error.message})`);
}
for (const expected of BACKGROUND_FILES) {
  if (!backgroundEntries.includes(expected)) {
    fail(`assets/backgrounds/${expected}: missing background illustration`);
  }
}
for (const name of backgroundEntries) {
  if (!BACKGROUND_FILES.includes(name)) {
    fail(`assets/backgrounds/${name}: unexpected file (only the ${BACKGROUND_FILES.length} configured .webp backgrounds are allowed)`);
  }
}

// Case-exact background file names: compare raw directory entries with the list referenced by js/site.js.
// Case-insensitive file systems make stat()/isFile() succeed for differently-cased paths, so require exact string equality.
if (siteJs !== null) {
  const listMatch = siteJs.match(/const\s+backgrounds\s*=\s*\[([\s\S]*?)\];/);
  let siteBackgroundNames = null;
  if (listMatch) {
    siteBackgroundNames = [...listMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
  }
  if (!siteBackgroundNames || !siteBackgroundNames.length) {
    fail('js/site.js: could not extract the backgrounds list for case-exact background matching');
  } else {
    let actualBackgroundNames = null;
    try {
      actualBackgroundNames = await readdir(resolve(root, 'assets/backgrounds'));
    } catch (error) {
      fail(`assets/backgrounds/: could not read directory for case-exact matching (${error.code || error.message})`);
    }
    if (actualBackgroundNames !== null) {
      for (const name of siteBackgroundNames) {
        if (!actualBackgroundNames.includes(name)) {
          const caseMatch = actualBackgroundNames.find((entry) => entry.toLowerCase() === name.toLowerCase());
          fail(caseMatch
            ? `assets/backgrounds/${name}: case mismatch with actual directory entry "${caseMatch}" (js/site.js reference and file name must match exactly)`
            : `assets/backgrounds/${name}: missing background file referenced by js/site.js (case-exact)`);
        }
      }
      for (const entry of actualBackgroundNames) {
        if (!siteBackgroundNames.includes(entry)) {
          const caseMatch = siteBackgroundNames.find((name) => name.toLowerCase() === entry.toLowerCase());
          fail(caseMatch
            ? `assets/backgrounds/${entry}: case mismatch with js/site.js reference "${caseMatch}" (file names must be lowercase kebab-case)`
            : `assets/backgrounds/${entry}: unexpected file not listed in js/site.js backgrounds`);
        }
      }
    }
  }
}

for (const relativePath of [
  'assets/brand/Yehack.svg',
  'assets/brand/yehack.png',
  'assets/pet/pixel-pet.gif',
  'assets/pet/explosion.gif'
]) {
  const info = await statSafe(resolve(root, relativePath));
  if (!info) fail(`${relativePath}: missing required asset`);
  else if (!info.isFile() || info.size === 0) fail(`${relativePath}: must be a non-empty file`);
}

const cssContents = new Map();
try {
  const entries = await readdir(resolve(root, 'css'), { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.css')) continue;
    cssContents.set(entry.name, await readFile(resolve(root, 'css', entry.name), 'utf8'));
  }
} catch (error) {
  fail(`css/: could not read directory (${error.code || error.message})`);
}
for (const [name, content] of cssContents) {
  for (const match of content.matchAll(/@media[^{]*?max-width:\s*([0-9.]+)px/g)) {
    const breakpoint = Number(match[1]);
    if (!ALLOWED_BREAKPOINTS.has(breakpoint)) {
      fail(`css/${name}: unsupported max-width breakpoint ${match[1]}px (only 1024, 760, 480 are allowed)`);
    }
  }
  if (content.includes('100vw')) fail(`css/${name}: must not use 100vw`);
  if (/padding-left:\s*52px/.test(content)) fail(`css/${name}: must not use padding-left: 52px`);
}
if (!cssContents.has('site.css')) {
  fail('css/site.css: missing shared stylesheet');
} else if (!/\.search-box\s*\{/.test(cssContents.get('site.css'))) {
  fail('css/site.css: .search-box rules must be defined here');
}
const articlesCss = cssContents.get('articles.css');
if (articlesCss && /\.search-box\s*\{/.test(articlesCss)) {
  fail('css/articles.css: must not redefine .search-box');
}

const pkgResult = await loadJsonFile('package.json');
if (pkgResult.ok) {
  const pkg = pkgResult.value;
  if (!isPlainObject(pkg) || !isPlainObject(pkg.scripts)) {
    fail('package.json: must contain a scripts object');
  } else {
    if (typeof pkg.scripts.build !== 'string' || !pkg.scripts.build.trim() || !pkg.scripts.build.includes('scripts/build-site.mjs')) {
      fail('package.json: scripts.build must invoke scripts/build-site.mjs');
    }
    for (const name of ['validate', 'dev']) {
      if (!isNonEmptyString(pkg.scripts[name])) {
        fail(`package.json: scripts.${name} must be a non-empty string`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------
if (errors.length) {
  console.error(`validate-site: FAILED with ${errors.length} error(s):`);
  for (const message of errors) console.error(`ERROR: ${message}`);
  process.exitCode = 1;
} else {
  console.log(
    `validate-site: OK - ${articles.length} article(s), ${tools.length} tool(s), ${PAGES.length} page(s), ` +
    `${jsFiles.length} JS files, ${cssContents.size} CSS files, ${backgroundEntries.length} backgrounds, package.json scripts present.`
  );
}
