import { $, el, fetchJson } from './utils.js';

function init() {
  const page = document.body ? document.body.dataset.page : '';
  const type = page === 'games' ? 'games' : 'tools';
  const endpoint = type === 'games' ? '/data/games.json' : '/data/tools.json';
  const catalog = $('[data-catalog]');
  const search = $('[data-search]');
  const filter = $('[data-filter]');
  const status = $('[data-status]');
  if (!catalog) return;
  let entries = [];

  function render() {
    const query = search ? search.value.trim().toLocaleLowerCase() : '';
    const filterKey = filter && filter.dataset ? filter.dataset.filter || '' : '';
    const selected = filter ? filter.value : '';
    const visible = entries.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const matchesFilter = !selected || !filterKey || entry[filterKey] === selected;
      if (!matchesFilter) return false;
      const tags = Array.isArray(entry.tags) ? entry.tags : [];
      const searchable = [entry.title, entry.description, entry.category, entry.platform, ...tags]
        .filter((value) => typeof value === 'string')
        .join(' ')
        .toLocaleLowerCase();
      return searchable.includes(query);
    });
    catalog.replaceChildren();
    visible.forEach((entry, index) => {
      const card = el('article', 'catalog-card');
      const top = el('div', 'catalog-card-top');
      top.append(
        el('span', 'catalog-card-index', String(index + 1).padStart(2, '0')),
        el('span', '', type === 'games' ? entry.platform : entry.category)
      );
      const tags = el('div', 'tag-list');
      const entryTags = Array.isArray(entry.tags) ? entry.tags : [];
      entryTags.forEach((tag) => tags.append(el('span', 'tag', tag)));
      card.append(top, el('h2', '', entry.title), el('p', '', entry.description), tags);
      if (entry.url) {
        const link = el('a', 'catalog-link', '查看作品 ↗');
        link.href = entry.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        card.append(link);
      } else if (type === 'tools') {
        const link = el('a', 'catalog-link', '打开工具 ↓');
        link.href = `#tool-${entry.slug}`;
        card.append(link);
      }
      catalog.append(card);
    });
    if (status) status.textContent = `${visible.length} / ${entries.length} ${type === 'games' ? '款游戏' : '项工具'}`;
    if (!visible.length) catalog.append(el('p', 'empty-state', entries.length ? '没有找到匹配项。' : '目录还没有内容。'));
  }

  if (search) search.addEventListener('input', render);
  if (filter) filter.addEventListener('change', render);

  fetchJson(endpoint)
    .then((data) => {
      if (!Array.isArray(data)) throw new Error('目录格式无效');
      entries = data;
      if (filter && filter.dataset && filter.dataset.filter) {
        const key = filter.dataset.filter;
        const filterValues = [...new Set(entries.map((entry) => entry && entry[key]).filter(Boolean))]
          .sort((a, b) => a.localeCompare(b, 'zh-CN'));
        filterValues.forEach((value) => filter.add(new Option(value, value)));
      }
      render();
    })
    .catch((error) => {
      console.error(`[Catalog] Could not load ${type} catalog.`, error);
      if (status) status.textContent = `目录加载失败：${error.message}`;
      catalog.replaceChildren(el('p', 'empty-state', '请检查网络连接或数据文件后重试。'));
    });
}

init();
