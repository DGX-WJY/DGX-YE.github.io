import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const feedPath = resolve(root, 'data/articles.json');
const feed = JSON.parse(await readFile(feedPath, 'utf8'));

if (!feed || !Array.isArray(feed.articles)) {
  throw new Error('data/articles.json must contain an articles array');
}

const seenSlugs = new Set();
const imageExtensions = new Set(['.avif', '.gif', '.jpeg', '.jpg', '.png', '.webp']);
const videoExtensions = new Set(['.mp4', '.ogg', '.webm']);
const imageMaxBytes = 350 * 1024;
const videoMaxBytes = 12 * 1024 * 1024;
const siteUrl = 'https://www.yehack.com';
const validMediaUrl = (value) => {
  if (typeof value !== 'string' || value.includes('\\') || /[\u0000-\u001f]/.test(value)) return false;
  if (value.startsWith('/') && !value.startsWith('//')) {
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    } catch {
      return false;
    }
    return decodedPath.startsWith('/assets/data-meta/') &&
      !decodedPath.includes('\\') &&
      !/[\u0000-\u001f]/.test(decodedPath) &&
      !decodedPath.split('/').includes('..');
  }
  return false;
};
const mediaExtension = (value) => {
  try {
    return extname(new URL(value, siteUrl).pathname).toLowerCase();
  } catch {
    return '';
  }
};
const validateMediaAsset = async (value, type, slug) => {
  const decodedPath = decodeURIComponent(new URL(value, siteUrl).pathname);
  const path = resolve(root, decodedPath.slice(1));
  let assetStat;
  try {
    assetStat = await stat(path);
  } catch {
    throw new Error(`Article ${slug} references a missing media asset: ${decodedPath}`);
  }
  const maxBytes = type === 'video' ? videoMaxBytes : imageMaxBytes;
  if (!assetStat.isFile() || assetStat.size === 0 || assetStat.size > maxBytes) {
    throw new Error(`Article ${slug} media asset exceeds the ${maxBytes} byte ${type} limit: ${decodedPath}`);
  }
};

for (const article of feed.articles) {
  if (!article || typeof article.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) {
    throw new Error(`Invalid article slug: ${article?.slug}`);
  }
  if (seenSlugs.has(article.slug)) throw new Error(`Duplicate article slug: ${article.slug}`);
  seenSlugs.add(article.slug);
  if (!article.title || !article.summary || !Array.isArray(article.content) || !Array.isArray(article.tags)) {
    throw new Error(`Article ${article.slug} is missing required content`);
  }
  if (article.cover && (!validMediaUrl(article.cover) || !imageExtensions.has(mediaExtension(article.cover)))) {
    throw new Error(`Article ${article.slug} has an invalid cover image`);
  }
  if (article.cover) await validateMediaAsset(article.cover, 'image', article.slug);
  for (const block of article.content) {
    if (typeof block === 'string') continue;
    if (!block || typeof block !== 'object') throw new Error(`Article ${article.slug} has an invalid content block`);
    if (['paragraph', 'heading', 'quote'].includes(block.type)) {
      if (typeof block.text !== 'string' || !block.text.trim()) throw new Error(`Article ${article.slug} has an empty ${block.type} block`);
      if (block.type === 'heading' && ![2, 3].includes(block.level || 2)) throw new Error(`Article ${article.slug} has an invalid heading level`);
    } else if (block.type === 'list') {
      if (!Array.isArray(block.items) || !block.items.length || !block.items.every((item) => typeof item === 'string')) {
        throw new Error(`Article ${article.slug} has an invalid list block`);
      }
    } else if (block.type === 'image' || block.type === 'video') {
      const extensions = block.type === 'image' ? imageExtensions : videoExtensions;
      if (!validMediaUrl(block.src) || !extensions.has(mediaExtension(block.src))) {
        throw new Error(`Article ${article.slug} has an invalid ${block.type} source`);
      }
      await validateMediaAsset(block.src, block.type, article.slug);
      if (block.type === 'image' && (typeof block.alt !== 'string' || !block.alt.trim())) {
        throw new Error(`Article ${article.slug} image blocks require alt text`);
      }
      if (block.poster && (!validMediaUrl(block.poster) || !imageExtensions.has(mediaExtension(block.poster)))) {
        throw new Error(`Article ${article.slug} has an invalid video poster`);
      }
      if (block.poster) await validateMediaAsset(block.poster, 'image', article.slug);
    } else {
      throw new Error(`Article ${article.slug} has an unsupported content block type`);
    }
  }
}

