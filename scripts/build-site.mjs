import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PAGES,
  SITEMAP_ROUTES,
  SITE_URL,
  injectRegions
} from './pages.mjs';
import {
  articleUrl,
  escapeXml,
  latestUpdate,
  loadArticles,
  loadPageData,
  loadTools,
  renderContentHtml,
  toIndexEntry,
  toToolEntry
} from './lib.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const rfcDate = (date) => new Date(`${date}T00:00:00Z`).toUTCString();

// Derive page data modules from PAGES: any page directory that contains data/page.js.
async function discoverPageDataFiles(root, pages) {
  const files = new Set();
  for (const page of pages) {
    if (!page || typeof page.file !== 'string') continue;
    const dir = dirname(page.file).split(sep).join('/');
    if (!dir || dir === '.') continue;
    const relPath = `${dir}/data/page.js`;
    try {
      const info = await stat(resolve(root, relPath));
      if (info.isFile()) files.add(relPath);
    } catch {
      // 该页面没有 data/page.js（如 article/index.html），跳过
    }
  }
  return [...files].sort();
}

function validatePages(pages, root) {
  const errors = [];
  if (!Array.isArray(pages) || !pages.length) {
    return ['pages: manifest must be a non-empty array'];
  }

  const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
  const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
  const requiredFields = [
    'id', 'file', 'route', 'dataPage', 'nav',
    'title', 'description', 'canonical', 'sitemap', 'styles', 'modules'
  ];

  const ids = new Set();
  const files = new Set();
  const routes = new Set();
  const navIds = new Set(
    pages
      .filter((page) => page && isNonEmptyString(page.id) && isNonEmptyString(page.navLabel))
      .map((page) => page.id)
  );

  pages.forEach((page, index) => {
    if (!page || typeof page !== 'object' || Array.isArray(page)) {
      errors.push(`pages[${index}]: must be an object`);
      return;
    }
    const label = isNonEmptyString(page.id) ? `page ${page.id}` : `pages[${index}]`;

    for (const field of requiredFields) {
      if (!Object.prototype.hasOwnProperty.call(page, field)) {
        errors.push(`${label}: missing required field ${field}`);
      }
    }

    if (isNonEmptyString(page.id)) {
      if (ids.has(page.id)) errors.push(`${label}: duplicate id ${page.id}`);
      ids.add(page.id);
    } else {
      errors.push(`${label}: id must be a non-empty string`);
    }

    if (isNonEmptyString(page.file)) {
      if (isAbsolute(page.file)) {
        errors.push(`${label}: file must be a repository-relative path`);
      } else {
        const target = resolve(root, page.file);
        if (target === root || !target.startsWith(`${root}${sep}`)) {
          errors.push(`${label}: file escapes the repository root (${page.file})`);
        }
        if (files.has(page.file)) errors.push(`${label}: duplicate file ${page.file}`);
        files.add(page.file);
      }
    } else {
      errors.push(`${label}: file must be a non-empty string`);
    }

    if (isNonEmptyString(page.route)) {
      if (!page.route.startsWith('/')) {
        errors.push(`${label}: route must start with "/" (got ${page.route})`);
      }
      if (routes.has(page.route)) errors.push(`${label}: duplicate route ${page.route}`);
      routes.add(page.route);
    } else {
      errors.push(`${label}: route must be a non-empty string`);
    }

    if (!isNonEmptyString(page.dataPage)) {
      errors.push(`${label}: dataPage must be a non-empty string`);
    }

    if (page.nav !== null && !isNonEmptyString(page.nav)) {
      errors.push(`${label}: nav must be null or a non-empty string`);
    } else if (page.nav !== null && !navIds.has(page.nav)) {
      errors.push(`${label}: nav "${page.nav}" does not match any page with a navLabel`);
    }
    if (page.navLabel !== undefined && !isNonEmptyString(page.navLabel)) {
      errors.push(`${label}: navLabel must be a non-empty string when present`);
    }

    if (!isNonEmptyString(page.title)) errors.push(`${label}: title must be a non-empty string`);
    if (!isNonEmptyString(page.description)) errors.push(`${label}: description must be a non-empty string`);
    if (typeof page.canonical !== 'boolean') errors.push(`${label}: canonical must be a boolean`);
    if (typeof page.sitemap !== 'boolean') errors.push(`${label}: sitemap must be a boolean`);
    if (page.robots !== undefined && page.robots !== 'noindex') {
      errors.push(`${label}: robots must be "noindex" when present`);
    }
    if (!isStringArray(page.styles)) errors.push(`${label}: styles must be an array of strings`);
    if (!isStringArray(page.modules)) errors.push(`${label}: modules must be an array of strings`);
  });

  return errors;
}

