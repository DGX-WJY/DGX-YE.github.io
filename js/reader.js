import { $, el } from './utils.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SITE_URL = 'https://www.yehack.com';
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' });
const root = $('[data-reader-root]');
const progress = $('[data-progress]');

let mediaDialog;
let mediaStage;
let mediaTitle;
let mediaCaption;
let pageScrollY = 0;
let bodyStyles;
let rootOverflow;

function formatDate(value) {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}

function blockText(block) {
  if (typeof block === 'string') return block;
  if (!block || typeof block !== 'object') return '';
  if (block.type === 'list') return Array.isArray(block.items) ? block.items.join(' ') : '';
  return ['paragraph', 'heading', 'quote'].includes(block.type) && typeof block.text === 'string' ? block.text : '';
}

function readingTime(blocks) {
  const text = blocks.map(blockText).join(' ');
  const cjkCharacters = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return Math.max(1, Math.ceil(cjkCharacters / 300 + words / 200));
}

function resolveMedia(slug, value) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\\') || /[\u0000-\u001f]/.test(value)) return null;
  try {
    const base = `${window.location.origin}/articles/${slug}/`;
    const url = new URL(value, base);
    const prefix = `/articles/${slug}/`;
    if (url.origin !== window.location.origin) return null;
    if (!url.pathname.startsWith(prefix)) return null;
    const decoded = decodeURIComponent(url.pathname);
    if (!decoded.startsWith(prefix) || decoded.split('/').includes('..')) return null;
    return `${url.pathname}${url.search}`;
  } catch (error) {
    return null;
  }
}

function isHeading2(block) {
  return Boolean(block) && typeof block === 'object' && block.type === 'heading' && (block.level || 2) === 2;
}

