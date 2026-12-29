import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import {
  BACKGROUND_FILES,
  HOME_ARTICLE_COUNT,
  IMAGE_MAX_BYTES,
  PAGE_SIZE,
  SITE_URL,
  latestUpdate,
  loadArticles,
  toIndexEntry
} from './lib.mjs';

const root = resolve(import.meta.dirname, '..');
const errors = [];
const fail = (message) => {
  errors.push(message);
};

const PAGE_FILES = [
  'index.html',
  'article.html',
  '404.html',
  'about/index.html',
  'articles/index.html',
  'games/index.html',
  'tools/index.html'
];
const FIXED_ROUTES = ['/', '/articles/', '/games/', '/tools/', '/about/'];
const REQUIRED_NAV = ['home', 'articles', 'games', 'tools', 'about'];
const ALLOWED_BREAKPOINTS = new Set([1024, 760, 480]);
const LEGACY_ARTICLE_PATH = '/articles/[a-z0-9]+(?:-[a-z0-9]+)*/';

async function isFile(absolutePath) {
  try {
    const info = await stat(absolutePath);
    return info.isFile();
  } catch {
    return false;
  }
}

async function readText(relativePath, label = relativePath) {
  try {
    return await readFile(resolve(root, relativePath), 'utf8');
  } catch (error) {
    fail(`${label}: could not read file (${error.code || error.message})`);
    return null;
  }
}

function parseScripts(html) {
  const scripts = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1];
    const srcMatch = attrs.match(/\bsrc="([^"]*)"/);
    scripts.push({
      attrs,
      src: srcMatch ? srcMatch[1] : null,
      isModule: /\btype="module"/.test(attrs),
      isDefer: /\bdefer\b/.test(attrs),
      inline: match[2]
    });
  }
  return scripts;
}

function regionBetween(html, startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  if (start === -1) return { error: `missing ${startMarker}` };
  if (html.indexOf(startMarker, start + startMarker.length) !== -1) return { error: `duplicate ${startMarker}` };
  const end = html.indexOf(endMarker, start + startMarker.length);
  if (end === -1) return { error: `missing ${endMarker}` };
  if (html.indexOf(endMarker, end + endMarker.length) !== -1) return { error: `duplicate ${endMarker}` };
  return { content: html.slice(start + startMarker.length, end) };
}

function sameEntry(actual, expected) {
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (actualKeys.length !== expectedKeys.length) return false;
  if (actualKeys.some((key, index) => key !== expectedKeys[index])) return false;
  return actualKeys.every((key) => JSON.stringify(actual[key]) === JSON.stringify(expected[key]));
}

async function findHtmlFiles(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) found.push(...await findHtmlFiles(path));
    else if (entry.isFile() && entry.name.endsWith('.html')) found.push(path);
  }
  return found;
}

// ---------------------------------------------------------------------------
// A. Article modules
// ---------------------------------------------------------------------------
const { articles, errors: articleErrors } = await loadArticles(root);
for (const message of articleErrors) fail(message);

try {
  const articleHtmlFiles = await findHtmlFiles(resolve(root, 'articles'));
  for (const absolutePath of articleHtmlFiles) {
    const relative = absolutePath.slice(root.length + 1).split(sep).join('/');
    if (relative !== 'articles/index.html') {
      fail(`${relative}: unexpected HTML file under articles/ (articles are rendered by /article.html?slug=<slug>)`);
    }
  }
} catch (error) {
  fail(`articles/: could not scan for legacy HTML files (${error.code || error.message})`);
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

// ---------------------------------------------------------------------------
// B. Generated artifact consistency
// ---------------------------------------------------------------------------
let indexData = null;
try {
  indexData = JSON.parse(await readFile(resolve(root, 'data/articles-index.json'), 'utf8'));
} catch (error) {
  fail(`data/articles-index.json: could not parse (${error.message})`);
}

if (indexData !== null) {
  const expectedEntries = articles.map(toIndexEntry);
  const expectedUpdatedAt = latestUpdate(articles);
  if (!indexData || typeof indexData !== 'object' || !Array.isArray(indexData.articles)) {
    fail('data/articles-index.json: must contain an articles array');
  } else {
    if (typeof indexData.updatedAt !== 'string' || indexData.updatedAt !== expectedUpdatedAt) {
      fail(`data/articles-index.json: updatedAt is stale (expected "${expectedUpdatedAt}"); run npm run build`);
    }
    if (indexData.articles.length !== expectedEntries.length) {
      fail(`data/articles-index.json: has ${indexData.articles.length} entries but ${expectedEntries.length} articles were found`);
    }
    indexData.articles.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        fail(`data/articles-index.json: entry #${index} must be an object`);
        return;
      }
      if ('content' in entry) {
        fail(`data/articles-index.json: entry ${entry.slug || `#${index}`} must not include content`);
      }
    });
    expectedEntries.forEach((expected, index) => {
      const actual = indexData.articles[index];
      if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return;
      if (!sameEntry(actual, expected)) {
        fail(`data/articles-index.json: entry for ${expected.slug} is stale or malformed; run npm run build`);
      }
    });
    for (const entry of indexData.articles) {
      if (!entry || typeof entry !== 'object' || typeof entry.slug !== 'string') continue;
      if (!expectedEntries.some((expected) => expected.slug === entry.slug)) {
        fail(`data/articles-index.json: contains stale entry ${entry.slug}; run npm run build`);
      }
    }
  }
}

