(function () {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  if (document.body) {
    const page = document.body.dataset.page;
    const activeNav = page === 'article' ? 'articles' : page;
    const currentLink = activeNav ? document.querySelector(`[data-nav="${activeNav}"]`) : null;
    if (currentLink) currentLink.setAttribute('aria-current', 'page');
  }

  const styles = [
    { id: 'default', label: '青柠夜色 · 无衬线' },
    { id: 'sakura', label: '樱花物语 · 柔和衬线' },
    { id: 'paper', label: '暖纸书房 · 复古衬线' },
    { id: 'arcade', label: '像素街机 · 等宽字体' },
    { id: 'ocean', label: '深海薄荷 · 海风衬线' }
  ];
  const cardStyles = [
    { id: 'default', label: '简约卡片' },
    { id: 'rounded', label: '柔和圆角' },
    { id: 'framed', label: '强调边框' }
  ];
  const backgrounds = [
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
  const BG_KEY = 'yehack:bg';
  const BG_PREV_KEY = 'yehack:bg-prev';
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const announcement = document.querySelector('[data-style-announcement]');
  const styleButton = document.querySelector('.style-toggle');
  const backgroundButton = document.querySelector('.background-toggle');
  const themeButton = document.querySelector('.theme-toggle');

  function safeSessionGet(key) {
    try {
      return sessionStorage.getItem(key);
    } catch (error) {
      console.warn(`[Appearance] Could not read ${key} from session storage.`, error);
      return null;
    }
  }

  function safeSessionSet(key, value) {
    try {
      sessionStorage.setItem(key, value);
    } catch (error) {
      console.warn(`[Appearance] Could not save ${key} in session storage.`, error);
    }
  }

  function safeLocalGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.warn(`[Appearance] Could not read ${key} from local storage.`, error);
      return null;
    }
  }

  function safeLocalSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn(`[Appearance] Could not save ${key} in local storage.`, error);
    }
  }

  const savedCardStyle = safeSessionGet('yehack-card-style');
  root.dataset.cardStyle = cardStyles.some((style) => style.id === savedCardStyle) ? savedCardStyle : 'default';

  const selectedStyle = safeLocalGet('yehack-style') || 'default';
  root.dataset.style = styles.some((style) => style.id === selectedStyle) ? selectedStyle : 'default';

  function applyStyleAnnouncement() {
    const style = styles.find((item) => item.id === root.dataset.style) || styles[0];
    if (styleButton) {
      styleButton.title = `当前：${style.label} · 点击切换`;
      styleButton.setAttribute('aria-label', `当前风格：${style.label}，点击切换风格`);
    }
    if (announcement) announcement.textContent = `已切换到${style.label}风格`;
    if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }

  function changeStyle() {
    const currentIndex = styles.findIndex((style) => style.id === root.dataset.style);
    const next = styles[(currentIndex + 1) % styles.length];
    root.dataset.style = next.id;
    applyStyleAnnouncement();
    safeLocalSet('yehack-style', next.id);
  }

  function isValidBackground(name) {
    return typeof name === 'string' && backgrounds.includes(name);
  }

  function randomBackground(excluded) {
    const pool = backgrounds.filter((name) => !excluded.includes(name));
    const source = pool.length ? pool : backgrounds;
    return source[Math.floor(Math.random() * source.length)];
  }

  function backgroundLabel(name) {
    return name.replace(/\.(svg|png|webp)$/i, '').replaceAll('-', ' ');
  }

  function updateBackgroundButton() {
    if (!backgroundButton) return;
    const current = root.dataset.bg;
    const label = current ? backgroundLabel(current) : '未知';
    const cardStyle = cardStyles.find((style) => style.id === root.dataset.cardStyle) || cardStyles[0];
    backgroundButton.title = `当前背景：${label}；卡片：${cardStyle.label} · 点击同时更换`;
    backgroundButton.setAttribute('aria-label', `当前背景：${label}，当前卡片样式：${cardStyle.label}，点击同时更换`);
  }

  function applyBackground(name) {
    if (!isValidBackground(name)) return;
    root.dataset.bg = name;
    root.style.setProperty('--ambient-image', `url("/assets/backgrounds/${name}")`);
    safeSessionSet(BG_KEY, name);
    updateBackgroundButton();
  }

  function chooseBackground() {
    const current = isValidBackground(root.dataset.bg) ? root.dataset.bg : '';
    const previous = safeSessionGet(BG_PREV_KEY);
    const excluded = [current, previous].filter(isValidBackground);
    const chosen = randomBackground(excluded);
    if (current) safeSessionSet(BG_PREV_KEY, current);
    applyBackground(chosen);
  }

  function initBackground() {
    const existing = root.dataset.bg;
    if (isValidBackground(existing)) {
      applyBackground(existing);
      return;
    }
    const stored = safeSessionGet(BG_KEY);
    const previous = safeSessionGet(BG_PREV_KEY);
    const excluded = [stored, previous].filter(isValidBackground);
    const chosen = randomBackground(excluded);
    if (isValidBackground(stored)) safeSessionSet(BG_PREV_KEY, stored);
    applyBackground(chosen);
  }

  function changeCardStyle() {
    const currentIndex = cardStyles.findIndex((style) => style.id === root.dataset.cardStyle);
    const next = cardStyles[(currentIndex + 1) % cardStyles.length];
    root.dataset.cardStyle = next.id;
    safeSessionSet('yehack-card-style', next.id);
  }

  applyStyleAnnouncement();
  initBackground();
  if (styleButton) styleButton.addEventListener('click', changeStyle);
  if (backgroundButton) {
    backgroundButton.addEventListener('click', () => {
      changeCardStyle();
      chooseBackground();
    });
  }

  const menuButton = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('.primary-nav');
  if (menuButton && navigation) {
    const isMenuOpen = () => menuButton.getAttribute('aria-expanded') === 'true';
    const setMenuOpen = (open, focusButton) => {
      menuButton.setAttribute('aria-expanded', String(open));
      navigation.classList.toggle('is-open', open);
      if (!open && focusButton) menuButton.focus();
    };
    menuButton.addEventListener('click', () => setMenuOpen(!isMenuOpen()));
    navigation.addEventListener('click', (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('a')) setMenuOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isMenuOpen()) setMenuOpen(false, true);
    });
    document.addEventListener('click', (event) => {
      if (!isMenuOpen()) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (navigation.contains(target) || menuButton.contains(target)) return;
      setMenuOpen(false);
    });
  }

  const savedTheme = safeLocalGet('yehack-theme') || '';
  if (savedTheme === 'light') root.dataset.theme = 'light';
  if (themeButton) {
    const syncThemeLabel = () => {
      themeButton.setAttribute('aria-label', root.dataset.theme === 'light' ? '切换深色主题' : '切换浅色主题');
    };
    syncThemeLabel();
    themeButton.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'light' ? 'dark' : 'light';
      if (nextTheme === 'light') root.dataset.theme = 'light';
      else delete root.dataset.theme;
      if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--bg').trim();
      syncThemeLabel();
      safeLocalSet('yehack-theme', nextTheme);
    });
  }

  function petScriptUrl() {
    const script = document.querySelector('script[src*="/js/site.js"]');
    let version = '';
    try {
      if (script) version = new URL(script.src, window.location.href).searchParams.get('v') || '';
    } catch (error) {
      version = '';
    }
    return '/js/pet.js' + (version ? `?v=${encodeURIComponent(version)}` : '');
  }

  const pet = document.querySelector('[data-pixel-pet]');
  if (pet) {
    const injectPet = () => {
      if (!document.body || document.querySelector('script[data-pet-script]')) return;
      const script = document.createElement('script');
      script.src = petScriptUrl();
      script.async = true;
      script.dataset.petScript = 'true';
      document.body.append(script);
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(injectPet, { timeout: 2000 });
    } else {
      window.setTimeout(injectPet, 200);
    }
  }
})();