function renderCodeBlock(block) {
  if (typeof block.code !== 'string') return null;
  const pre = el('pre', 'article-code');
  let languageClass = '';
  if (typeof block.lang === 'string' && block.lang.trim()) {
    const lang = block.lang.trim().toLowerCase();
    if (/^[a-z0-9+#._-]+$/.test(lang)) languageClass = `language-${lang}`;
  }
  pre.append(el('code', languageClass, block.code));
  return pre;
}

function renderImageBlock(block, slug) {
  const alt = typeof block.alt === 'string' ? block.alt : '';
  const src = resolveMedia(slug, block.src);
  if (!alt.trim() || !src) {
    console.warn('[Reader] Skipped an invalid image block.');
    return null;
  }
  const caption = typeof block.caption === 'string' ? block.caption : '';
  const figure = el('figure', 'article-media article-image');
  const trigger = el('button', 'media-trigger media-trigger-image');
  trigger.type = 'button';
  trigger.dataset.mediaPreview = 'image';
  trigger.dataset.mediaSrc = src;
  trigger.dataset.mediaTitle = alt;
  trigger.dataset.mediaCaption = caption;
  trigger.setAttribute('aria-label', `查看大图：${alt}`);
  const img = el('img');
  img.src = src;
  img.alt = alt;
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  img.setAttribute('width', '1600');
  img.setAttribute('height', '900');
  const hint = el('span', 'media-trigger-hint', '查看大图 ↗');
  hint.setAttribute('aria-hidden', 'true');
  trigger.append(img, hint);
  figure.append(trigger);
  if (caption) figure.append(el('figcaption', '', caption));
  return figure;
}

function renderVideoBlock(block, slug) {
  const src = resolveMedia(slug, block.src);
  if (!src) {
    console.warn('[Reader] Skipped an invalid video block.');
    return null;
  }
  const caption = typeof block.caption === 'string' ? block.caption : '';
  const posterSrc = block.poster ? resolveMedia(slug, block.poster) : null;
  const title = caption || '视频预览';
  const figure = el('figure', 'article-media article-video');
  const trigger = el('button', 'media-trigger media-trigger-video');
  trigger.type = 'button';
  trigger.dataset.mediaPreview = 'video';
  trigger.dataset.mediaSrc = src;
  trigger.dataset.mediaPoster = posterSrc || '';
  trigger.dataset.mediaTitle = title;
  trigger.dataset.mediaCaption = caption;
  trigger.setAttribute('aria-label', `打开视频：${title}`);
  if (posterSrc) {
    const poster = el('img');
    poster.src = posterSrc;
    poster.alt = '';
    poster.setAttribute('loading', 'lazy');
    poster.setAttribute('decoding', 'async');
    poster.setAttribute('width', '1600');
    poster.setAttribute('height', '900');
    trigger.append(poster);
  } else {
    const placeholder = el('span', 'media-video-placeholder', 'VIDEO');
    placeholder.setAttribute('aria-hidden', 'true');
    trigger.append(placeholder);
  }
  const playIcon = el('span', 'media-play-icon', '▶');
  playIcon.setAttribute('aria-hidden', 'true');
  const hint = el('span', 'media-trigger-hint', '点击播放视频 ↗');
  hint.setAttribute('aria-hidden', 'true');
  trigger.append(playIcon, hint);
  figure.append(trigger);
  if (caption) figure.append(el('figcaption', '', caption));
  return figure;
}

function renderBlock(block, slug) {
  if (typeof block === 'string') return el('p', '', block);
  if (!block || typeof block !== 'object') return null;
  if (block.type === 'paragraph') {
    return typeof block.text === 'string' ? el('p', '', block.text) : null;
  }
  if (block.type === 'heading') {
    if (typeof block.text !== 'string') return null;
    const level = block.level === 3 ? 3 : 2;
    return el(`h${level}`, '', block.text);
  }
  if (block.type === 'quote') {
    return typeof block.text === 'string' ? el('blockquote', '', block.text) : null;
  }
  if (block.type === 'list') {
    if (!Array.isArray(block.items)) return null;
    const list = el(block.ordered ? 'ol' : 'ul');
    block.items.forEach((item) => {
      if (typeof item === 'string') list.append(el('li', '', item));
    });
    return list;
  }
  if (block.type === 'image') return renderImageBlock(block, slug);
  if (block.type === 'video') return renderVideoBlock(block, slug);
  if (block.type === 'code') return renderCodeBlock(block);
  console.warn('[Reader] Unsupported content block type.', block.type);
  return null;
}

function buildSections(blocks, slug) {
  const groups = [[]];
  blocks.forEach((block) => {
    if (isHeading2(block) && groups[groups.length - 1].length) groups.push([]);
    groups[groups.length - 1].push(block);
  });
  return groups.map((group, index) => {
    const section = el('section', 'article-section');
    const headingId = `article-section-title-${index + 1}`;
    const hasHeading = group.length > 0 && isHeading2(group[0]);
    if (hasHeading) section.setAttribute('aria-labelledby', headingId);
    group.forEach((block, blockIndex) => {
      const node = renderBlock(block, slug);
      if (!node) return;
      if (hasHeading && blockIndex === 0) node.id = headingId;
      section.append(node);
    });
    return section;
  });
}

function buildHeader(slug, article, readMinutes) {
  const header = el('header');
  header.append(
    el('p', 'eyebrow', article.category),
    el('h1', '', article.title),
    el('p', 'article-summary', article.summary)
  );
  const coverSrc = article.cover ? resolveMedia(slug, article.cover) : null;
  const coverAlt = typeof article.coverAlt === 'string' && article.coverAlt.trim()
    ? article.coverAlt : article.title;
  if (coverSrc) {
    const figure = el('figure', 'article-cover');
    const trigger = el('button', 'media-trigger media-trigger-image');
    trigger.type = 'button';
    trigger.dataset.mediaPreview = 'image';
    trigger.dataset.mediaSrc = coverSrc;
    trigger.dataset.mediaTitle = coverAlt;
    trigger.dataset.mediaCaption = coverAlt;
    trigger.setAttribute('aria-label', `查看文章封面大图：${coverAlt}`);
    const img = el('img', 'article-reader-cover');
    img.src = coverSrc;
    img.alt = coverAlt;
    img.setAttribute('width', '1600');
    img.setAttribute('height', '900');
    img.setAttribute('loading', 'eager');
    img.setAttribute('fetchpriority', 'high');
    img.setAttribute('decoding', 'async');
    const hint = el('span', 'media-trigger-hint', '查看封面大图 ↗');
    hint.setAttribute('aria-hidden', 'true');
    trigger.append(img, hint);
    figure.append(trigger);
    header.append(figure);
  }
  const meta = el('div', 'article-meta');
  const published = el('span');
  const publishedTime = el('time', '', formatDate(article.date));
  publishedTime.dateTime = article.date;
  published.append('发表于 ', publishedTime);
  meta.append(published);
  if (article.updatedAt && article.updatedAt > article.date) {
    const updated = el('span');
    const updatedTime = el('time', '', formatDate(article.updatedAt));
    updatedTime.dateTime = article.updatedAt;
    updated.append('更新于 ', updatedTime);
    meta.append(updated);
  }
  if (readMinutes > 0) meta.append(el('span', '', `${readMinutes} 分钟阅读`));
  article.tags.forEach((tag) => meta.append(el('span', '', `#${tag}`)));
  header.append(meta);
  return { header, coverSrc };
}

function buildArticle(slug, article, index) {
  const indexEntry = index && Array.isArray(index.articles)
    ? index.articles.find((item) => item && item.slug === slug)
    : null;
  let readMinutes = 0;
  if (indexEntry && Number.isFinite(indexEntry.readingTimeMinutes) && indexEntry.readingTimeMinutes > 0) {
    readMinutes = indexEntry.readingTimeMinutes;
  } else if (index) {
    readMinutes = readingTime(article.content);
  }
  const articleElement = el('article', 'article-reader');
  const { header, coverSrc } = buildHeader(slug, article, readMinutes);
  articleElement.append(header);
  const body = el('div', 'article-reader-body');
  buildSections(article.content, slug).forEach((section) => body.append(section));
  articleElement.append(body);
  const end = el('div', 'article-end');
  const copyButton = el('button', '', '复制文章链接');
  copyButton.type = 'button';
  copyButton.dataset.copyLink = '';
  const printButton = el('button', '', '打印 / 保存 PDF');
  printButton.type = 'button';
  printButton.dataset.print = '';
  end.append(copyButton, printButton);
  articleElement.append(end);
  return { articleElement, coverSrc };
}

function buildNeighborLink(item, direction) {
  const link = el('a', `neighbor-link neighbor-${direction}`);
  link.href = `/article.html?slug=${encodeURIComponent(item.slug)}`;
  link.append(
    el('span', '', direction === 'previous' ? '上一篇' : '下一篇'),
    el('strong', '', item.title)
  );
  return link;
}

function buildNeighbors(slug, index) {
  if (!index || !Array.isArray(index.articles)) return null;
  const ordered = index.articles
    .filter((item) => item && typeof item.slug === 'string' && typeof item.title === 'string' &&
      typeof item.date === 'string' && !Number.isNaN(Date.parse(item.date)))
    .slice()
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const position = ordered.findIndex((item) => item.slug === slug);
  if (position < 0) return null;
  const previous = ordered[position + 1];
  const next = ordered[position - 1];
  if (!previous && !next) return null;
  const nav = el('nav', 'article-neighbors');
  nav.setAttribute('aria-label', '上一篇和下一篇');
  if (previous) nav.append(buildNeighborLink(previous, 'previous'));
  if (next) nav.append(buildNeighborLink(next, 'next'));
  return nav;
}

function buildDiscussion() {
  const section = el('section', 'discussion-box');
  section.append(
    el('p', 'eyebrow', 'DISCUSSION'),
    el('h2', '', '想继续聊聊？'),
    el('p', '', '欢迎到 GitHub Discussions 留下补充、问题或不同看法。')
  );
  const link = el('a', 'text-link', '前往讨论区 ');
  link.href = 'https://github.com/DGX-WJY/DGX-YE.github.io/discussions';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const arrow = el('span', '', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow);
  section.append(link);
  return section;
}

function updateSeo(slug, article, coverSrc) {
  document.title = `${article.title} — Yehack`;
  let description = document.querySelector('meta[name="description"]');
  if (!description) {
    description = el('meta');
    description.setAttribute('name', 'description');
    document.head.append(description);
  }
  description.setAttribute('content', article.summary);

  const canonicalUrl = `${SITE_URL}/article.html?slug=${encodeURIComponent(slug)}`;
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = el('link');
    canonical.rel = 'canonical';
    document.head.append(canonical);
  }
  canonical.href = canonicalUrl;

  document.querySelectorAll('script[type="application/ld+json"][data-article-seo]').forEach((node) => node.remove());
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.summary,
    datePublished: article.date,
    dateModified: article.updatedAt && article.updatedAt > article.date ? article.updatedAt : article.date,
    author: { '@type': 'Person', name: 'Yehack' },
    mainEntityOfPage: canonicalUrl,
    ...(coverSrc ? { image: `${SITE_URL}${coverSrc}` } : {})
  };
  const script = el('script');
  script.type = 'application/ld+json';
  script.dataset.articleSeo = 'true';
  script.textContent = JSON.stringify(structuredData).replace(/</g, '\\u003c');
  document.head.append(script);
}

