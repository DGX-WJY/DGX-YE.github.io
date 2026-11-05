import { readFile, access, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const mediaRoot = resolve(root, 'assets/data-meta');
const mediaLimits = { image: 350 * 1024, video: 12 * 1024 * 1024 };
const readJson = async (path) => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const articlesFeed = await readJson('data/articles.json');
const games = await readJson('data/games.json');
const tools = await readJson('data/tools.json');
const errors = [];
const articleMedia = [];

function assert(condition, message) {
  if (!condition) errors.push(message);
}

function validateSlugs(items, label) {
  const slugs = items.map((item) => item.slug);
  assert(new Set(slugs).size === slugs.length, `${label}: slug values must be unique`);
  slugs.forEach((slug) => assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug), `${label}: invalid slug "${slug}"`));
}

assert(articlesFeed && Array.isArray(articlesFeed.articles), 'data/articles.json must contain an articles array');
assert(typeof articlesFeed.updatedAt === 'string', 'data/articles.json must contain updatedAt');
validateSlugs(articlesFeed.articles, 'articles');
articlesFeed.articles.forEach((article) => {
  assert(typeof article.title === 'string' && article.title.length > 0, `article ${article.slug}: title is required`);
  assert(!Number.isNaN(Date.parse(article.date)), `article ${article.slug}: date must be valid`);
  assert(!article.updatedAt || (!Number.isNaN(Date.parse(article.updatedAt)) && article.updatedAt >= article.date), `article ${article.slug}: updatedAt must be a valid date no earlier than date`);
  assert(typeof article.category === 'string' && article.category.trim().length > 0, `article ${article.slug}: category is required`);
  assert(typeof article.summary === 'string', `article ${article.slug}: summary is required`);
  assert(Array.isArray(article.tags) && article.tags.every((tag) => typeof tag === 'string'), `article ${article.slug}: tags must be strings`);
  assert(Array.isArray(article.content) && article.content.every((block) => typeof block === 'string' || (block && typeof block === 'object')), `article ${article.slug}: content must contain text or structured blocks`);
  if (article.cover) articleMedia.push({ slug: article.slug, src: article.cover, type: 'image' });
  article.content.forEach((block) => {
    if (typeof block === 'string') return;
    if (block.type === 'image' || block.type === 'video') {
      articleMedia.push({ slug: article.slug, src: block.src, type: block.type });
      if (block.poster) articleMedia.push({ slug: article.slug, src: block.poster, type: 'image' });
    }
  });
});
for (const media of articleMedia) {
  const source = typeof media.src === 'string' ? media.src : '';
  assert(/^\/assets\/data-meta\/[^?#]+\.(?:avif|gif|jpe?g|mp4|ogg|png|webm|webp)$/i.test(source), `article ${media.slug}: ${media.type} must use a local file under /assets/data-meta`);
  if (!source.startsWith('/assets/data-meta/')) continue;
  let assetPath;
  try {
    assetPath = resolve(root, `.${decodeURIComponent(source.split(/[?#]/, 1)[0])}`);
  } catch {
    errors.push(`article ${media.slug}: invalid media path ${source}`);
    continue;
  }
  assert(assetPath.startsWith(`${mediaRoot}/`), `article ${media.slug}: media path escapes /assets/data-meta`);
  if (!assetPath.startsWith(`${mediaRoot}/`)) continue;
  try {
    const asset = await stat(assetPath);
    assert(asset.isFile() && asset.size > 0, `article ${media.slug}: media file is empty or not a file: ${source}`);
    assert(asset.size <= mediaLimits[media.type], `article ${media.slug}: ${media.type} exceeds ${mediaLimits[media.type]} bytes: ${source}`);
  } catch {
    errors.push(`article ${media.slug}: missing media file ${source}`);
  }
}
assert(Array.isArray(games) && games.length > 0, 'data/games.json must contain game records');
games.forEach((game) => assert(/^https:\/\//.test(game.url), `game ${game.title}: an HTTPS product link is required`));
assert(Array.isArray(tools) && tools.length > 0, 'data/tools.json must contain tool records');

const rss = await readFile(resolve(root, 'feed.xml'), 'utf8');
const sitemap = await readFile(resolve(root, 'sitemap.xml'), 'utf8');
const archive = await readFile(resolve(root, 'articles/index.html'), 'utf8');
const articleScript = await readFile(resolve(root, 'js/articles.js'), 'utf8');
const compactIndex = await readJson('data/articles-index.json');
assert(!/article\.content\.(?:join|map)\(/.test(articleScript), 'js/articles.js must not read article bodies from the compact archive index');
assert(articleScript.includes('article.cover'), 'js/articles.js must render the article cover');
assert(archive.includes('src="/js/articles.js?v='), 'articles/index.html must version the article script URL to invalidate stale browser caches');
assert(compactIndex.articles.length === articlesFeed.articles.length, 'data/articles-index.json must be generated from every article');
assert(compactIndex.articles.every((article) => !('content' in article)), 'the archive index must not contain full article bodies');
for (const article of articlesFeed.articles) {
  const indexedArticle = compactIndex.articles.find((item) => item.slug === article.slug);
  const text = article.content.map((block) => {
    if (typeof block === 'string') return block;
    if (block.type === 'list') return block.items.join(' ');
    return ['paragraph', 'heading', 'quote'].includes(block.type) ? block.text : '';
  }).join(' ');
  const cjkCharacters = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  const expectedReadingTime = Math.max(1, Math.ceil(cjkCharacters / 300 + words / 200));
  assert(indexedArticle, `data/articles-index.json is missing ${article.slug}`);
  if (indexedArticle) {
    assert(indexedArticle.category === article.category, `data/articles-index.json has a stale category for ${article.slug}`);
    assert(indexedArticle.readingTimeMinutes === expectedReadingTime, `data/articles-index.json has an invalid reading time for ${article.slug}; run node scripts/build-articles.mjs`);
    assert(indexedArticle.updatedAt === article.updatedAt, `data/articles-index.json has a stale updatedAt for ${article.slug}; run node scripts/build-articles.mjs`);
    assert(JSON.stringify(indexedArticle.mediaCounts) === JSON.stringify(article.content.reduce((counts, block) => {
      if (typeof block !== 'string' && block.type === 'image') counts.images += 1;
      if (typeof block !== 'string' && block.type === 'video') counts.videos += 1;
      return counts;
    }, { images: 0, videos: 0 })), `data/articles-index.json has stale media counts for ${article.slug}; run node scripts/build-articles.mjs`);
    assert(indexedArticle.cover === article.cover, `data/articles-index.json has a stale cover for ${article.slug}; run node scripts/build-articles.mjs`);
  }
}
for (const article of articlesFeed.articles) {
  const articleUrl = `https://www.yehack.com/articles/${article.slug}/`;
  assert(rss.includes(`<guid>${articleUrl}</guid>`), `feed.xml is missing ${article.slug}`);
  assert(sitemap.includes(articleUrl), `sitemap.xml is missing ${article.slug}`);
  assert(archive.includes(`href="/articles/${article.slug}/"`), `articles/index.html is missing ${article.slug}`);
  try {
    await access(resolve(root, `articles/${article.slug}/index.html`));
  } catch {
    errors.push(`Missing generated article page: articles/${article.slug}/index.html; run node scripts/build-articles.mjs`);
  }
}

const htmlPaths = [];
const styleIds = ['default', 'sakura', 'paper', 'arcade', 'ocean'];
const backgrounds = [
  'night-train.webp',
  'Village-Galaxy.webp',
  'Earth-Temple.webp',
  'beautiful-1.webp',
  'beautiful-2.webp',
  'beautiful-3.webp',
  'beautiful-4.webp',
  'beautiful-5.webp',
  'beautiful-6.webp',
  'cyberpunk-1.webp'
];
async function collectHtml(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collectHtml(path);
    else if (entry.name.endsWith('.html')) htmlPaths.push(path);
  }
}
await collectHtml(root);
for (const htmlPath of htmlPaths) {
  const html = await readFile(htmlPath, 'utf8');
  for (const [, rawPath] of html.matchAll(/(?:href|src)="(\/[^"#?]+)(?:[?#][^"]*)?"/g)) {
    const path = rawPath.endsWith('/') ? `${rawPath}index.html` : rawPath;
    try {
      await access(resolve(root, `.${path}`));
    } catch {
      errors.push(`${htmlPath.slice(root.length + 1)} references missing ${path}`);
    }
  }
  assert(!html.includes('js/index.js') && !html.includes('view/'), `${htmlPath.slice(root.length + 1)} still references the old SPA`);
  assert(html.includes('src="/js/site.js?v='), `${htmlPath.slice(root.length + 1)} must use a versioned site script URL`);
  assert(html.includes('data-pixel-pet'), `${htmlPath.slice(root.length + 1)} is missing the pixel pet`);
  assert(html.includes('https://imgs.qiubiaoqing.com/qiubiaoqing/user_pre_up_imgs/680bc2ff24921rFs.gif'), `${htmlPath.slice(root.length + 1)} is missing the configured pixel pet image`);
  assert(!html.includes('skip-link'), `${htmlPath.slice(root.length + 1)} still contains the removed skip-link`);
  if (!htmlPath.endsWith('article.html')) {
    assert(html.includes('class="ambient-background"'), `${htmlPath.slice(root.length + 1)} is missing its illustration background`);
    assert(html.includes('class="style-toggle"'), `${htmlPath.slice(root.length + 1)} is missing the style switch`);
    assert(html.includes('class="background-toggle"'), `${htmlPath.slice(root.length + 1)} is missing the background switch`);
  }
}

const siteStyles = await readFile(resolve(root, 'css/site.css'), 'utf8');
const siteScript = await readFile(resolve(root, 'js/site.js'), 'utf8');
assert(siteStyles.includes('background: transparent; box-shadow: none'), 'pixel pet container must be transparent');
assert(siteStyles.includes('pet-explosion-gif'), 'pixel pet explosion animation is missing');
assert(siteScript.includes('284fb21615a447ebadbd831b290e419b.gif'), 'configured pixel pet explosion image is missing');
assert(siteScript.includes('state.cornerAnchor = null;'), 'launching the pixel pet must release its corner bounds');
assert(siteScript.includes('pointer.x <= state.x + petWidth') && siteScript.includes('pointer.y <= state.y + petHeight'), 'pixel pet mouse collision must match the visible container bounds');
assert(siteScript.includes("'喵'.repeat(petMemory.meowLength)"), 'pixel pet meow text generation is missing');
assert(siteScript.includes('meowTextRepeat.textContent = text') && siteStyles.includes('pet-meow-scroll'), 'long pixel pet messages must scroll without covering the counter');
assert(siteStyles.includes('.pixel-pet.is-meow-above .pixel-pet-meow') && siteStyles.includes('.pixel-pet.is-meow-side-right .pixel-pet-meow') && siteStyles.includes('.pixel-pet-counter.is-side-left') && siteStyles.includes('.pixel-pet.is-meow-left:not(.is-meow-side)'), 'pixel pet message and counter must reposition away from each other and viewport edges');
assert(siteScript.includes('function scheduleFrame()'), 'pixel pet animation loop must resume after tab visibility changes');
assert(siteScript.includes('explosionUntil'), 'pixel pet explosion state must survive page navigation');
styleIds.forEach((style) => assert(siteStyles.includes(`data-style="${style}"`), `css/site.css is missing the ${style} preset`));
for (const background of backgrounds) {
  try {
    const assetPath = resolve(root, `assets/backgrounds/${background}`);
    await access(assetPath);
    const assetStat = await stat(assetPath);
    assert(assetStat.size <= 350 * 1024, `Background image exceeds 350 KB: assets/backgrounds/${background}`);
  } catch {
    errors.push(`Missing illustration asset: assets/backgrounds/${background}`);
  }
}

if (errors.length) {
  console.error(errors.map((error) => `- ${error}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Validated ${htmlPaths.length} HTML pages, ${articlesFeed.articles.length} articles, ${games.length} game records, and ${tools.length} tools.`);
}
