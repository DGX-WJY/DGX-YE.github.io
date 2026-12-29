import { $, el, importData, renderPageIntro } from './utils.js';

const DEFAULT_SOURCE = '/about/data/page.js';
const main = $('main[data-page-content]');

function appendTitleLines(element, lines) {
  if (!Array.isArray(lines)) return;
  lines
    .filter((line) => typeof line === 'string')
    .forEach((line, index) => {
      if (index > 0) element.append(document.createElement('br'));
      element.append(line);
    });
}

function appendArrow(link) {
  link.append(' ');
  const arrow = el('span', '', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow);
  return link;
}

function buildCopy(copy) {
  const wrapper = el('div', 'about-copy');
  if (!copy || typeof copy !== 'object') return wrapper;
  wrapper.append(el('p', 'eyebrow', typeof copy.eyebrow === 'string' ? copy.eyebrow : ''));
  const heading = el('h2');
  appendTitleLines(heading, copy.titleLines);
  wrapper.append(heading);
  const paragraphs = Array.isArray(copy.paragraphs) ? copy.paragraphs : [];
  paragraphs.forEach((text) => {
    if (typeof text === 'string') wrapper.append(el('p', '', text));
  });
  if (copy.action && typeof copy.action === 'object') {
    const link = el('a', 'button button-dark');
    link.href = copy.action.href || '#';
    link.append(typeof copy.action.label === 'string' ? copy.action.label : '');
    appendArrow(link);
    wrapper.append(link);
  }
  return wrapper;
}

function buildAside(aside) {
  const card = el('aside', 'about-card');
  if (!aside || typeof aside !== 'object') return card;
  if (aside.image && typeof aside.image === 'object' && aside.image.src) {
    const image = el('img');
    image.src = aside.image.src;
    image.alt = typeof aside.image.alt === 'string' ? aside.image.alt : '';
    if (aside.image.width) image.width = aside.image.width;
    if (aside.image.height) image.height = aside.image.height;
    card.append(image);
  }
  card.append(el('p', 'eyebrow', typeof aside.eyebrow === 'string' ? aside.eyebrow : ''));
  const list = el('ul');
  (Array.isArray(aside.items) ? aside.items : []).forEach((item) => {
    if (typeof item === 'string') list.append(el('li', '', item));
  });
  card.append(list);
  if (aside.link && typeof aside.link === 'object') {
    const href = typeof aside.link.href === 'string' ? aside.link.href : '#';
    const link = el('a', '', typeof aside.link.label === 'string' ? aside.link.label : '');
    link.href = href;
    if (/^https?:\/\//i.test(href)) link.rel = 'noopener noreferrer';
    card.append(link);
  }
  return card;
}

function buildContact(contact) {
  const section = el('section', 'contact-strip');
  if (!contact || typeof contact !== 'object') return section;
  section.append(
    el('p', 'eyebrow', typeof contact.eyebrow === 'string' ? contact.eyebrow : ''),
    el('h2', '', typeof contact.title === 'string' ? contact.title : ''),
    el('p', '', typeof contact.text === 'string' ? contact.text : '')
  );
  if (contact.link && typeof contact.link === 'object') {
    const link = el('a', 'text-link');
    link.href = contact.link.href || '#';
    link.append(typeof contact.link.label === 'string' ? contact.link.label : '');
    appendArrow(link);
    section.append(link);
  }
  return section;
}

async function init() {
  if (!main) return;
  const source = main.dataset.pageContent || DEFAULT_SOURCE;
  try {
    const data = await importData(source);
    if (!data || typeof data !== 'object') throw new Error('页面数据格式无效');
    const intro = el('header', 'page-intro');
    renderPageIntro(intro, data.intro);
    const grid = el('section', 'about-grid');
    grid.append(buildCopy(data.copy), buildAside(data.aside));
    main.replaceChildren(intro, grid, buildContact(data.contact));
  } catch (error) {
    console.error('[About] Could not load the about page content.', error);
    main.replaceChildren(el('p', 'empty-state', `关于页面加载失败：${error.message}`));
  }
}

init();