function updateProgress() {
  if (!progress) return;
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const percent = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
  progress.style.width = `${Math.min(100, Math.max(0, percent))}%`;
}

function preloadCover(slug, article) {
  const coverSrc = article.cover ? resolveMedia(slug, article.cover) : null;
  if (!coverSrc) return;
  const href = new URL(coverSrc, window.location.origin).href;
  const existing = document.head.querySelectorAll('link[rel="preload"][as="image"]');
  for (const link of existing) {
    if (link.getAttribute('href') === href) return;
  }
  const preload = el('link');
  preload.setAttribute('rel', 'preload');
  preload.setAttribute('as', 'image');
  preload.setAttribute('href', href);
  document.head.append(preload);
}

function renderArticle(slug, article, index) {
  preloadCover(slug, article);
  const { articleElement, coverSrc } = buildArticle(slug, article, index);
  const nodes = [articleElement];
  const neighbors = buildNeighbors(slug, index);
  if (neighbors) nodes.push(neighbors);
  nodes.push(buildDiscussion());
  root.replaceChildren(...nodes);
  updateSeo(slug, article, coverSrc);
  root.removeAttribute('aria-busy');
  updateProgress();
}

function renderError() {
  root.removeAttribute('aria-busy');
  const section = el('section', 'reader-error');
  section.setAttribute('role', 'alert');
  const link = el('a', 'button button-dark', '打开文章归档');
  link.href = '/articles/';
  section.append(
    el('p', 'eyebrow', '文章不可用'),
    el('h1', '', '没有找到这篇文章'),
    el('p', '', '链接可能已失效，或文章已被移除。'),
    link
  );
  root.replaceChildren(section);
  document.title = '文章未找到 — Yehack';
  updateProgress();
}

