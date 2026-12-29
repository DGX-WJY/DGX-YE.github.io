// 唯一页面清单与站点共享常量（纯 ESM，无外部依赖；不得从 lib.mjs 导入以避免循环依赖）。

export const SITE_URL = 'https://www.yehack.com';
export const ASSET_VERSION = '20261229-1';
export const HEADER_ICON = '/assets/brand/Yehack.svg';

export const SITE = {
  brand: 'YEHACK',
  tagline: 'PLAY · MAKE · WRITE',
  brandLabel: 'Yehack 首页',
  logo: HEADER_ICON,
  home: '/',
  rss: {
    href: '/feed.xml',
    title: 'Yehack 文章 RSS'
  },
  footer: {
    brand: 'YEHACK / JOURNAL',
    tagline: 'BUILD SLOWLY · SHARE OPENLY',
    rssHref: '/feed.xml',
    rssLabel: 'RSS',
    githubHref: 'https://github.com/DGX-WJY/DGX-YE.github.io',
    githubLabel: 'GitHub ↗'
  }
};

export const PAGES = [
  {
    id: 'home',
    file: 'index.html',
    route: '/',
    dataPage: 'home',
    nav: 'home',
    navLabel: '首页',
    title: 'Yehack — 游戏、工具与构建',
    description: 'Yehack 的个人博客：记录独立游戏、开发工具与构建过程。',
    canonical: true,
    sitemap: true,
    styles: ['site', 'home'],
    modules: ['home']
  },
  {
    id: 'articles',
    file: 'articles/index.html',
    route: '/articles/',
    dataPage: 'articles',
    nav: 'articles',
    navLabel: '文章',
    title: '文章归档',
    description: 'Yehack 的文章归档：独立游戏、开发工具、前端工程与创作记录。',
    canonical: true,
    sitemap: true,
    styles: ['site', 'articles'],
    modules: ['articles']
  },
  {
    id: 'article',
    file: 'article/index.html',
    route: '/article/',
    dataPage: 'articles',
    nav: 'articles',
    title: '文章',
    description: 'Yehack 文章阅读页：阅读关于独立游戏、开发工具与工程实践的文章。',
    canonical: false,
    sitemap: false,
    styles: ['site', 'article'],
    modules: ['reader']
  },
  {
    id: 'games',
    file: 'games/index.html',
    route: '/games/',
    dataPage: 'games',
    nav: 'games',
    navLabel: '游戏',
    title: '游戏档案',
    description: '游戏档案与推荐：独立游戏、设计观察和游玩笔记。',
    canonical: true,
    sitemap: true,
    styles: ['site', 'catalog'],
    modules: ['catalog']
  },
  {
    id: 'tools',
    file: 'tools/index.html',
    route: '/tools/',
    dataPage: 'tools',
    nav: 'tools',
    navLabel: '工具',
    title: '工具箱',
    description: 'Yehack 的在线工具箱：JSON、Base64 与颜色转换，数据只在浏览器本地处理。',
    canonical: true,
    sitemap: true,
    styles: ['site', 'catalog', 'tools'],
    modules: ['catalog', 'toolbox']
  },
  {
    id: 'about',
    file: 'about/index.html',
    route: '/about/',
    dataPage: 'about',
    nav: 'about',
    navLabel: '关于',
    title: '关于',
    description: '关于 Yehack：全栈开发者、游戏爱好者与个人博客作者。',
    canonical: true,
    sitemap: true,
    styles: ['site', 'about'],
    modules: ['about']
  },
  {
    id: '404',
    file: '404.html',
    route: '/404.html',
    dataPage: '404',
    nav: null,
    title: '找不到页面',
    description: '找不到页面：链接可能已过期，或者页面已经搬家。',
    canonical: false,
    robots: 'noindex',
    sitemap: false,
    styles: ['site'],
    modules: []
  }
];

export const NAV_ITEMS = PAGES
  .filter((page) => page.navLabel)
  .map((page) => ({ id: page.id, label: page.navLabel, href: page.route }));

export const SITEMAP_ROUTES = PAGES
  .filter((page) => page.sitemap)
  .map((page) => page.route);

const HEAD_START = '<!-- SITE_HEAD_START -->';
const HEAD_END = '<!-- SITE_HEAD_END -->';
const HEADER_START = '<!-- SITE_HEADER_START -->';
const HEADER_END = '<!-- SITE_HEADER_END -->';
const FOOTER_START = '<!-- SITE_FOOTER_START -->';
const FOOTER_END = '<!-- SITE_FOOTER_END -->';

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export function renderHeadBlock(page) {
  const lines = [
    '<script>',
    '  (function () {',
    '    var root = document.documentElement;',
    "    root.className += ' js';",
    '    try {',
    "      var bg = sessionStorage.getItem('yehack:bg');",
    '      if (bg && /^[a-z0-9-]+\\.webp$/.test(bg)) {',
    "        root.style.setProperty('--ambient-image', 'url(\"/assets/backgrounds/' + bg + '\")');",
    "        root.setAttribute('data-bg', bg);",
    '      }',
    '    } catch (e) {}',
    '  })();',
    '</script>',
    '<meta name="theme-color" content="#10120f">',
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    `<link rel="icon" type="image/svg+xml" href="${HEADER_ICON}">`
  ];
  if (page.canonical) {
    lines.push(`<link rel="canonical" href="${escapeHtml(`${SITE_URL}${page.route}`)}">`);
  }
  if (page.robots === 'noindex') {
    lines.push('<meta name="robots" content="noindex">');
  }
  lines.push(`<link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE.rss.title)}" href="${SITE.rss.href}">`);
  lines.push(`<title>${escapeHtml(page.title)}</title>`);
  for (const name of page.styles) {
    lines.push(`<link rel="stylesheet" href="/css/${name}.css?v=${ASSET_VERSION}">`);
  }
  lines.push(`<script src="/js/site.js?v=${ASSET_VERSION}" defer></script>`);
  for (const name of page.modules) {
    lines.push(`<script type="module" src="/js/${name}.js?v=${ASSET_VERSION}"></script>`);
  }
  return lines.join('\n');
}

