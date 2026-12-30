import { readdir, stat } from 'node:fs/promises';
import { basename, extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SITE_URL } from './pages.mjs';

export { SITE_URL };
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const IMAGE_EXTENSIONS = new Set(['.avif', '.gif', '.jpg', '.jpeg', '.png', '.webp']);
export const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogg']);
export const IMAGE_MAX_BYTES = 350 * 1024;
export const VIDEO_MAX_BYTES = 12 * 1024 * 1024;
export const BACKGROUND_FILES = [
  'beautiful-1.webp',
  'beautiful-2.webp',
  'beautiful-3.webp',
  'beautiful-4.webp',
  'beautiful-5.webp',
  'beautiful-6.webp',
  'cyberpunk-1.webp',
  'earth-temple.webp',
  'night-train.webp',
  'village-galaxy.webp'
];
export const HOME_ARTICLE_COUNT = 4;
export const PAGE_SIZE = 5;

export function articleUrl(slug) {
  return `${SITE_URL}/article/?slug=${encodeURIComponent(slug)}`;
}

const dateFormatterCN = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeZone: 'UTC' });

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export const escapeXml = escapeHtml;

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function formatDateCN(date) {
  return dateFormatterCN.format(new Date(`${date}T00:00:00Z`));
}

function blockText(block) {
  if (typeof block === 'string') return block;
  if (!block || typeof block !== 'object') return '';
  if (block.type === 'list') {
    return Array.isArray(block.items)
      ? block.items.filter((item) => typeof item === 'string').join(' ')
      : '';
  }
  if (['paragraph', 'heading', 'quote'].includes(block.type)) {
    return typeof block.text === 'string' ? block.text : '';
  }
  return '';
}

export function readingTimeMinutes(content) {
  const blocks = Array.isArray(content) ? content : [];
  const text = blocks.map(blockText).join(' ');
  const cjkCharacters = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return Math.max(1, Math.ceil(cjkCharacters / 300 + words / 200));
}

export function mediaCounts(content) {
  return (Array.isArray(content) ? content : []).reduce((counts, block) => {
    if (block && typeof block === 'object') {
      if (block.type === 'image') counts.images += 1;
      if (block.type === 'video') counts.videos += 1;
    }
    return counts;
  }, { images: 0, videos: 0 });
}

// Validates a "./" media path and returns the decoded path relative to the article directory.
export function resolveMediaRel(src) {
  if (typeof src !== 'string' || !src.startsWith('./')) return null;
  const raw = src.slice(2);
  if (!raw) return null;
  if (raw.includes('\\') || /[\u0000-\u001f]/.test(raw)) return null;
  if (raw.startsWith('/')) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  let decodedTwice;
  try {
    decodedTwice = decodeURIComponent(decoded);
  } catch {
    decodedTwice = decoded;
  }

  for (const candidate of [raw, decoded, decodedTwice]) {
    if (candidate.startsWith('/') || candidate.includes('\\') || /[\u0000-\u001f]/.test(candidate)) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) return null;
    const segments = candidate.split('/');
    if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return null;
  }
  return decoded;
}

function resolveWithin(baseDir, rel) {
  const target = resolve(baseDir, rel);
  const prefix = baseDir.endsWith(sep) ? baseDir : `${baseDir}${sep}`;
  return target.startsWith(prefix) ? target : null;
}