function renderFeed(articles) {
  const updatedAt = latestUpdate(articles);
  const feedItems = articles.map((article) => {
    const url = articleUrl(article.slug);
    return `    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${rfcDate(article.date)}</pubDate>
      <description>${escapeXml(article.summary)}</description>
      <content:encoded>${escapeXml(renderContentHtml(article))}</content:encoded>
    </item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Yehack / Play · Make · Write</title>
    <link>${SITE_URL}/articles/</link>
    <description>游戏、工具与构建记录。</description>
    <language>zh-CN</language>
    <lastBuildDate>${rfcDate(updatedAt || articles[0]?.date || '2026-01-01')}</lastBuildDate>
${feedItems}
  </channel>
</rss>
`;
}

function renderSitemap(articles) {
  const urls = [
    ...SITEMAP_ROUTES.map((route) => `${SITE_URL}${route === '/' ? '/' : route}`),
    ...articles.map((article) => articleUrl(article.slug))
  ];
  const entries = urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

async function build(articles, tools) {
  const articlesIndex = {
    updatedAt: latestUpdate(articles),
    articles: articles.map(toIndexEntry)
  };
  const toolsIndex = {
    tools: tools.map(toToolEntry)
  };

  const htmlOutputs = [];
  for (const page of PAGES) {
    const targetPath = resolve(rootDir, page.file);
    const html = await readFile(targetPath, 'utf8');
    htmlOutputs.push([targetPath, injectRegions(html, page)]);
  }

  const outputs = [
    [resolve(rootDir, 'articles/data/articles.json'), `${JSON.stringify(articlesIndex, null, 2)}\n`],
    [resolve(rootDir, 'tools/data/tools.json'), `${JSON.stringify(toolsIndex, null, 2)}\n`],
    [resolve(rootDir, 'feed.xml'), renderFeed(articles)],
    [resolve(rootDir, 'sitemap.xml'), renderSitemap(articles)],
    ...htmlOutputs
  ];

  const pending = [];
  try {
    for (const [targetPath, content] of outputs) {
      await mkdir(dirname(targetPath), { recursive: true });
      const tempPath = `${targetPath}.tmp-${process.pid}`;
      await writeFile(tempPath, content);
      pending.push([tempPath, targetPath]);
    }
    for (const [tempPath, targetPath] of pending) {
      await rename(tempPath, targetPath);
    }
  } catch (error) {
    await Promise.all(pending.map(([tempPath]) => rm(tempPath, { force: true }).catch(() => {})));
    throw error;
  }

  console.log(
    `build-site: ${articles.length} article(s), ${tools.length} tool(s), ${PAGES.length} page(s); ` +
    `updated articles/data/articles.json, tools/data/tools.json, feed.xml, sitemap.xml and ${PAGES.length} HTML page(s).`
  );
}

const manifestErrors = validatePages(PAGES, rootDir);
if (manifestErrors.length) {
  for (const message of manifestErrors) console.error(`ERROR: ${message}`);
  process.exitCode = 1;
} else {
  const [{ articles, errors: articleErrors }, { tools, errors: toolErrors }] = await Promise.all([
    loadArticles(rootDir),
    loadTools(rootDir)
  ]);
  const loadErrors = [...articleErrors, ...toolErrors];
  if (loadErrors.length) {
    for (const message of loadErrors) console.error(`ERROR: ${message}`);
    process.exitCode = 1;
  } else {
    const dataErrors = [];
    for (const relPath of await discoverPageDataFiles(rootDir, PAGES)) {
      const { error } = await loadPageData(rootDir, relPath);
      if (error) dataErrors.push(error);
    }
    if (dataErrors.length) {
      for (const message of dataErrors) console.error(`ERROR: ${message}`);
      process.exitCode = 1;
    } else {
      try {
        await build(articles, tools);
      } catch (error) {
        console.error(`ERROR: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
}