export function renderHeaderBlock(page) {
  const navLinks = NAV_ITEMS
    .map((item) => `<a href="${escapeHtml(item.href)}" data-nav="${escapeHtml(item.id)}">${escapeHtml(item.label)}</a>`)
    .join('');
  return [
    '<div class="ambient-background" aria-hidden="true"></div>',
    '<button class="pixel-pet" type="button" data-pixel-pet aria-label="像素小宠物；点击让它弹飞"><img src="/assets/pet/pixel-pet.gif" alt="" width="80" height="32" decoding="async" referrerpolicy="no-referrer"></button>',
    '<header class="site-header">',
    `  <a class="brand" href="${SITE.home}" aria-label="${escapeHtml(SITE.brandLabel)}"><img src="${SITE.logo}" alt=""><span>${SITE.brand}<small>${SITE.tagline}</small></span></a>`,
    '  <nav class="primary-nav" id="primary-nav" aria-label="主导航">',
    `    ${navLinks}`,
    '  </nav>',
    '  <div class="header-actions">',
    '    <button class="background-toggle" type="button" aria-label="更换背景插画" title="更换背景插画"><span aria-hidden="true">▧</span></button>',
    '    <button class="style-toggle" type="button" aria-label="切换页面风格" title="切换页面风格"><span aria-hidden="true">Aa</span></button>',
    '    <button class="theme-toggle" type="button" aria-label="切换浅色主题" title="切换明暗主题"><span aria-hidden="true">◐</span></button>',
    '    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-nav">菜单</button>',
    '  </div>',
    '</header>',
    '<span class="style-announcement" aria-live="polite" data-style-announcement></span>'
  ].join('\n');
}

export function renderFooterBlock() {
  return `<footer class="site-footer wrap"><a class="footer-brand" href="${SITE.home}">${SITE.footer.brand}</a><span>${SITE.footer.tagline}</span><div><a href="${SITE.footer.rssHref}">${SITE.footer.rssLabel}</a><a href="${SITE.footer.githubHref}" rel="noopener noreferrer">${SITE.footer.githubLabel}</a></div></footer>`;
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

function lineIndentAt(html, index) {
  const lineStart = html.lastIndexOf('\n', index - 1) + 1;
  const prefix = html.slice(lineStart, index);
  return /^[ \t]*$/.test(prefix) ? prefix : '';
}

function injectRegion(html, page, startMarker, endMarker, block, newline) {
  const startCount = countOccurrences(html, startMarker);
  if (startCount !== 1) {
    throw new Error(`${page.id}: marker ${startMarker} must appear exactly once (found ${startCount})`);
  }
  const endCount = countOccurrences(html, endMarker);
  if (endCount !== 1) {
    throw new Error(`${page.id}: marker ${endMarker} must appear exactly once (found ${endCount})`);
  }
  const startIndex = html.indexOf(startMarker);
  const endIndex = html.indexOf(endMarker);
  if (endIndex < startIndex + startMarker.length) {
    throw new Error(`${page.id}: marker ${endMarker} must appear after ${startMarker}`);
  }

  const contentIndent = `${lineIndentAt(html, startIndex)}  `;
  const endIndent = lineIndentAt(html, endIndex);
  const body = block
    .split(/\r?\n/)
    .map((line) => (line ? `${contentIndent}${line}` : ''))
    .join(newline);
  const prefix = html.slice(0, startIndex + startMarker.length);
  const suffix = html.slice(endIndex);
  return `${prefix}${newline}${body}${newline}${endIndent}${suffix}`;
}

export function injectRegions(html, page) {
  if (!page || typeof page.id !== 'string' || !page.id) {
    throw new Error('injectRegions: page.id must be a non-empty string');
  }
  const crlfCount = (html.match(/\r\n/g) || []).length;
  const lfCount = (html.match(/\n/g) || []).length - crlfCount;
  const newline = crlfCount > lfCount ? '\r\n' : '\n';

  let output = html;
  output = injectRegion(output, page, HEAD_START, HEAD_END, renderHeadBlock(page), newline);
  output = injectRegion(output, page, HEADER_START, HEADER_END, renderHeaderBlock(page), newline);
  output = injectRegion(output, page, FOOTER_START, FOOTER_END, renderFooterBlock(), newline);
  return output;
}