const feedXml = await readText('feed.xml');
if (feedXml !== null) {
  for (const article of articles) {
    const url = `${SITE_URL}/article.html?slug=${encodeURIComponent(article.slug)}`;
    if (!feedXml.includes(`<guid>${url}</guid>`)) fail(`feed.xml: missing <guid>${url}</guid>`);
    if (!feedXml.includes(`<link>${url}</link>`)) fail(`feed.xml: missing <link>${url}</link>`);
  }
  if (new RegExp(`<(?:link|guid)>https://www\\.yehack\\.com${LEGACY_ARTICLE_PATH}</(?:link|guid)>`).test(feedXml)) {
    fail('feed.xml: contains legacy https://www.yehack.com/articles/<slug>/ links');
  }
  const itemCount = (feedXml.match(/<item>/g) || []).length;
  if (itemCount !== articles.length) {
    fail(`feed.xml: expected ${articles.length} <item> entries, found ${itemCount}; run npm run build`);
  }
}

const sitemapXml = await readText('sitemap.xml');
if (sitemapXml !== null) {
  for (const route of FIXED_ROUTES) {
    const loc = `<loc>${SITE_URL}${route}</loc>`;
    if (!sitemapXml.includes(loc)) fail(`sitemap.xml: missing fixed route ${loc}`);
  }
  for (const article of articles) {
    const url = `${SITE_URL}/article.html?slug=${encodeURIComponent(article.slug)}`;
    if (!sitemapXml.includes(`<loc>${url}</loc>`)) fail(`sitemap.xml: missing article URL <loc>${url}</loc>`);
  }
  if (new RegExp(`<loc>https://www\\.yehack\\.com${LEGACY_ARTICLE_PATH}</loc>`).test(sitemapXml)) {
    fail('sitemap.xml: contains legacy https://www.yehack.com/articles/<slug>/ URLs');
  }
  const locCount = (sitemapXml.match(/<loc>/g) || []).length;
  if (locCount !== FIXED_ROUTES.length + articles.length) {
    fail(`sitemap.xml: expected ${FIXED_ROUTES.length + articles.length} <loc> entries, found ${locCount}; run npm run build`);
  }
}

// ---------------------------------------------------------------------------
// C. HTML pages
// ---------------------------------------------------------------------------
const pages = new Map();
for (const file of PAGE_FILES) {
  try {
    pages.set(file, await readFile(resolve(root, file), 'utf8'));
  } catch {
    fail(`${file}: missing HTML page`);
  }
}

