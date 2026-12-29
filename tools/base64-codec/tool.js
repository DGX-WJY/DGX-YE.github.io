export default {
  title: 'Base64 编解码',
  category: '文本与数据',
  description: '对 UTF-8 文本进行 Base64 编码或解码，不经过服务器。',
  tags: ['Base64', '编码', 'UTF-8'],
  order: 20,
  mount(panel, api) {
    function showOutput(text, isError) {
      const output = panel.querySelector('.tool-output');
      if (!output) return;
      output.textContent = text;
      output.classList.toggle('tool-error', isError);
      output.setAttribute('role', isError ? 'alert' : 'status');
      output.dataset.state = isError ? 'error' : 'result';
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

    const input = api.el('textarea');
    input.dataset.toolInput = '';
    input.setAttribute('aria-label', 'Base64 编解码输入');
    input.placeholder = '输入 UTF-8 文本';

    const actions = api.el('div', 'tool-panel-actions');
    [['encode', '编码'], ['decode', '解码'], ['copy', '复制结果']].forEach(([action, label]) => {
      const button = api.el('button', '', label);
      button.type = 'button';
      button.dataset.action = action;
      actions.append(button);
    });

    const output = api.el('pre', 'tool-output', '结果显示在这里');
    panel.append(input, actions, output);

    panel.addEventListener('click', async (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const button = target.closest('button[data-action]');
      if (!button || !panel.contains(button)) return;
      const action = button.dataset.action;

      if (action === 'copy') {
        const text = output.textContent;
        const ready = output.dataset.state === 'result' && text.trim().length > 0;
        if (!ready) {
          api.flashButtonLabel(button, '请先执行转换');
          return;
        }
        try {
          await api.copyText(text);
          api.flashButtonLabel(button, '已复制');
        } catch (error) {
          console.error('[Toolbox] Could not copy the result.', error);
          showOutput('复制失败，请检查浏览器剪贴板权限。', true);
        }
        return;
      }

      try {
        const result = action === 'encode' ? toBase64(input.value) : fromBase64(input.value);
        showOutput(result, false);
      } catch (error) {
        showOutput(`处理失败：${error.message}`, true);
      }
    });
  },
};
