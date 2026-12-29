import { $, el, fetchJson, importData, renderPageIntro } from './utils.js';

const PAGE_SIZE = 5;
const DEFAULT_SOURCE = '/articles/data/articles.json';
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' });

const list = $('[data-article-list]');
const status = $('[data-status]');
const search = $('[data-search]');
const category = $('[data-category]');
const topics = $('[data-topics]');
const pagination = $('[data-pagination]');
const introEl = $('[data-page-content]');

let articles = [];
let activeTopic = '';
let currentPage = 1;
let updatedAt = '';
let source = DEFAULT_SOURCE;

function formatDate(value) {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}

function articleHref(slug) {
  return `/articles/?slug=${encodeURIComponent(slug)}`;
}

function makeCard(article) {
  const card = el('article', 'article-card');
  const link = el('a', 'article-card-link');
  link.href = articleHref(article.slug);
  link.setAttribute('aria-label', `阅读文章：${article.title}`);
  if (article.cover) {
    const cover = el('img', 'article-card-cover');
    const hasThumb = Boolean(article.coverThumb);
    cover.src = article.coverThumb || article.cover;
    if (hasThumb && article.cover) {
      cover.srcset = `${article.coverThumb} 480w, ${article.cover} 1600w`;
      cover.sizes = '(max-width: 760px) 96vw, 420px';
    }
    cover.width = hasThumb ? 480 : 1600;
    cover.height = hasThumb ? 270 : 900;
    cover.alt = article.coverAlt || article.title;
    cover.loading = 'lazy';
    cover.decoding = 'async';
    link.append(cover);
  }
  const top = el('div', 'article-card-top');
  const date = el('time', '', `发表于 ${formatDate(article.date)}`);
  date.dateTime = article.date;
  top.append(el('span', 'article-card-category', article.category), date);
  const title = el('h2', '', article.title);
  const summary = el('p', 'article-card-summary', article.summary);
  const bottom = el('div', 'article-card-bottom');
  const tags = el('div', 'tag-list');
  article.tags.forEach((tag) => tags.append(el('span', 'tag', tag)));
  const readTime = el('span', 'read-time');
  const counts = article.mediaCounts || { images: 0, videos: 0 };
  const mediaLabel = [
    counts.images ? `${counts.images} 图` : '',
    counts.videos ? `${counts.videos} 视频` : ''
  ].filter(Boolean).join(' · ');
  const minutes = article.readingTimeMinutes || 1;
  readTime.textContent = mediaLabel ? `${mediaLabel} · ${minutes} 分钟阅读` : `${minutes} 分钟阅读`;
  if (article.updatedAt && article.updatedAt > article.date) {
    readTime.title = `最后更新：${formatDate(article.updatedAt)}`;
  }
  bottom.append(tags, readTime);
  link.append(top, title, summary, bottom);
  card.append(link);
  return card;
}

function filteredArticles() {
  const query = search ? search.value.trim().toLocaleLowerCase() : '';
  const selectedCategory = category ? category.value : '';
  return articles.filter((article) => {
    const matchesCategory = !selectedCategory || article.category === selectedCategory;
    const matchesTopic = !activeTopic || article.tags.includes(activeTopic);
    const searchable = [article.title, article.summary, article.category, ...article.tags]
      .join(' ')
      .toLocaleLowerCase();
    return matchesCategory && matchesTopic && searchable.includes(query);
  });
}

function renderPagination(pageCount) {
  if (!pagination) return;
  pagination.replaceChildren();
  if (pageCount < 2) return;
  for (let page = 1; page <= pageCount; page += 1) {
    const button = el('button', '', String(page));
    button.type = 'button';
    button.setAttribute('aria-label', `第 ${page} 页`);
    if (page === currentPage) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => {
      currentPage = page;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    pagination.append(button);
  }
}

function render() {
  if (!list) return;
  const filtered = filteredArticles();
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  list.replaceChildren(...filtered.slice(start, start + PAGE_SIZE).map(makeCard));
  if (status) {
    status.textContent = `${filtered.length} 篇文章${activeTopic ? ` · 标签：${activeTopic}` : ''} · 目录更新于 ${updatedAt || '未知'}`;
  }
  if (!filtered.length) {
    list.append(el('p', 'empty-state', articles.length ? '没有找到符合条件的文章。' : '文章目录还是空的。'));
  }
  renderPagination(pageCount);
}

function renderTopics() {
  if (!topics) return;
  const counts = new Map();
  articles.forEach((article) => article.tags.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
  topics.replaceChildren();
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .slice(0, 8)
    .forEach(([label]) => {
      const button = el('button', 'topic-chip', `# ${label}`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(label === activeTopic));
      button.addEventListener('click', () => {
        activeTopic = activeTopic === label ? '' : label;
        currentPage = 1;
        renderTopics();
        render();
      });
      topics.append(button);
    });
}

function bindEvents() {
  if (search) search.addEventListener('input', () => { currentPage = 1; render(); });
  if (category) category.addEventListener('change', () => { currentPage = 1; render(); });
  document.addEventListener('keydown', (event) => {
    if (!search || event.key !== '/') return;
    const active = document.activeElement;
    const tagName = active && active.tagName ? active.tagName : '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName)) return;
    if (active && active.isContentEditable) return;
    event.preventDefault();
    search.focus();
  });
}

async function loadFeed() {
  const feed = await fetchJson(source);
  if (!feed || !Array.isArray(feed.articles)) throw new Error('文章目录格式无效');
  return feed;
}

function applyFeed(feed) {
  feed.articles.forEach((article) => {
    if (!article || typeof article.slug !== 'string' || typeof article.title !== 'string' ||
        typeof article.date !== 'string' || Number.isNaN(Date.parse(article.date)) ||
        typeof article.category !== 'string' || typeof article.summary !== 'string' ||
        !Array.isArray(article.tags) || !article.tags.every((tag) => typeof tag === 'string')) {
      throw new Error('文章目录包含无效条目');
    }
  });
  articles = feed.articles.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  updatedAt = typeof feed.updatedAt === 'string' ? feed.updatedAt : '未知';
  if (category) {
    const selectedCategory = category.value;
    category.replaceChildren(new Option('所有分类', ''));
    [...new Set(articles.map((article) => article.category))]
      .sort((a, b) => a.localeCompare(b, 'zh-CN'))
      .forEach((name) => category.add(new Option(name, name)));
    category.value = articles.some((article) => article.category === selectedCategory) ? selectedCategory : '';
  }
  renderTopics();
  render();
}

async function syncArticles() {
  try {
    applyFeed(await loadFeed());
  } catch (error) {
    console.error('[Articles] Could not synchronize the article index.', error);
    if (status) status.textContent = `文章同步失败：${error.message}`;
    if (list) list.replaceChildren(el('p', 'empty-state', '请检查网络连接后刷新页面。'));
  }
}

async function loadPageContent() {
  if (!introEl) return;
  const pageSource = introEl.dataset.pageContent || '/articles/data/page.js';
  try {
    const data = await importData(pageSource);
    if (!data || typeof data !== 'object') throw new Error('页面文案格式无效');
    renderPageIntro(introEl, data.intro);
    if (search) {
      search.placeholder = typeof data.searchPlaceholder === 'string' ? data.searchPlaceholder : '';
    }
  } catch (error) {
    console.error('[Articles] Could not load the page content.', error);
    introEl.replaceChildren(el('p', 'empty-state', `页面文案加载失败：${error.message}`));
  }
}

function init() {
  if (!list) return;
  source = list.dataset.source || DEFAULT_SOURCE;
  bindEvents();
  loadPageContent();
  syncArticles();
}

init();