const headerReference = { file: '', block: '' };
const footerReference = { file: '', block: '' };
const MALFORMED_ATTR = /\b(?:class|href|src|rel|id|aria-[a-z-]+|data-[a-z-]+)\("/;

for (const [file, html] of pages) {
  // Attribute syntax damage
  const malformed = html.match(MALFORMED_ATTR);
  if (malformed) fail(`${file}: malformed attribute syntax "${malformed[0]}"`);

  // Required elements
  const requiredChecks = [
    ['class="site-header"', html.includes('class="site-header"')],
    ['class="site-footer"', html.includes('class="site-footer')],
    ['class="ambient-background"', html.includes('class="ambient-background"')],
    ['data-pixel-pet', html.includes('data-pixel-pet')],
    ['/assets/pet/pixel-pet.gif', html.includes('/assets/pet/pixel-pet.gif')],
    ['name="theme-color"', html.includes('name="theme-color"')],
    ['RSS alternate link (Yehack 文章 RSS)', /rel="alternate"[^>]*Yehack 文章 RSS/.test(html)],
    ['icon link to /assets/brand/yehack.png', /rel="icon"[^>]*href="\/assets\/brand\/yehack\.png"/.test(html)],
    ['inline script reading yehack:bg', html.includes('yehack:bg')],
    ["inline script adding the 'js' class", /className\s*\+=\s*' js'/.test(html)]
  ];
  for (const [label, passed] of requiredChecks) {
    if (!passed) fail(`${file}: missing required element/script (${label})`);
  }

  // article.html renders per-article canonical links at runtime via js/reader.js; 404.html never canonicalises.
  if (!['404.html', 'article.html'].includes(file) && !/<link[^>]*rel="canonical"[^>]*href="https:\/\/www\.yehack\.com\//.test(html)) {
    fail(`${file}: missing external canonical link under https://www.yehack.com/`);
  }

  // Header / footer verbatim consistency + nav values
  const headerMatch = html.match(/<header class="site-header"[\s\S]*?<\/header>/);
  if (!headerMatch) {
    fail(`${file}: missing <header class="site-header"> block`);
  } else {
    const block = headerMatch[0].trim();
    if (!headerReference.file) {
      headerReference.file = file;
      headerReference.block = block;
    } else if (block !== headerReference.block) {
      fail(`${file}: site header differs from ${headerReference.file}`);
    }
  }
  const footerMatch = html.match(/<footer\b[\s\S]*?<\/footer>/);
  if (!footerMatch) {
    fail(`${file}: missing <footer> block`);
  } else {
    const block = footerMatch[0].trim();
    if (!footerReference.file) {
      footerReference.file = file;
      footerReference.block = block;
    } else if (block !== footerReference.block) {
      fail(`${file}: site footer differs from ${footerReference.file}`);
    }
  }
  const navSource = headerMatch ? headerMatch[0] : html;
  const navValues = [...navSource.matchAll(/data-nav="([^"]+)"/g)].map((match) => match[1]);
  if (navValues.length !== REQUIRED_NAV.length) {
    fail(`${file}: expected ${REQUIRED_NAV.length} data-nav links, found ${navValues.length}`);
  }
  for (const nav of REQUIRED_NAV) {
    if (!navValues.includes(nav)) fail(`${file}: navigation is missing data-nav="${nav}"`);
  }
  for (const nav of new Set(navValues)) {
    if (!REQUIRED_NAV.includes(nav)) fail(`${file}: unexpected navigation value data-nav="${nav}"`);
  }

  // Versioned local CSS/JS references and file existence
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
    const [pathname, query = ''] = href.split('?');
    const version = new URLSearchParams(query.split('#')[0]).get('v');
    if (!version) fail(`${file}: stylesheet ${href} must include a ?v= version parameter`);
    if (!(await isFile(resolve(root, `.${pathname}`)))) {
      fail(`${file}: stylesheet references missing file ${pathname}`);
    }
  }
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)) {
    const src = match[1];
    if (!src.startsWith('/') || src.startsWith('//')) continue;
    const [pathname, query = ''] = src.split('?');
    const version = new URLSearchParams(query.split('#')[0]).get('v');
    if (!version) fail(`${file}: script ${src} must include a ?v= version parameter`);
    if (!(await isFile(resolve(root, `.${pathname}`)))) {
      fail(`${file}: script references missing file ${pathname}`);
    }
  }

  // Every root-relative href/src must resolve to an existing file
  for (const match of html.matchAll(/\b(?:href|src)="([^"]*)"/gi)) {
    const raw = match[1];
    if (!raw.startsWith('/') || raw.startsWith('//')) continue;
    const withoutQuery = raw.split(/[?#]/, 1)[0];
    if (!withoutQuery) continue;
    let decoded;
    try {
      decoded = decodeURIComponent(withoutQuery);
    } catch {
      fail(`${file}: invalid URL encoding in ${raw}`);
      continue;
    }
    let relative = decoded.slice(1);
    if (relative === '') relative = 'index.html';
    else if (relative.endsWith('/')) relative += 'index.html';
    const target = resolve(root, relative);
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      fail(`${file}: local link escapes the site root: ${raw}`);
      continue;
    }
    if (!(await isFile(target))) {
      fail(`${file}: references missing local file ${raw}`);
    }
  }

  // Script loading rules
  const scripts = parseScripts(html);
  const localScripts = scripts.filter((script) => script.src && script.src.startsWith('/') && !script.src.startsWith('//'));
  const siteScript = localScripts.find((script) => /^\/js\/site\.js\?v=/.test(script.src));
  if (!siteScript) {
    fail(`${file}: missing classic deferred /js/site.js?v= script`);
  } else {
    if (siteScript.isModule) fail(`${file}: /js/site.js must not be type="module"`);
    if (!siteScript.isDefer) fail(`${file}: /js/site.js must be loaded with defer`);
  }

  switch (file) {
    case 'index.html': {
      if (html.includes('home.js')) fail('index.html: must not reference removed home.js');
      if (html.includes('type="module"') || scripts.some((script) => script.isModule)) {
        fail('index.html: must not load any module script');
      }
      for (const script of localScripts) {
        if (!/^\/js\/site\.js\?v=/.test(script.src)) fail(`index.html: unexpected page script ${script.src}`);
      }
      break;
    }
    case 'article.html': {
      if (!html.includes('class="reader-page"')) fail('article.html: missing class="reader-page"');
      if (!html.includes('data-reader-root')) fail('article.html: missing data-reader-root');
      if (!html.includes('reading-progress') || !html.includes('data-progress')) {
        fail('article.html: missing reading progress element (reading-progress / data-progress)');
      }
      if (!scripts.some((script) => script.isModule && /^\/js\/reader\.js\?v=/.test(script.src || ''))) {
        fail('article.html: missing <script type="module" src="/js/reader.js?v=...">');
      }
      break;
    }
    case 'articles/index.html': {
      if (!scripts.some((script) => script.isModule && /^\/js\/articles\.js\?v=/.test(script.src || ''))) {
        fail('articles/index.html: missing <script type="module" src="/js/articles.js?v=...">');
      }
      // NOTE: this page intentionally loads /css/articles.css (archive grid/card styles);
      // it must not load the other page stylesheets instead.
      if (html.includes('home.css') || /\/css\/article\.css/.test(html)) {
        fail('articles/index.html: must not load home.css or article.css');
      }
      break;
    }
    case 'games/index.html': {
      if (!scripts.some((script) => script.isModule && /^\/js\/catalog\.js\?v=/.test(script.src || ''))) {
        fail('games/index.html: missing <script type="module" src="/js/catalog.js?v=...">');
      }
      if (html.includes('articles.css')) fail('games/index.html: must not load articles.css');
      break;
    }
    case 'tools/index.html': {
      if (!scripts.some((script) => script.isModule && /^\/js\/catalog\.js\?v=/.test(script.src || ''))) {
        fail('tools/index.html: missing <script type="module" src="/js/catalog.js?v=...">');
      }
      if (!scripts.some((script) => script.isModule && /^\/js\/toolbox\.js\?v=/.test(script.src || ''))) {
        fail('tools/index.html: missing <script type="module" src="/js/toolbox.js?v=...">');
      }
      if (html.includes('articles.css')) fail('tools/index.html: must not load articles.css');
      break;
    }
    case 'about/index.html':
    case '404.html': {
      if (localScripts.length !== 1 || !/^\/js\/site\.js\?v=/.test(localScripts[0].src)) {
        fail(`${file}: must load only the shared /js/site.js script`);
      }
      if (scripts.some((script) => script.isModule)) fail(`${file}: must not load module scripts`);
      break;
    }
    default:
      break;
  }
}