function encodeRelPath(rel) {
  return rel.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

function articlePublicPath(slug, rel) {
  return `/articles/${encodeURIComponent(slug)}/${encodeRelPath(rel)}`;
}

async function checkMediaFile(absPath, maxBytes, label) {
  let info;
  try {
    info = await stat(absPath);
  } catch {
    return `${label}: file not found`;
  }
  if (!info.isFile()) return `${label}: not a regular file`;
  if (info.size === 0) return `${label}: file is empty`;
  if (info.size > maxBytes) return `${label}: size ${info.size} bytes exceeds the ${maxBytes} byte limit`;
  return null;
}

async function normalizeArticle({ slug, dir, raw, errors }) {
  const fail = (message) => {
    errors.push(`articles/${slug}: ${message}`);
  };

  if (typeof raw.title !== 'string' || !raw.title.trim()) fail('title must be a non-empty string');
  if (typeof raw.summary !== 'string' || !raw.summary.trim()) fail('summary must be a non-empty string');
  if (typeof raw.category !== 'string' || !raw.category.trim()) fail('category must be a non-empty string');

  const date = raw.date;
  if (!isValidDate(date)) fail('date must be a valid YYYY-MM-DD date');

  let updatedAt;
  if (raw.updatedAt !== undefined && raw.updatedAt !== null) {
    if (!isValidDate(raw.updatedAt)) {
      fail('updatedAt must be a valid YYYY-MM-DD date');
    } else if (isValidDate(date) && raw.updatedAt < date) {
      fail('updatedAt must not be earlier than date');
    } else {
      updatedAt = raw.updatedAt;
    }
  }

  const { tags, content } = raw;
  if (!Array.isArray(tags) || !tags.length || !tags.every((tag) => typeof tag === 'string' && tag.trim())) {
    fail('tags must be a non-empty array of non-empty strings');
  }
  if (!Array.isArray(content) || !content.length) {
    fail('content must be a non-empty array');
  }

  let cover;
  let coverThumb;
  let coverAlt;
  if (raw.cover !== undefined && raw.cover !== null) {
    const rel = resolveMediaRel(raw.cover);
    if (!rel) {
      fail(`cover must be a "./" relative path inside the article directory (got ${JSON.stringify(raw.cover)})`);
    } else if (!IMAGE_EXTENSIONS.has(extname(rel).toLowerCase())) {
      fail(`cover must use a supported image extension (${[...IMAGE_EXTENSIONS].join(', ')})`);
    } else {
      const coverAbs = resolveWithin(dir, rel);
      if (!coverAbs) {
        fail(`cover escapes the article directory: ${raw.cover}`);
      } else {
        const coverError = await checkMediaFile(coverAbs, IMAGE_MAX_BYTES, `cover image ./${rel}`);
        if (coverError) {
          fail(coverError);
        } else {
          cover = articlePublicPath(slug, rel);
          if (typeof raw.coverAlt !== 'string' || !raw.coverAlt.trim()) {
            fail('coverAlt must be a non-empty string when cover is set');
          } else {
            coverAlt = raw.coverAlt;
          }

          const coverName = basename(rel);
          const coverExt = extname(coverName);
          const coverStem = coverName.slice(0, coverName.length - coverExt.length);
          const thumbName = coverName.toLowerCase() === 'cover.webp'
            ? 'cover-480.webp'
            : `${coverStem}-480.webp`;
          const slash = rel.lastIndexOf('/');
          const thumbRel = slash === -1 ? thumbName : `${rel.slice(0, slash + 1)}${thumbName}`;
          const thumbAbs = resolveWithin(dir, thumbRel);
          let thumbInfo = null;
          if (thumbAbs) {
            try {
              thumbInfo = await stat(thumbAbs);
            } catch {
              thumbInfo = null;
            }
          }
          if (thumbInfo) {
            if (!thumbInfo.isFile() || thumbInfo.size === 0) {
              fail(`cover thumbnail ./${thumbRel}: must be a non-empty file`);
            } else if (thumbInfo.size > IMAGE_MAX_BYTES) {
              fail(`cover thumbnail ./${thumbRel}: size ${thumbInfo.size} bytes exceeds the ${IMAGE_MAX_BYTES} byte limit`);
            } else {
              coverThumb = articlePublicPath(slug, thumbRel);
            }
          }
        }
      }
    }
  }

  if (Array.isArray(content) && content.length) {
    for (const [index, block] of content.entries()) {
      const where = `content[${index}]`;
      if (typeof block === 'string') {
        if (!block.trim()) fail(`${where}: text blocks must not be empty`);
        continue;
      }
      if (!block || typeof block !== 'object' || Array.isArray(block)) {
        fail(`${where}: must be a text string or a structured block object`);
        continue;
      }
      const { type } = block;
      if (type === 'paragraph' || type === 'heading' || type === 'quote') {
        if (typeof block.text !== 'string' || !block.text.trim()) {
          fail(`${where} (${type}): text must be a non-empty string`);
        }
        if (type === 'heading' && block.level !== undefined && block.level !== 2 && block.level !== 3) {
          fail(`${where} (heading): level must be 2 or 3`);
        }
      } else if (type === 'list') {
        if (!Array.isArray(block.items) || !block.items.length ||
          !block.items.every((item) => typeof item === 'string' && item.trim())) {
          fail(`${where} (list): items must be a non-empty array of non-empty strings`);
        }
        if (block.ordered !== undefined && typeof block.ordered !== 'boolean') {
          fail(`${where} (list): ordered must be a boolean when provided`);
        }
      } else if (type === 'image' || type === 'video') {
        const rel = resolveMediaRel(block.src);
        const extensions = type === 'image' ? IMAGE_EXTENSIONS : VIDEO_EXTENSIONS;
        const maxBytes = type === 'image' ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES;
        if (!rel) {
          fail(`${where} (${type}): src must be a "./" relative path inside the article directory`);
        } else if (!extensions.has(extname(rel).toLowerCase())) {
          fail(`${where} (${type}): src must use a supported ${type} extension (${[...extensions].join(', ')})`);
        } else {
          const mediaAbs = resolveWithin(dir, rel);
          if (!mediaAbs) {
            fail(`${where} (${type}): src escapes the article directory`);
          } else {
            const mediaError = await checkMediaFile(mediaAbs, maxBytes, `./${rel}`);
            if (mediaError) fail(`${where} (${type}): ${mediaError}`);
          }
        }
        if (type === 'image') {
          if (typeof block.alt !== 'string' || !block.alt.trim()) {
            fail(`${where} (image): alt must be a non-empty string`);
          }
        } else if (block.poster !== undefined && block.poster !== null) {
          const posterRel = resolveMediaRel(block.poster);
          if (!posterRel) {
            fail(`${where} (video): poster must be a "./" relative path inside the article directory`);
          } else if (!IMAGE_EXTENSIONS.has(extname(posterRel).toLowerCase())) {
            fail(`${where} (video): poster must use a supported image extension`);
          } else {
            const posterAbs = resolveWithin(dir, posterRel);
            if (!posterAbs) {
              fail(`${where} (video): poster escapes the article directory`);
            } else {
              const posterError = await checkMediaFile(posterAbs, IMAGE_MAX_BYTES, `poster ./${posterRel}`);
              if (posterError) fail(`${where} (video): ${posterError}`);
            }
          }
        }
        if (block.caption !== undefined && block.caption !== null && typeof block.caption !== 'string') {
          fail(`${where} (${type}): caption must be a string when provided`);
        }
      } else if (type === 'code') {
        if (typeof block.code !== 'string' || !block.code.trim()) {
          fail(`${where} (code): code must be a non-empty string`);
        }
        if (block.lang !== undefined && block.lang !== null && typeof block.lang !== 'string') {
          fail(`${where} (code): lang must be a string when provided`);
        }
      } else {
        fail(`${where}: unsupported content block type ${JSON.stringify(type)}`);
      }
    }
  }

  return {
    slug,
    title: raw.title,
    summary: raw.summary,
    date: raw.date,
    ...(updatedAt ? { updatedAt } : {}),
    category: raw.category,
    tags: Array.isArray(tags) ? tags.slice() : tags,
    ...(cover ? { cover } : {}),
    ...(coverThumb ? { coverThumb } : {}),
    ...(cover && coverAlt ? { coverAlt } : {}),
    content: Array.isArray(content) ? content.slice() : content,
    mediaCounts: mediaCounts(content),
    readingTimeMinutes: readingTimeMinutes(content)
  };
}

export async function loadArticles(root) {
  const errors = [];
  const articles = [];
  const articlesRoot = resolve(root, 'articles');
  let entries;
  try {
    entries = await readdir(articlesRoot, { withFileTypes: true });
  } catch (error) {
    errors.push(`articles/: could not read directory (${error.code || error.message})`);
    return { articles, errors };
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'data') continue;
    const slug = entry.name;
    if (!SLUG_RE.test(slug)) {
      errors.push(`articles/${slug}: directory name must be a lowercase kebab-case slug (${SLUG_RE})`);
      continue;
    }
    const dir = resolve(articlesRoot, slug);
    const articleFile = resolve(dir, 'article.js');
    let info;
    try {
      info = await stat(articleFile);
      if (!info.isFile()) throw new Error('not a file');
    } catch {
      errors.push(`articles/${slug}: missing article.js`);
      continue;
    }

    let module;
    try {
      module = await import(`${pathToFileURL(articleFile).href}?t=${info.mtimeMs}`);
    } catch (error) {
      errors.push(`articles/${slug}: failed to load article.js (${error.message})`);
      continue;
    }
    const raw = module?.default;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`articles/${slug}: article.js must default-export an article object`);
      continue;
    }

    const before = errors.length;
    const article = await normalizeArticle({ slug, dir, raw, errors });
    if (errors.length === before) articles.push(article);
  }

  articles.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  return { articles, errors };
}

