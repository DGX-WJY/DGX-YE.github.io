import { $, el, fetchJson } from './utils.js';

const DEFAULT_SOURCE = '/articles/data/articles.json';
const list = $('[data-home-articles]');

function articleHref(slug) {
  return `/article/?slug=${encodeURIComponent(slug)}`;
}

function makeHomeCard(article) {
  const link = el('a', 'home-article');
  link.href = articleHref(article.slug);
  const coverSrc = article.coverThumb || article.cover;
  if (coverSrc) {
    const cover = el('img', 'home-article-cover');
    const hasThumb = Boolean(article.coverThumb);
    cover.src = coverSrc;
    if (hasThumb && article.cover) {
      cover.srcset = `${article.coverThumb} 480w, ${article.cover} 1600w`;
      cover.sizes = '(max-width: 480px) 48px, (max-width: 760px) 54px, (max-width: 1024px) 64px, 70px';
    }
    cover.width = hasThumb ? 480 : 1600;
    cover.height = hasThumb ? 270 : 900;
    cover.alt = article.coverAlt || article.title;
    cover.loading = 'lazy';
    cover.decoding = 'async';
    link.append(cover);
  }
  const dateText = typeof article.date === 'string' ? article.date.replaceAll('-', '.') : '';
  const time = el('time', '', dateText);
  if (typeof article.date === 'string') time.dateTime = article.date;
  const copy = el('div');
  copy.append(
    el('h3', '', article.title),
    el('p', 'home-article-summary', article.summary)
  );
  const category = el('span', 'home-article-category', article.category);
  const arrow = el('span', 'home-article-arrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(time, copy, category, arrow);
  return link;
}

async function init() {
  if (!list) return;
  const source = list.dataset.source || DEFAULT_SOURCE;
  try {
    const data = await fetchJson(source);
    if (!data || !Array.isArray(data.articles)) throw new Error('文章数据格式无效');
    const latest = data.articles
      .filter((article) => article && typeof article === 'object' &&
        typeof article.slug === 'string' && typeof article.title === 'string')
      .slice()
      .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
      .slice(0, 4);
    if (!latest.length) {
      list.replaceChildren(el('p', 'empty-state', '还没有发布文章，稍后再来看看。'));
      return;
    }
    list.replaceChildren(...latest.map(makeHomeCard));
  } catch (error) {
    console.error('[Home] Could not load the latest articles.', error);
    list.replaceChildren(el('p', 'empty-state', `文章加载失败：${error.message}`));
  }
}

init();
