import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  HOME_ARTICLE_COUNT,
  PAGE_SIZE,
  SITE_URL,
  escapeHtml,
  escapeXml,
  formatDateCN,
  latestUpdate,
  loadArticles,
  renderContentHtml,
  toIndexEntry
} from './lib.mjs';

const root = resolve(import.meta.dirname, '..');
const HOME_START = '<!-- HOME_ARTICLES_START -->';
const HOME_END = '<!-- HOME_ARTICLES_END -->';
const ARCHIVE_START = '<!-- ARTICLE_CARDS_START -->';
const ARCHIVE_END = '<!-- ARTICLE_CARDS_END -->';

const articleUrl = (slug) => `${SITE_URL}/article.html?slug=${encodeURIComponent(slug)}`;
const rfcDate = (date) => new Date(`${date}T00:00:00Z`).toUTCString();

function coverImgAttrs(article, className, sizes) {
  const hasThumb = Boolean(article.coverThumb);
  const src = article.coverThumb || article.cover;
  const attrs = [`class="${className}"`, `src="${escapeHtml(src)}"`];
  if (hasThumb) {
    attrs.push(`srcset="${escapeHtml(article.coverThumb)} 480w, ${escapeHtml(article.cover)} 1600w"`);
    attrs.push(`sizes="${sizes}"`);
  }
  attrs.push(`width="${hasThumb ? 480 : 1600}"`);
  attrs.push(`height="${hasThumb ? 270 : 900}"`);
  attrs.push(`alt="${escapeHtml(article.coverAlt || article.title)}"`);
  attrs.push('loading="lazy"');
  attrs.push('decoding="async"');
  return attrs.join(' ');
}

function renderHomeCard(article) {
  const href = `/article.html?slug=${encodeURIComponent(article.slug)}`;
  const lines = [`<a class="home-article" href="${href}">`];
  if (article.cover) {
    const sizes = '(max-width: 480px) 48px, (max-width: 760px) 54px, (max-width: 1024px) 64px, 70px';
    lines.push(`  <img ${coverImgAttrs(article, 'home-article-cover', sizes)}>`);
  }
  lines.push(`  <time datetime="${escapeHtml(article.date)}">${escapeHtml(article.date.replaceAll('-', '.'))}</time>`);
  lines.push(`  <div><h3>${escapeHtml(article.title)}</h3><p class="home-article-summary">${escapeHtml(article.summary)}</p></div>`);
  lines.push(`  <span class="home-article-category">${escapeHtml(article.category)}</span>`);
  lines.push('  <span class="home-article-arrow" aria-hidden="true">→</span>');
  lines.push('</a>');
  return lines.join('\n');
}

function renderArchiveCard(article) {
  const href = `/article.html?slug=${encodeURIComponent(article.slug)}`;
  const lines = [
    `<article class="article-card"><a class="article-card-link" href="${href}" aria-label="阅读文章：${escapeHtml(article.title)}">`
  ];
  if (article.cover) {
    lines.push(`  <img ${coverImgAttrs(article, 'article-card-cover', '(max-width: 760px) 96vw, 420px')}>`);
  }
  lines.push(`  <div class="article-card-top"><span class="article-card-category">${escapeHtml(article.category)}</span><time datetime="${escapeHtml(article.date)}">发表于 ${escapeHtml(formatDateCN(article.date))}</time></div>`);
  lines.push(`  <h2>${escapeHtml(article.title)}</h2>`);
  lines.push(`  <p class="article-card-summary">${escapeHtml(article.summary)}</p>`);
  const tags = article.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  const counts = article.mediaCounts;
  const mediaLabel = [
    counts.images ? `${counts.images} 图` : '',
    counts.videos ? `${counts.videos} 视频` : ''
  ].filter(Boolean).join(' · ');
  const minutes = article.readingTimeMinutes || 1;
  const readTime = mediaLabel ? `${mediaLabel} · ${minutes} 分钟阅读` : `${minutes} 分钟阅读`;
  const updatedTitle = article.updatedAt && article.updatedAt > article.date
    ? ` title="最后更新：${escapeHtml(formatDateCN(article.updatedAt))}"`
    : '';
  lines.push(`  <div class="article-card-bottom"><div class="tag-list">${tags}</div><span class="read-time"${updatedTitle}>${escapeHtml(readTime)}</span></div>`);
  lines.push('</a></article>');
  return lines.join('\n');
}

