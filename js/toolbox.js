import { $, el, fetchJson, importData } from './utils.js';

const DEFAULT_SOURCE = '/tools/data/tools.json';
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function flashButtonLabel(button, label, timeout = 1500) {
  if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
  button.textContent = label;
  window.clearTimeout(Number(button.dataset.labelTimer));
  button.dataset.labelTimer = String(window.setTimeout(() => {
    button.textContent = button.dataset.originalLabel;
  }, timeout));
}

const api = {
  el,
  flashButtonLabel,
  copyText(text) {
    return navigator.clipboard.writeText(text);
  }
};

function buildPanel(tool) {
  const panel = el('section', 'tool-panel');
  panel.id = `tool-${tool.slug}`;
  panel.dataset.tool = tool.slug;
  panel.setAttribute('aria-labelledby', `${tool.slug}-title`);
  const title = el('h2', '', tool.title);
  title.id = `${tool.slug}-title`;
  panel.append(
    el('p', 'eyebrow', tool.category),
    title,
    el('p', '', tool.description)
  );
  return panel;
}

function updateWorkspaceLoadingText(workspace) {
  const pageHost = document.querySelector('[data-page-content]');
  const pageSource = pageHost && pageHost.dataset ? pageHost.dataset.pageContent : '';
  if (!pageSource) return;
  importData(pageSource)
    .then((data) => {
      if (!data || typeof data !== 'object' || typeof data.workspaceLoadingText !== 'string') return;
      const note = workspace.querySelector('.loading-note');
      if (note) note.textContent = data.workspaceLoadingText;
    })
    .catch((error) => {
      console.warn('[Toolbox] Could not load the page content.', error);
    });
}

async function init() {
  const workspace = $('[data-tool-workspace]');
  if (!workspace) return;
  const source = workspace.dataset.source || DEFAULT_SOURCE;
  updateWorkspaceLoadingText(workspace);

  let tools;
  try {
    const data = await fetchJson(source);
    if (Array.isArray(data)) tools = data;
    else if (data && Array.isArray(data.tools)) tools = data.tools;
    else throw new Error('工具目录格式无效');
  } catch (error) {
    console.error('[Toolbox] Could not load tool definitions.', error);
    workspace.replaceChildren(el('p', 'empty-state', `工具加载失败：${error.message}`));
    return;
  }

  workspace.replaceChildren();
  for (const tool of tools) {
    if (!tool || typeof tool !== 'object' || typeof tool.slug !== 'string' ||
        !SLUG_PATTERN.test(tool.slug) || typeof tool.title !== 'string') {
      console.error('[Toolbox] Skipped an invalid tool entry.', tool);
      continue;
    }
    const panel = buildPanel(tool);
    workspace.append(panel);
    try {
      const module = await import(`/tools/${tool.slug}/tool.js`);
      const definition = module && module.default;
      if (!definition || typeof definition.mount !== 'function') {
        throw new Error('工具模块缺少 mount 函数');
      }
      await definition.mount(panel, api);
    } catch (error) {
      console.error(`[Toolbox] Could not mount tool "${tool.slug}".`, error);
      panel.append(el('p', 'empty-state', `工具加载失败：${error.message}`));
    }
  }

  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target && workspace.contains(target)) target.scrollIntoView();
  }
}

init();