const articles = feed.articles.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[character]);
const escapeXml = (value) => escapeHtml(value);
const articlePath = (slug) => `/articles/${encodeURIComponent(slug)}/`;
const dateText = (date) => new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
const rfcDate = (date) => new Date(`${date}T00:00:00Z`).toUTCString();
const blockText = (block) => {
  if (typeof block === 'string') return block;
  if (block.type === 'list') return block.items.join(' ');
  return ['paragraph', 'heading', 'quote'].includes(block.type) ? block.text : '';
};
const readingTime = (blocks) => {
  const text = blocks.map(blockText).join(' ');
  const cjkCharacters = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return Math.max(1, Math.ceil(cjkCharacters / 300 + words / 200));
};
const mediaCounts = (blocks) => blocks.reduce((counts, block) => {
  if (typeof block !== 'string' && block.type === 'image') counts.images += 1;
  if (typeof block !== 'string' && block.type === 'video') counts.videos += 1;
  return counts;
}, { images: 0, videos: 0 });
const mediaUrl = (src, absolute = false) => absolute && src.startsWith('/') ? `${siteUrl}${src}` : src;
const renderBlock = (block, absoluteMedia) => {
  if (typeof block === 'string' || block.type === 'paragraph') {
    const text = typeof block === 'string' ? block : block.text;
    return `<p>${escapeHtml(text)}</p>`;
  }
  if (block.type === 'heading') return `<h${block.level || 2}>${escapeHtml(block.text)}</h${block.level || 2}>`;
  if (block.type === 'quote') return `<blockquote>${escapeHtml(block.text)}</blockquote>`;
  if (block.type === 'list') {
    const tag = block.ordered ? 'ol' : 'ul';
    const items = block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
    return `<${tag}>${items}</${tag}>`;
  }
  const caption = block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : '';
  const src = escapeHtml(mediaUrl(block.src, absoluteMedia));
  if (block.type === 'image') {
    return `<figure class="article-media article-image"><button class="media-trigger media-trigger-image" type="button" data-media-preview="image" data-media-src="${src}" data-media-title="${escapeHtml(block.alt)}" data-media-caption="${escapeHtml(block.caption || '')}" aria-label="查看大图：${escapeHtml(block.alt)}"><img src="${src}" alt="${escapeHtml(block.alt)}" loading="lazy" decoding="async" width="1600" height="900"><span class="media-trigger-hint" aria-hidden="true">查看大图 ↗</span></button>${caption}</figure>`;
  }
  const poster = block.poster
    ? `<img src="${escapeHtml(mediaUrl(block.poster, absoluteMedia))}" alt="" loading="lazy" decoding="async" width="1600" height="900">`
    : '<span class="media-video-placeholder" aria-hidden="true">VIDEO</span>';
  return `<figure class="article-media article-video"><button class="media-trigger media-trigger-video" type="button" data-media-preview="video" data-media-src="${src}" data-media-poster="${escapeHtml(block.poster ? mediaUrl(block.poster, absoluteMedia) : '')}" data-media-title="${escapeHtml(block.caption || '视频预览')}" data-media-caption="${escapeHtml(block.caption || '')}" aria-label="打开视频：${escapeHtml(block.caption || '视频预览')}">${poster}<span class="media-play-icon" aria-hidden="true">▶</span><span class="media-trigger-hint" aria-hidden="true">点击播放视频 ↗</span></button>${caption}</figure>`;
};
const renderContent = (blocks, absoluteMedia = false) => {
  const sections = [[]];
  for (const block of blocks) {
    if (typeof block !== 'string' && block.type === 'heading' && (block.level || 2) === 2 && sections.at(-1).length) {
      sections.push([]);
    }
    sections.at(-1).push(block);
  }
  return sections.map((section, index) => {
    const headingId = `article-section-title-${index + 1}`;
    const content = section.map((block) => renderBlock(block, absoluteMedia)).join('\n      ');
    const label = typeof section[0] !== 'string' && section[0].type === 'heading' && (section[0].level || 2) === 2
      ? ` aria-labelledby="${headingId}"`
      : '';
    const heading = label ? content.replace('<h2>', `<h2 id="${headingId}">`) : content;
    return `<section class="article-section"${label}>\n      ${heading}\n      </section>`;
  }).join('\n      ');
};
const header = `<header class="site-header">
  <a class="brand" href="/" aria-label="Yehack 首页"><img src="/assets/brand/yehack.png" alt=""><span>YEHACK<small>PLAY · MAKE · WRITE</small></span></a>
  <nav class="primary-nav" id="primary-nav" aria-label="主导航"><a href="/" data-nav="home">首页</a><a href="/articles/" data-nav="articles" aria-current="page">文章</a><a href="/games/" data-nav="games">游戏</a><a href="/tools/" data-nav="tools">工具</a><a href="/about/" data-nav="about">关于</a></nav>
  <div class="header-actions"><button class="background-toggle" type="button" aria-label="更换背景插画" title="更换背景插画"><span aria-hidden="true">▧</span></button><button class="style-toggle" type="button" aria-label="切换页面风格" title="切换页面风格"><span aria-hidden="true">Aa</span></button><button class="theme-toggle" type="button" aria-label="切换浅色主题" title="切换明暗主题"><span aria-hidden="true">◐</span></button><button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-nav">菜单</button></div>
</header>`;
const footer = `<footer class="site-footer wrap"><a class="footer-brand" href="/">YEHACK / JOURNAL</a><span>BUILD SLOWLY · SHARE OPENLY</span><div><a href="/feed.xml">RSS</a><a href="https://github.com/DGX-WJY/DGX-YE.github.io" rel="noopener noreferrer">GitHub ↗</a></div></footer>`;