function injectRegion(html, startMarker, endMarker, content, label) {
  const startIndex = html.indexOf(startMarker);
  if (startIndex === -1) throw new Error(`${label}: missing ${startMarker}`);
  const endIndex = html.indexOf(endMarker, startIndex + startMarker.length);
  if (endIndex === -1) throw new Error(`${label}: missing ${endMarker}`);
  if (html.indexOf(startMarker, startIndex + startMarker.length) !== -1) {
    throw new Error(`${label}: duplicate ${startMarker}`);
  }
  if (html.indexOf(endMarker, endIndex + endMarker.length) !== -1) {
    throw new Error(`${label}: duplicate ${endMarker}`);
  }
  const newline = html.includes('\r\n') ? '\r\n' : '\n';
  const lineStart = html.lastIndexOf('\n', endIndex) + 1;
  const indentBeforeEnd = html.slice(lineStart, endIndex);
  const indent = /^[ \t]*$/.test(indentBeforeEnd) ? indentBeforeEnd : '';
  const lines = content.split(/\r?\n/);
  const body = lines.map((line) => `${indent}${line}`).join(newline);
  const head = html.slice(0, startIndex + startMarker.length);
  const tail = html.slice(endIndex);
  return `${head}${newline}${body}${newline}${indent}${tail}`;
}

async function build(rootDir, articles) {
  const updatedAt = latestUpdate(articles);
  const index = {
    updatedAt,
    articles: articles.map(toIndexEntry)
  };
  const indexJson = `${JSON.stringify(index, null, 2)}\n`;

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
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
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

  const fixedPaths = ['/', '/articles/', '/games/', '/tools/', '/about/'];
  const sitemapUrls = [
    ...fixedPaths.map((path) => `${SITE_URL}${path}`),
    ...articles.map((article) => articleUrl(article.slug))
  ].map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`;

  const indexPath = resolve(rootDir, 'index.html');
  const archivePath = resolve(rootDir, 'articles/index.html');
  const indexHtml = await readFile(indexPath, 'utf8');
  const archiveHtml = await readFile(archivePath, 'utf8');

  const homeArticles = articles.slice(0, HOME_ARTICLE_COUNT);
  const homeContent = homeArticles.length
    ? homeArticles.map(renderHomeCard).join('\n')
    : '<p class="empty-state">还没有发布文章，稍后再来看看。</p>';
  const archiveArticles = articles.slice(0, PAGE_SIZE);
  const archiveContent = archiveArticles.length
    ? archiveArticles.map(renderArchiveCard).join('\n')
    : '<p class="empty-state">文章目录还是空的。</p>';

  const nextIndexHtml = injectRegion(indexHtml, HOME_START, HOME_END, homeContent, 'index.html');
  const nextArchiveHtml = injectRegion(archiveHtml, ARCHIVE_START, ARCHIVE_END, archiveContent, 'articles/index.html');

  const outputs = [
    [resolve(rootDir, 'data/articles-index.json'), indexJson],
    [resolve(rootDir, 'feed.xml'), rss],
    [resolve(rootDir, 'sitemap.xml'), sitemap],
    [indexPath, nextIndexHtml],
    [archivePath, nextArchiveHtml]
  ];
  const pending = [];
  try {
    for (const [targetPath, content] of outputs) {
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
    `build-articles: ${articles.length} article(s) loaded; updated data/articles-index.json, feed.xml, sitemap.xml; ` +
    `injected ${homeArticles.length} home card(s) and ${archiveArticles.length} archive card(s).`
  );
}

const { articles, errors } = await loadArticles(root);
if (errors.length) {
  for (const message of errors) console.error(`ERROR: ${message}`);
  process.exitCode = 1;
} else {
  try {
    await build(root, articles);
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  }
}