// Injection regions
const homeHtml = pages.get('index.html');
if (homeHtml) {
  const region = regionBetween(homeHtml, '<!-- HOME_ARTICLES_START -->', '<!-- HOME_ARTICLES_END -->');
  if (region.error) {
    fail(`index.html: ${region.error}`);
  } else if (!region.content.trim()) {
    fail('index.html: injected home article region is empty; run npm run build');
  } else {
    const expected = Math.min(HOME_ARTICLE_COUNT, articles.length);
    const actual = (region.content.match(/class="home-article"/g) || []).length;
    if (actual !== expected) {
      fail(`index.html: expected ${expected} injected .home-article cards, found ${actual}; run npm run build`);
    }
    for (const article of articles.slice(0, HOME_ARTICLE_COUNT)) {
      const href = `/article.html?slug=${encodeURIComponent(article.slug)}`;
      if (!region.content.includes(`href="${href}"`)) {
        fail(`index.html: injected home cards are missing link to ${article.slug}; run npm run build`);
      }
    }
  }
}

const archiveHtml = pages.get('articles/index.html');
if (archiveHtml) {
  const region = regionBetween(archiveHtml, '<!-- ARTICLE_CARDS_START -->', '<!-- ARTICLE_CARDS_END -->');
  if (region.error) {
    fail(`articles/index.html: ${region.error}`);
  } else if (!region.content.trim()) {
    fail('articles/index.html: injected archive card region is empty; run npm run build');
  } else {
    const expected = Math.min(PAGE_SIZE, articles.length);
    const actual = (region.content.match(/<article class="article-card"/g) || []).length;
    if (actual !== expected) {
      fail(`articles/index.html: expected ${expected} injected <article class="article-card"> cards, found ${actual}; run npm run build`);
    }
    for (const article of articles.slice(0, PAGE_SIZE)) {
      const href = `/article.html?slug=${encodeURIComponent(article.slug)}`;
      if (!region.content.includes(`href="${href}"`)) {
        fail(`articles/index.html: injected archive cards are missing link to ${article.slug}; run npm run build`);
      }
    }
  }
}

