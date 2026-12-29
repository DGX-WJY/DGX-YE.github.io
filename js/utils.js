export function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = text;
  return element;
}

export function $(selector, scope = document) {
  return scope.querySelector(selector);
}

export function $$(selector, scope = document) {
  return Array.from(scope.querySelectorAll(selector));
}

export async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export async function importData(path) {
  if (typeof path !== 'string' || !path.trim()) throw new Error('数据模块路径无效');
  let module;
  try {
    module = await import(path);
  } catch (error) {
    const reason = error && error.message ? error.message : String(error);
    throw new Error(`无法加载数据模块 ${path}：${reason}`);
  }
  if (!module || !('default' in module)) {
    throw new Error(`数据模块缺少 default 导出：${path}`);
  }
  return module.default;
}

export function renderPageIntro(container, intro) {
  if (!container) return;
  if (!intro || typeof intro !== 'object') {
    container.replaceChildren();
    return;
  }
  const eyebrow = el('p', 'eyebrow', typeof intro.eyebrow === 'string' ? intro.eyebrow : '');
  const heading = el('h1');
  const titleLines = Array.isArray(intro.titleLines) ? intro.titleLines : [];
  heading.append(typeof titleLines[0] === 'string' ? titleLines[0] : '');
  if (typeof titleLines[1] === 'string' && titleLines[1]) {
    heading.append(document.createElement('br'), el('span', '', titleLines[1]));
  }
  const text = el('p', '', typeof intro.intro === 'string' ? intro.intro : '');
  container.replaceChildren(eyebrow, heading, text);
}