export async function loadTools(root) {
  const errors = [];
  const tools = [];
  const toolsRoot = resolve(root, 'tools');
  let entries;
  try {
    entries = await readdir(toolsRoot, { withFileTypes: true });
  } catch (error) {
    errors.push(`tools/: could not read directory (${error.code || error.message})`);
    return { tools, errors };
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'data') continue;
    const slug = entry.name;
    const label = `tools/${slug}/tool.js`;
    if (!SLUG_RE.test(slug)) {
      errors.push(`${label}: directory name must be a lowercase kebab-case slug (${SLUG_RE})`);
      continue;
    }
    const dir = resolve(toolsRoot, slug);
    const toolFile = resolve(dir, 'tool.js');
    let info;
    try {
      info = await stat(toolFile);
      if (!info.isFile()) throw new Error('not a file');
    } catch {
      errors.push(`${label}: missing tool.js`);
      continue;
    }

    let module;
    try {
      module = await import(`${pathToFileURL(toolFile).href}?t=${info.mtimeMs}`);
    } catch (error) {
      errors.push(`${label}: failed to load tool.js (${error.message})`);
      continue;
    }
    const raw = module?.default;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${label}: tool.js must default-export a tool object`);
      continue;
    }

    const before = errors.length;
    const fail = (message) => errors.push(`${label}: ${message}`);
    if (typeof raw.title !== 'string' || !raw.title.trim()) fail('title must be a non-empty string');
    if (typeof raw.category !== 'string' || !raw.category.trim()) fail('category must be a non-empty string');
    if (typeof raw.description !== 'string' || !raw.description.trim()) fail('description must be a non-empty string');
    if (!Array.isArray(raw.tags) || !raw.tags.length || !raw.tags.every((tag) => typeof tag === 'string' && tag.trim())) {
      fail('tags must be a non-empty array of non-empty strings');
    }
    if (typeof raw.mount !== 'function') fail('mount must be a function');
    if (raw.order !== undefined && raw.order !== null && (typeof raw.order !== 'number' || !Number.isFinite(raw.order))) {
      fail('order must be a finite number when provided');
    }
    if (errors.length !== before) continue;

    tools.push({
      slug,
      title: raw.title,
      category: raw.category,
      description: raw.description,
      tags: raw.tags.slice(),
      order: raw.order ?? null
    });
  }

  tools.sort((a, b) => {
    const aOrdered = a.order !== null;
    const bOrdered = b.order !== null;
    if (aOrdered !== bOrdered) return aOrdered ? -1 : 1;
    if (aOrdered && a.order !== b.order) return a.order < b.order ? -1 : 1;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  return { tools, errors };
}

export function toToolEntry(tool) {
  return {
    slug: tool.slug,
    title: tool.title,
    category: tool.category,
    description: tool.description,
    tags: tool.tags.slice()
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function loadPageData(root, relPath) {
  const absPath = resolve(root, relPath);
  let info;
  try {
    info = await stat(absPath);
  } catch {
    return { data: null, error: `${relPath}: 文件不存在` };
  }
  if (!info.isFile()) {
    return { data: null, error: `${relPath}: 文件不存在` };
  }

  let module;
  try {
    module = await import(`${pathToFileURL(absPath).href}?t=${info.mtimeMs}`);
  } catch (error) {
    return { data: null, error: `${relPath}: failed to load (${error.message})` };
  }
  const data = module?.default;
  if (!isPlainObject(data)) {
    return { data: null, error: `${relPath}: default export must be an object` };
  }
  const intro = data.intro;
  if (!isPlainObject(intro)) {
    return { data: null, error: `${relPath}: missing intro object` };
  }
  if (typeof intro.eyebrow !== 'string') {
    return { data: null, error: `${relPath}: intro.eyebrow must be a string` };
  }
  if (!Array.isArray(intro.titleLines) || intro.titleLines.length < 1 || intro.titleLines.length > 2) {
    return { data: null, error: `${relPath}: intro.titleLines must be an array of 1-2 non-empty strings` };
  }
  if (!intro.titleLines.every((line) => typeof line === 'string' && line.trim().length > 0)) {
    return { data: null, error: `${relPath}: intro.titleLines must contain only non-empty strings` };
  }
  if (typeof intro.intro !== 'string') {
    return { data: null, error: `${relPath}: intro.intro must be a string` };
  }
  return { data, error: null };
}

export function latestUpdate(articles) {
  let latest = '';
  for (const article of articles) {
    const candidate = article.updatedAt || article.date || '';
    if (candidate > latest) latest = candidate;
  }
  return latest;
}

export function toIndexEntry(article) {
  return {
    slug: article.slug,
    title: article.title,
    summary: article.summary,
    date: article.date,
    ...(article.updatedAt ? { updatedAt: article.updatedAt } : {}),
    category: article.category,
    tags: Array.isArray(article.tags) ? article.tags.slice() : [],
    ...(article.cover ? { cover: article.cover } : {}),
    ...(article.coverThumb ? { coverThumb: article.coverThumb } : {}),
    ...(article.coverAlt ? { coverAlt: article.coverAlt } : {}),
    mediaCounts: article.mediaCounts,
    readingTimeMinutes: article.readingTimeMinutes
  };
}

function renderContentBlock(block, slug) {
  const absoluteMedia = (src) => {
    const rel = resolveMediaRel(src);
    const url = rel ? `${SITE_URL}/articles/${encodeURIComponent(slug)}/${encodeRelPath(rel)}` : String(src);
    return escapeHtml(url);
  };
  const captionOf = (blockValue) => (
    typeof blockValue.caption === 'string' && blockValue.caption.trim()
      ? `<figcaption>${escapeHtml(blockValue.caption)}</figcaption>`
      : ''
  );

  if (typeof block === 'string') return `<p>${escapeHtml(block)}</p>`;
  if (!block || typeof block !== 'object') return '';
  switch (block.type) {
    case 'paragraph':
      return `<p>${escapeHtml(block.text ?? '')}</p>`;
    case 'heading': {
      const level = block.level === 3 ? 3 : 2;
      return `<h${level}>${escapeHtml(block.text ?? '')}</h${level}>`;
    }
    case 'quote':
      return `<blockquote>${escapeHtml(block.text ?? '')}</blockquote>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = (Array.isArray(block.items) ? block.items : [])
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('');
      return `<${tag}>${items}</${tag}>`;
    }
    case 'image':
      return `<figure class="article-media article-image"><img src="${absoluteMedia(block.src)}" alt="${escapeHtml(block.alt ?? '')}" loading="lazy" decoding="async" width="1600" height="900">${captionOf(block)}</figure>`;
    case 'video': {
      const poster = block.poster ? ` poster="${absoluteMedia(block.poster)}"` : '';
      return `<figure class="article-media article-video"><video controls preload="none" playsinline${poster} src="${absoluteMedia(block.src)}"></video>${captionOf(block)}</figure>`;
    }
    case 'code': {
      const lang = typeof block.lang === 'string' ? block.lang.trim().toLowerCase() : '';
      const langClass = /^[a-z0-9+#._-]+$/.test(lang) ? ` class="language-${escapeHtml(lang)}"` : '';
      return `<pre class="article-code"><code${langClass}>${escapeHtml(block.code ?? '')}</code></pre>`;
    }
    default:
      return '';
  }
}

export function renderContentHtml(article) {
  const blocks = Array.isArray(article?.content) ? article.content : [];
  const slug = article?.slug ?? '';
  return blocks.map((block) => renderContentBlock(block, slug)).filter(Boolean).join('\n');
}