const notFoundHtml = pages.get('404.html');
if (notFoundHtml && !notFoundHtml.includes('/article.html?slug=')) {
  fail('404.html: missing legacy /articles/<slug>/ redirect logic to /article.html?slug=');
}

// ---------------------------------------------------------------------------
// D. JS
// ---------------------------------------------------------------------------
let jsNames = new Set();
try {
  const entries = await readdir(resolve(root, 'js'), { withFileTypes: true });
  jsNames = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
} catch (error) {
  fail(`js/: could not read directory (${error.code || error.message})`);
}
for (const name of ['site.js', 'pet.js', 'utils.js', 'reader.js', 'articles.js', 'catalog.js', 'toolbox.js']) {
  if (!jsNames.has(name)) fail(`js/${name}: missing required script`);
}
if (jsNames.has('home.js')) fail('js/home.js: legacy script must be removed');

const siteJs = await readText('js/site.js');
if (siteJs !== null) {
  if (!siteJs.includes('/js/pet.js')) fail('js/site.js: must load /js/pet.js');
  const petVersionMatch = siteJs.match(/\/js\/pet\.js\?v=([A-Za-z0-9._-]+)/);
  if (!petVersionMatch) {
    fail('js/site.js: must load /js/pet.js with a ?v= version parameter');
  } else {
    for (const [file, html] of pages) {
      const siteVersionMatch = html.match(/<script\b[^>]*\bsrc="\/js\/site\.js\?v=([A-Za-z0-9._-]+)"/i);
      if (siteVersionMatch && siteVersionMatch[1] !== petVersionMatch[1]) {
        fail(`${file}: /js/site.js version ${siteVersionMatch[1]} does not match /js/pet.js version ${petVersionMatch[1]} in js/site.js`);
      }
    }
  }
  for (const background of BACKGROUND_FILES) {
    if (!siteJs.includes(background)) fail(`js/site.js: background list is missing ${background}`);
  }
  if (/aigei|qiubiaoqing/i.test(siteJs)) fail('js/site.js: must not reference legacy remote pet/background hosts');
  if (siteJs.includes('innerHTML')) fail('js/site.js: must not use innerHTML');
}

const articlesJs = await readText('js/articles.js');
if (articlesJs !== null) {
  if (articlesJs.includes('setInterval')) fail('js/articles.js: must not poll with setInterval');
  if (/no-store|no-cache/.test(articlesJs)) fail('js/articles.js: must not bypass caches with no-store/no-cache');
  if (!articlesJs.includes('/article.html?slug=')) fail('js/articles.js: must link articles via /article.html?slug=');
  if (/article\.content/.test(articlesJs)) fail('js/articles.js: must not read full article content from the index');
}