const index = {
  updatedAt: feed.updatedAt || '',
  articles: articles.map(({ content, ...metadata }) => ({
    ...metadata,
    mediaCounts: mediaCounts(content),
    readingTimeMinutes: readingTime(content)
  }))
};
await writeFile(resolve(root, 'data/articles-index.json'), `${JSON.stringify(index, null, 2)}\n`);

const archivePath = resolve(root, 'articles/index.html');
const archiveHtml = await readFile(archivePath, 'utf8');
const archiveCards = articles.map((article) => {
  const date = dateText(article.date);
  const minutes = readingTime(article.content);
  const counts = mediaCounts(article.content);
  const tags = article.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  return `      <article class="article-card"><a class="article-card-link" href="${articlePath(article.slug)}" aria-label="阅读文章：${escapeHtml(article.title)}">
        ${article.cover ? `<img class="article-card-cover" src="${escapeHtml(article.cover)}" alt="${escapeHtml(article.coverAlt || article.title)}" loading="lazy" decoding="async" width="1600" height="900">` : ''}
        <div class="article-card-top"><span class="article-card-category">${escapeHtml(article.category)}</span><time datetime="${escapeHtml(article.date)}">发表于 ${date}</time></div>
        <h2>${escapeHtml(article.title)}</h2><p class="article-card-summary">${escapeHtml(article.summary)}</p>
        <div class="article-card-bottom"><div class="tag-list">${tags}</div><span class="read-time">${counts.images ? `${counts.images} 图 · ` : ''}${counts.videos ? `${counts.videos} 视频 · ` : ''}${minutes} 分钟阅读</span></div>
      </a></article>`;
}).join('\n');
const marker = /<!-- ARTICLE_CARDS_START -->[\s\S]*?<!-- ARTICLE_CARDS_END -->/;
if (!marker.test(archiveHtml)) throw new Error('Article archive is missing its generated-card markers');
await writeFile(archivePath, archiveHtml.replace(marker, `<!-- ARTICLE_CARDS_START -->\n${archiveCards}\n      <!-- ARTICLE_CARDS_END -->`));

for (const [position, article] of articles.entries()) {
  const previous = articles[position + 1];
  const next = articles[position - 1];
  const canonical = `${siteUrl}${articlePath(article.slug)}`;
  const readMinutes = readingTime(article.content);
  const updatedAt = article.updatedAt && article.updatedAt > article.date ? article.updatedAt : '';
  const tags = article.tags.map((tag) => `<span>#${escapeHtml(tag)}</span>`).join('');
  const bodyContent = renderContent(article.content);
  const coverUrl = article.cover ? `${siteUrl}${article.cover}` : '';
  const neighbors = [
    previous && `<a class="neighbor-link neighbor-previous" href="${articlePath(previous.slug)}"><span>上一篇</span><strong>${escapeHtml(previous.title)}</strong></a>`,
    next && `<a class="neighbor-link neighbor-next" href="${articlePath(next.slug)}"><span>下一篇</span><strong>${escapeHtml(next.title)}</strong></a>`
  ].filter(Boolean).join('\n      ');
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.summary,
    datePublished: article.date,
    dateModified: updatedAt || article.date,
    author: { '@type': 'Person', name: 'Yehack' },
    mainEntityOfPage: canonical,
    ...(coverUrl ? { image: coverUrl } : {})
  };
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#10120f">
  <meta name="description" content="${escapeHtml(article.summary)}">
  <link rel="canonical" href="${canonical}"><link rel="icon" href="/assets/brand/yehack.png"><link rel="alternate" type="application/rss+xml" title="Yehack Journal" href="/feed.xml">
  <link rel="stylesheet" href="/css/site.css?v=20261006-13"><link rel="stylesheet" href="/css/article.css?v=20261105-3">
  <title>${escapeHtml(article.title)} — Yehack</title>
  <script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>
  <script src="/js/site.js?v=20261006-13" defer></script><script src="/js/reader.js?v=20261105-3" defer></script>
