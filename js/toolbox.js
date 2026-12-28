import { $, el, fetchJson } from './utils.js';

function init() {
  const workspace = $('[data-tool-workspace]');
  if (!workspace) return;

  function buildPanel(tool) {
    const panel = el('section', 'tool-panel');
    panel.id = `tool-${tool.slug}`;
    panel.dataset.tool = tool.slug;
    panel.setAttribute('aria-labelledby', `${tool.slug}-title`);
    const title = el('h2', '', tool.title);
    title.id = `${tool.slug}-title`;
    panel.append(el('p', 'eyebrow', tool.category), title, el('p', '', tool.description));

    if (tool.slug === 'color-converter') {
      const row = el('div', 'color-input-row');
      const picker = el('input');
      picker.type = 'color';
      picker.value = '#c7f36a';
      picker.setAttribute('aria-label', '选择颜色');
      picker.dataset.colorPicker = '';
      const input = el('input');
      input.type = 'text';
      input.value = '#C7F36A';
      input.setAttribute('aria-label', 'HEX 颜色值');
      input.dataset.colorHex = '';
      row.append(picker, input);
      panel.append(row, el('div', 'color-swatches'), el('div', 'color-readouts'), el('p', 'color-message'));
      return panel;
    }

    const input = el('textarea');
    input.dataset.toolInput = '';
    input.setAttribute('aria-label', `${tool.title}输入`);
    input.placeholder = tool.slug === 'json-formatter' ? '{"hello":"world"}' : '输入 UTF-8 文本';
    panel.append(input);
    const actions = el('div', 'tool-panel-actions');
    const actionNames = tool.slug === 'json-formatter'
      ? [['format', '格式化'], ['minify', '压缩'], ['copy', '复制结果']]
      : [['encode', '编码'], ['decode', '解码'], ['copy', '复制结果']];
    actionNames.forEach(([action, label]) => {
      const button = el('button', '', label);
      button.type = 'button';
      button.dataset.action = action;
      actions.append(button);
    });
    panel.append(actions, el('pre', 'tool-output', '结果显示在这里'));
    return panel;
  }

  function showOutput(panel, text, isError) {
    const output = panel.querySelector('.tool-output');
    if (!output) return;
    output.textContent = text;
    output.classList.toggle('tool-error', isError);
    output.setAttribute('role', isError ? 'alert' : 'status');
    output.dataset.state = isError ? 'error' : 'result';
  }

  function flashButtonLabel(button, label, timeout = 1500) {
    if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
    button.textContent = label;
    window.clearTimeout(Number(button.dataset.labelTimer));
    button.dataset.labelTimer = String(window.setTimeout(() => {
      button.textContent = button.dataset.originalLabel;
    }, timeout));
  }

  function toBase64(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function fromBase64(value) {
    const binary = atob(value.trim());
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }

  workspace.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const button = target.closest('button[data-action]');
    if (!button) return;
    const panel = button.closest('[data-tool]');
    if (!panel) return;
    const input = panel.querySelector('[data-tool-input]');
    const value = input ? input.value : '';
    const action = button.dataset.action;

    if (action === 'copy') {
      const output = panel.querySelector('.tool-output');
      const text = output ? output.textContent : '';
      const ready = Boolean(output) && output.dataset.state === 'result' && text.trim().length > 0;
      if (!ready) {
        flashButtonLabel(button, '请先执行转换');
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        flashButtonLabel(button, '已复制');
      } catch (error) {
        console.error('[Toolbox] Could not copy the result.', error);
        showOutput(panel, '复制失败，请检查浏览器剪贴板权限。', true);
      }
      return;
    }

    try {
      const result = panel.dataset.tool === 'json-formatter'
        ? JSON.stringify(JSON.parse(value), null, action === 'minify' ? 0 : 2)
        : action === 'encode' ? toBase64(value) : fromBase64(value);
      showOutput(panel, result, false);
    } catch (error) {
      showOutput(panel, `处理失败：${error.message}`, true);
    }
  });

  function updateColor(value) {
    const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
    if (!match) return false;
    const hex = `#${match[1].toUpperCase()}`;
    const channels = hex.slice(1).match(/.{2}/g).map((channel) => parseInt(channel, 16));
    const [red, green, blue] = channels;
    const [r, g, b] = channels.map((channel) => channel / 255);
    const maximum = Math.max(r, g, b);
    const minimum = Math.min(r, g, b);
    const difference = maximum - minimum;
    let hue = 0;
    if (difference) {
      if (maximum === r) hue = ((g - b) / difference) % 6;
      else if (maximum === g) hue = (b - r) / difference + 2;
      else hue = (r - g) / difference + 4;
    }
    hue = (hue * 60 + 360) % 360;
    const lightness = (maximum + minimum) / 2;
    const saturation = difference ? difference / (1 - Math.abs(2 * lightness - 1)) : 0;
    const panel = document.querySelector('[data-tool="color-converter"]');
    if (!panel) return true;
    const message = panel.querySelector('.color-message');
    if (message) message.textContent = '';
    const hexInput = panel.querySelector('[data-color-hex]');
    if (hexInput) hexInput.value = hex;
    const picker = panel.querySelector('[data-color-picker]');
    if (picker) picker.value = hex;
    const swatches = panel.querySelector('.color-swatches');
    if (swatches) swatches.style.backgroundColor = hex;
    const readouts = panel.querySelector('.color-readouts');
    if (readouts) {
      readouts.replaceChildren(
        el('span', '', `RGB ${red}, ${green}, ${blue}`),
        el('span', '', `HSL ${Math.round(hue)}°, ${Math.round(saturation * 100)}%, ${Math.round(lightness * 100)}%`)
      );
    }
    return true;
  }

  workspace.addEventListener('input', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.matches('[data-color-hex]')) {
      if (!updateColor(target.value)) {
        target.setCustomValidity('请输入 6 位 HEX 颜色值，例如 #C7F36A');
        const message = document.querySelector('[data-tool="color-converter"] .color-message');
        if (message) message.textContent = '请输入有效的 6 位 HEX 颜色值。';
      } else {
        target.setCustomValidity('');
      }
    } else if (target.matches('[data-color-picker]')) {
      updateColor(target.value);
      const hexInput = document.querySelector('[data-color-hex]');
      if (hexInput) hexInput.setCustomValidity('');
    }
  });

  fetchJson('/data/tools.json')
    .then((tools) => {
      if (!Array.isArray(tools)) throw new Error('工具目录格式无效');
      tools.forEach((tool) => workspace.append(buildPanel(tool)));
      updateColor('#c7f36a');
    })
    .catch((error) => {
      console.error('[Toolbox] Could not load tool definitions.', error);
      workspace.replaceChildren(el('p', 'empty-state', `工具加载失败：${error.message}`));
    });
}

init();