function lockPageScroll() {
  pageScrollY = window.scrollY;
  rootOverflow = document.documentElement.style.overflow;
  bodyStyles = {
    position: document.body.style.position,
    top: document.body.style.top,
    width: document.body.style.width,
    overflow: document.body.style.overflow
  };
  document.documentElement.style.overflow = 'hidden';
  document.body.style.position = 'fixed';
  document.body.style.top = `-${pageScrollY}px`;
  document.body.style.width = '100%';
  document.body.style.overflow = 'hidden';
}

function unlockPageScroll() {
  document.documentElement.style.overflow = rootOverflow;
  document.body.style.position = bodyStyles.position;
  document.body.style.top = bodyStyles.top;
  document.body.style.width = bodyStyles.width;
  document.body.style.overflow = bodyStyles.overflow;
  window.scrollTo(0, pageScrollY);
}

function createMediaDialog() {
  mediaDialog = el('dialog', 'media-viewer');
  mediaDialog.setAttribute('aria-labelledby', 'media-viewer-title');

  const panel = el('section', 'media-viewer-panel');
  const header = el('header', 'media-viewer-header');
  const heading = el('div', 'media-viewer-heading');
  const eyebrow = el('p', 'eyebrow', 'MEDIA PREVIEW');
  mediaTitle = el('h2');
  mediaTitle.id = 'media-viewer-title';
  heading.append(eyebrow, mediaTitle);

  const closeButton = el('button', 'media-viewer-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', '关闭媒体预览');
  closeButton.addEventListener('click', () => mediaDialog.close());
  header.append(heading, closeButton);

  mediaStage = el('div', 'media-viewer-stage');
  mediaCaption = el('p', 'media-viewer-caption');
  panel.append(header, mediaStage, mediaCaption);
  mediaDialog.append(panel);
  mediaDialog.addEventListener('click', (event) => {
    if (event.target === mediaDialog) mediaDialog.close();
  });
  mediaDialog.addEventListener('close', () => {
    const video = mediaStage.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    mediaStage.replaceChildren();
    unlockPageScroll();
  });
  document.body.append(mediaDialog);
}

