export default {
  title: 'JSON 整理器',
  category: '文本与数据',
  description: '校验 JSON 并按需格式化或压缩，错误会在本地即时提示。',
  tags: ['JSON', '开发', '格式化'],
  order: 10,
  mount(panel, api) {
    function showOutput(text, isError) {
      const output = panel.querySelector('.tool-output');
      if (!output) return;
      output.textContent = text;
      output.classList.toggle('tool-error', isError);
      output.setAttribute('role', isError ? 'alert' : 'status');
      output.dataset.state = isError ? 'error' : 'result';
    }

    const input = api.el('textarea');
    input.dataset.toolInput = '';
    input.setAttribute('aria-label', 'JSON 整理器输入');
    input.placeholder = '{"hello":"world"}';

    const actions = api.el('div', 'tool-panel-actions');
    [['format', '格式化'], ['minify', '压缩'], ['copy', '复制结果']].forEach(([action, label]) => {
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
        const result = JSON.stringify(JSON.parse(input.value), null, action === 'minify' ? 0 : 2);
        showOutput(result, false);
      } catch (error) {
        showOutput(`处理失败：${error.message}`, true);
      }
    });
  },
};
