import { $, el, fetchJson, importData, renderPageIntro } from './utils.js';

function init() {
  const grid = $('[data-catalog]');
  if (!grid) return;
  const kind = grid.dataset.catalog || 'tools';
  const source = grid.dataset.source;
  const search = $('[data-search]');
  const filter = $('[data-filter]');
  const status = $('[data-status]');
  const noteEl = $('[data-catalog-note]');
  const introEl = $('.page-intro');
  const main = grid.closest('main');
  const pageSource = main && main.dataset.pageContent ? main.dataset.pageContent : '';
  let entries = [];
  let hasRendered = false;

  function renderNote(note) {
    if (!noteEl || !note || typeof note !== 'object') return;
    const symbol = el('span', 'note-symbol', typeof note.symbol === 'string' ? note.symbol : '');
    const body = el('p');
    const text = typeof note.text === 'string' ? note.text : '';
    if (text) body.append(text);
    if (note.link && typeof note.link === 'object') {
      if (text) body.append(el('br'));
      const link = el('a', '', typeof note.link.label === 'string' ? note.link.label : '');
      link.href = note.link.href || '#';
      body.append(link);
    }
    noteEl.replaceChildren(symbol, body);
  }

  async function loadPageContent(path) {
    try {
      const data = await importData(path);
      if (!data || typeof data !== 'object') throw new Error('页面文案格式无效');
      if (introEl) renderPageIntro(introEl, data.intro);
      if (search) {
        search.placeholder = typeof data.searchPlaceholder === 'string' ? data.searchPlaceholder : '';
      }
      if (filter) {
        if (!filter.options.length) filter.append(new Option('', ''));
        if (typeof data.filterAllLabel === 'string') filter.options[0].textContent = data.filterAllLabel;
      }
      if (status && !hasRendered && typeof data.loadingText === 'string') {
        status.textContent = data.loadingText;
      }
      if (noteEl && data.note) renderNote(data.note);
    } catch (error) {
      console.error('[Catalog] Could not load the page content.', error);
      if (introEl) introEl.replaceChildren(el('p', 'empty-state', `页面文案加载失败：${error.message}`));
    }
  }

  function rebuildFilterOptions() {
    if (!filter || !filter.dataset || !filter.dataset.filter) return;
    const key = filter.dataset.filter;
    const selected = filter.value;
    const firstLabel = filter.options.length ? filter.options[0].textContent : '';
    const values = [...new Set(entries.map((entry) => entry && entry[key]).filter((value) => typeof value === 'string' && value))]
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    filter.replaceChildren(new Option(firstLabel, ''), ...values.map((value) => new Option(value, value)));
    filter.value = values.includes(selected) ? selected : '';
  }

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
    hasRendered = true;
    grid.replaceChildren();
    visible.forEach((entry, index) => {
      const card = el('article', 'catalog-card');
      const body = el('div', 'catalog-card-body');
      if (typeof entry.cover === 'string' && entry.cover.trim()) {
        card.classList.add('has-cover');
        const media = el('div', 'catalog-card-media');
        const cover = el('img', 'catalog-card-cover');
        cover.src = entry.cover.trim();
        cover.alt = `${typeof entry.title === 'string' ? entry.title : ''} 封面`;
        cover.width = 460;
        cover.height = 215;
        cover.loading = 'lazy';
        cover.decoding = 'async';
        cover.referrerPolicy = 'no-referrer';
        cover.draggable = false;
        cover.addEventListener('error', () => {
          media.classList.add('is-failed');
          media.dataset.fallback = (typeof entry.title === 'string' ? entry.title.trim().charAt(0) : '').toUpperCase() || '?';
          cover.remove();
        });
        media.append(cover);
        card.append(media);
      }
      const top = el('div', 'catalog-card-top');
      top.append(
        el('span', 'catalog-card-index', String(index + 1).padStart(2, '0')),
        el('span', '', kind === 'games' ? entry.platform : entry.category)
      );
      const tags = el('div', 'tag-list');
      const entryTags = Array.isArray(entry.tags) ? entry.tags : [];
      entryTags.forEach((tag) => tags.append(el('span', 'tag', tag)));
      body.append(top, el('h2', '', entry.title), el('p', '', entry.description), tags);
      if (entry.url) {
        const link = el('a', 'catalog-link', '查看作品 ↗');
        link.href = entry.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        body.append(link);
      } else if (kind === 'tools') {
        const link = el('a', 'catalog-link', '打开工具 ↓');
        link.href = `#tool-${entry.slug}`;
        body.append(link);
      }
      card.append(body);
      grid.append(card);
    });
    if (status) status.textContent = `${visible.length} / ${entries.length} ${kind === 'games' ? '款游戏' : '项工具'}`;
    if (!visible.length) grid.append(el('p', 'empty-state', entries.length ? '没有找到匹配项。' : '目录还没有内容。'));
  }

  if (search) search.addEventListener('input', render);
  if (filter) filter.addEventListener('change', render);

  if (pageSource) loadPageContent(pageSource);

  if (!source) {
    console.error('[Catalog] Missing catalog data source.');
    if (status) status.textContent = '目录加载失败：缺少数据源';
    grid.replaceChildren(el('p', 'empty-state', '请检查网络连接或数据文件后重试。'));
    return;
  }

  fetchJson(source)
    .then((data) => {
      const list = Array.isArray(data) ? data : (data && Array.isArray(data.tools) ? data.tools : null);
      if (!list) throw new Error('目录格式无效');
      entries = list;
      rebuildFilterOptions();
      render();
    })
    .catch((error) => {
      console.error(`[Catalog] Could not load ${kind} catalog.`, error);
      hasRendered = true;
      if (status) status.textContent = `目录加载失败：${error.message}`;
      grid.replaceChildren(el('p', 'empty-state', '请检查网络连接或数据文件后重试。'));
    });
}

init();