function openMedia(trigger) {
  if (typeof HTMLDialogElement === 'undefined') return;
  const type = trigger.dataset.mediaPreview;
  const source = trigger.dataset.mediaSrc;
  if (!source || !['image', 'video'].includes(type)) return;
  if (!mediaDialog) createMediaDialog();

  mediaTitle.textContent = trigger.dataset.mediaTitle || (type === 'image' ? '图片预览' : '视频预览');
  mediaCaption.textContent = trigger.dataset.mediaCaption || '';
  mediaCaption.hidden = !mediaCaption.textContent;

  if (type === 'image') {
    const image = el('img');
    image.alt = trigger.dataset.mediaTitle || '';
    image.setAttribute('width', '1600');
    image.setAttribute('height', '900');
    image.setAttribute('loading', 'eager');
    image.decoding = 'async';
    image.fetchPriority = 'high';
    image.src = source;
    mediaStage.replaceChildren(image);
  } else {
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'none';
    video.setAttribute('aria-label', mediaTitle.textContent);
    if (trigger.dataset.mediaPoster) video.poster = trigger.dataset.mediaPoster;
    video.src = source;
    mediaStage.replaceChildren(video);
  }

  lockPageScroll();
  mediaDialog.showModal();
}

async function copyArticleLink(button) {
  try {
    await navigator.clipboard.writeText(window.location.href);
    button.textContent = '链接已复制';
  } catch (error) {
    console.error('[Article] Could not copy the article link.', error);
    button.textContent = '复制失败，请手动复制地址';
  }
}

function handleRootClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const mediaTrigger = target.closest('[data-media-preview]');
  if (mediaTrigger) {
    openMedia(mediaTrigger);
    return;
  }
  const copyButton = target.closest('[data-copy-link]');
  if (copyButton) {
    copyArticleLink(copyButton);
    return;
  }
  if (target.closest('[data-print]')) window.print();
}

async function loadIndex() {
  try {
    const response = await fetch('/data/articles-index.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.articles)) return null;
    return data;
  } catch (error) {
    console.warn('[Reader] Could not load the article index.', error);
    return null;
  }
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateArticle(article) {
  if (!article || typeof article !== 'object') throw new Error('文章模块格式无效');
  if (typeof article.title !== 'string' || !article.title.trim()) throw new Error('文章缺少标题');
  if (typeof article.summary !== 'string') throw new Error('文章缺少摘要');
  if (!isValidDate(article.date)) throw new Error('文章日期无效');
  if (article.updatedAt !== undefined && article.updatedAt !== null && !isValidDate(article.updatedAt)) {
    throw new Error('文章更新日期无效');
  }
  if (typeof article.category !== 'string') throw new Error('文章缺少分类');
  if (!Array.isArray(article.tags) || !article.tags.every((tag) => typeof tag === 'string')) {
    throw new Error('文章标签无效');
  }
  if (!Array.isArray(article.content)) throw new Error('文章内容无效');
  if (article.cover !== undefined && article.cover !== null && typeof article.cover !== 'string') {
    throw new Error('文章封面无效');
  }
  if (typeof article.coverAlt !== 'string' || !article.coverAlt.trim()) {
    article.coverAlt = article.title;
  }
  return article;
}

async function loadArticle(slug) {
  const module = await import(`/articles/${slug}/article.js`);
  return validateArticle(module && module.default);
}

async function init() {
  if (progress) {
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
    updateProgress();
  }
  if (!root) return;
  root.setAttribute('aria-busy', 'true');
  const slug = new URLSearchParams(window.location.search).get('slug');
  if (!slug || !SLUG_PATTERN.test(slug)) {
    renderError();
    return;
  }
  const indexPromise = loadIndex();
  let article;
  try {
    article = await loadArticle(slug);
  } catch (error) {
    console.warn('[Reader] Could not load the article module.', error);
    renderError();
    return;
  }
  const index = await indexPromise;
  try {
    renderArticle(slug, article, index);
  } catch (error) {
    console.warn('[Reader] Could not render the article.', error);
    renderError();
  }
}

if (root) root.addEventListener('click', handleRootClick);
init();