</head>
<body data-page="articles" class="reader-page">
  <div class="ambient-background" aria-hidden="true"></div><span class="style-announcement" aria-live="polite" data-style-announcement></span>
  <div class="reading-progress" data-progress></div><button class="pixel-pet" type="button" data-pixel-pet aria-label="像素小宠物；点击让它弹飞"><img src="https://imgs.qiubiaoqing.com/qiubiaoqing/user_pre_up_imgs/680bc2ff24921rFs.gif" alt="" referrerpolicy="no-referrer"></button>
  ${header}
  <main id="main" class="reader-wrap">
    <a class="back-link" href="/articles/">← 返回文章归档</a>
    <article class="article-reader">
      <header><p class="eyebrow">${escapeHtml(article.category)}</p><h1>${escapeHtml(article.title)}</h1><p class="article-summary">${escapeHtml(article.summary)}</p>
        ${article.cover ? `<figure class="article-cover"><button class="media-trigger media-trigger-image" type="button" data-media-preview="image" data-media-src="${escapeHtml(article.cover)}" data-media-title="${escapeHtml(article.coverAlt || article.title)}" data-media-caption="${escapeHtml(article.coverAlt || article.title)}" aria-label="查看文章封面大图：${escapeHtml(article.coverAlt || article.title)}"><img class="article-reader-cover" src="${escapeHtml(article.cover)}" alt="${escapeHtml(article.coverAlt || article.title)}" width="1600" height="900" fetchpriority="high" decoding="async"><span class="media-trigger-hint" aria-hidden="true">查看封面大图 ↗</span></button></figure>` : ''}
        <div class="article-meta"><span>发表于 <time datetime="${escapeHtml(article.date)}">${dateText(article.date)}</time></span>${updatedAt ? `<span>更新于 <time datetime="${escapeHtml(updatedAt)}">${dateText(updatedAt)}</time></span>` : ''}<span>${readMinutes} 分钟阅读</span>${tags}</div>
      </header>
      <div class="article-reader-body">
      ${bodyContent}
      </div>
      <div class="article-end"><button type="button" data-copy-link>复制文章链接</button><button type="button" data-print>打印 / 保存 PDF</button></div>
    </article>
    <nav class="article-neighbors" aria-label="上一篇和下一篇">${neighbors}</nav>
    <section class="discussion-box"><p class="eyebrow">DISCUSSION</p><h2>想继续聊聊？</h2><p>欢迎到 GitHub Discussions 留下补充、问题或不同看法。</p><a class="text-link" href="https://github.com/DGX-WJY/DGX-YE.github.io/discussions" target="_blank" rel="noopener noreferrer">前往讨论区 <span aria-hidden="true">↗</span></a></section>
  </main>
  ${footer}
</body>
</html>
`;
  const outputPath = resolve(root, `articles/${article.slug}/index.html`);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html);
}

const feedItems = articles.map((article) => {
  const url = `${siteUrl}${articlePath(article.slug)}`;
  return `    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${url}</link>
      <guid>${url}</guid>
      <pubDate>${rfcDate(article.date)}</pubDate>
      <description>${escapeXml(article.summary)}</description>
      <content:encoded>${escapeXml(renderContent(article.content, true))}</content:encoded>
    </item>`;
}).join('\n');
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Yehack / Play · Make · Write</title>
    <link>${siteUrl}/articles/</link>
    <description>游戏、工具与构建记录。</description>
    <language>zh-CN</language>
    <lastBuildDate>${rfcDate(feed.updatedAt || articles[0]?.date || '2026-01-01')}</lastBuildDate>
${feedItems}
  </channel>
</rss>
`;
await writeFile(resolve(root, 'feed.xml'), rss);

const fixedPaths = ['/', '/articles/', '/games/', '/tools/', '/about/'];
const sitemapUrls = [
  ...fixedPaths.map((path) => `${siteUrl}${path}`),
  ...articles.map((article) => `${siteUrl}${articlePath(article.slug)}`)
].map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
await writeFile(resolve(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls}
</urlset>
`);

console.log(`Generated ${articles.length} static article pages, an archive index, RSS, and sitemap.`);
