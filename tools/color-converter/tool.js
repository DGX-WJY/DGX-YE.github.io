export default {
  title: '颜色转换器',
  category: '设计与颜色',
  description: '选择或输入 HEX 颜色，即时查看 RGB 与 HSL 数值。',
  tags: ['HEX', 'RGB', 'HSL'],
  order: 30,
  mount(panel, api) {
    const row = api.el('div', 'color-input-row');
    const picker = api.el('input');
    picker.type = 'color';
    picker.value = '#c7f36a';
    picker.setAttribute('aria-label', '选择颜色');
    picker.dataset.colorPicker = '';
    const hexInput = api.el('input');
    hexInput.type = 'text';
    hexInput.value = '#C7F36A';
    hexInput.setAttribute('aria-label', 'HEX 颜色值');
    hexInput.dataset.colorHex = '';
    row.append(picker, hexInput);
    const swatches = api.el('div', 'color-swatches');
    const readouts = api.el('div', 'color-readouts');
    const message = api.el('p', 'color-message');
    panel.append(row, swatches, readouts, message);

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
      message.textContent = '';
      hexInput.value = hex;
      picker.value = hex;
      swatches.style.backgroundColor = hex;
      readouts.replaceChildren(
        api.el('span', '', `RGB ${red}, ${green}, ${blue}`),
        api.el('span', '', `HSL ${Math.round(hue)}°, ${Math.round(saturation * 100)}%, ${Math.round(lightness * 100)}%`)
      );
      return true;
    }

    panel.addEventListener('input', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.matches('[data-color-hex]')) {
        if (!updateColor(target.value)) {
          target.setCustomValidity('请输入 6 位 HEX 颜色值，例如 #C7F36A');
          message.textContent = '请输入有效的 6 位 HEX 颜色值。';
        } else {
          target.setCustomValidity('');
        }
      } else if (target.matches('[data-color-picker]')) {
        updateColor(target.value);
        hexInput.setCustomValidity('');
      }
    });

    updateColor('#c7f36a');
  },
};