const readerJs = await readText('js/reader.js');
if (readerJs !== null) {
  if (!readerJs.includes('/^[a-z0-9]+(?:-[a-z0-9]+)*$/')) {
    fail('js/reader.js: missing slug validation pattern');
  }
  if (!readerJs.includes('/articles/') || !readerJs.includes('article.js') || !/\bimport\s*\(/.test(readerJs)) {
    fail('js/reader.js: must dynamically import /articles/<slug>/article.js');
  }
  for (const needle of ['data-media-preview', 'data-copy-link', 'data-print', '/article.html?slug=']) {
    if (!readerJs.includes(needle)) fail(`js/reader.js: missing ${needle}`);
  }
}

for (const name of ['catalog.js', 'toolbox.js']) {
  const source = await readText(`js/${name}`);
  if (source !== null && source.includes('no-store')) {
    fail(`js/${name}: must not use no-store`);
  }
}

const petJs = await readText('js/pet.js');
if (petJs !== null) {
  for (const needle of ['/assets/pet/explosion.gif', 'prefers-reduced-motion', 'visibilitychange']) {
    if (!petJs.includes(needle)) fail(`js/pet.js: missing ${needle}`);
  }
}

// ---------------------------------------------------------------------------
// E. Assets & CSS
// ---------------------------------------------------------------------------
let backgroundEntries = [];
try {
  backgroundEntries = (await readdir(resolve(root, 'assets/backgrounds'), { withFileTypes: true })).map((entry) => entry.name);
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
let siteBackgroundNames = null;
if (siteJs !== null) {
  const listMatch = siteJs.match(/const\s+backgrounds\s*=\s*\[([\s\S]*?)\];/);
  if (listMatch) {
    siteBackgroundNames = [...listMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
  }
  if (!siteBackgroundNames || !siteBackgroundNames.length) {
    fail('js/site.js: could not extract the backgrounds list for case-exact background matching');
    siteBackgroundNames = null;
  }
}
if (siteBackgroundNames !== null) {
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

for (const relativePath of [
  'assets/brand/Yehack.svg',
  'assets/brand/yehack.png',
  'assets/pet/pixel-pet.gif',
  'assets/pet/explosion.gif'
]) {
  try {
    const info = await stat(resolve(root, relativePath));
    if (!info.isFile() || info.size === 0) fail(`${relativePath}: must be a non-empty file`);
  } catch {
    fail(`${relativePath}: missing required asset`);
  }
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
} else {
  if (!/\.search-box\s*\{/.test(cssContents.get('site.css'))) {
    fail('css/site.css: .search-box rules must be defined here');
  }
  const articlesCss = cssContents.get('articles.css');
  if (articlesCss && /\.search-box\s*\{/.test(articlesCss)) {
    fail('css/articles.css: must not redefine .search-box');
  }
}

for (const relativePath of ['data/games.json', 'data/tools.json']) {
  try {
    const data = JSON.parse(await readFile(resolve(root, relativePath), 'utf8'));
    if (!Array.isArray(data) || data.length === 0) {
      fail(`${relativePath}: must be a non-empty JSON array`);
    }
  } catch (error) {
    fail(`${relativePath}: invalid JSON (${error.message})`);
  }
}

// ---------------------------------------------------------------------------
// F. package.json
// ---------------------------------------------------------------------------
try {
  const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  for (const name of ['build', 'validate', 'dev']) {
    if (!pkg || typeof pkg !== 'object' || !pkg.scripts || typeof pkg.scripts[name] !== 'string' || !pkg.scripts[name].trim()) {
      fail(`package.json: scripts.${name} must be defined`);
    }
  }
} catch (error) {
  fail(`package.json: invalid JSON (${error.message})`);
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
    `validate-site: OK - ${articles.length} article(s), ${pages.size}/${PAGE_FILES.length} HTML pages, ` +
    `${jsNames.size} JS files, ${cssContents.size} CSS files, ${backgroundEntries.length} backgrounds, package.json scripts present.`
  );
}
