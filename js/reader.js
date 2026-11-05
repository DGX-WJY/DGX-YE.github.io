(function () {
  'use strict';

  const progress = document.querySelector('[data-progress]');
  const articleBody = document.querySelector('.article-reader-body');
  const articleReader = document.querySelector('.article-reader');

  let mediaDialog;
  let mediaStage;
  let mediaTitle;
  let mediaCaption;
  let pageScrollY = 0;
  let bodyStyles;
  let rootOverflow;

  function lockPageScroll() {
    pageScrollY = window.scrollY;
    rootOverflow = document.documentElement.style.overflow;
    bodyStyles = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow
    };
    document.documentElement.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${pageScrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
  }

  function unlockPageScroll() {
    document.documentElement.style.overflow = rootOverflow;
    document.body.style.position = bodyStyles.position;
    document.body.style.top = bodyStyles.top;
    document.body.style.width = bodyStyles.width;
    document.body.style.overflow = bodyStyles.overflow;
    window.scrollTo(0, pageScrollY);
  }

  function createMediaDialog() {
    mediaDialog = document.createElement('dialog');
    mediaDialog.className = 'media-viewer';
    mediaDialog.setAttribute('aria-labelledby', 'media-viewer-title');

    const panel = document.createElement('section');
    panel.className = 'media-viewer-panel';
    const header = document.createElement('header');
    header.className = 'media-viewer-header';
    const heading = document.createElement('div');
    heading.className = 'media-viewer-heading';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'MEDIA PREVIEW';
    mediaTitle = document.createElement('h2');
    mediaTitle.id = 'media-viewer-title';
    heading.append(eyebrow, mediaTitle);

    const closeButton = document.createElement('button');
    closeButton.className = 'media-viewer-close';
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', '关闭媒体预览');
    closeButton.textContent = '×';
    closeButton.addEventListener('click', () => mediaDialog.close());
    header.append(heading, closeButton);

    mediaStage = document.createElement('div');
    mediaStage.className = 'media-viewer-stage';
    mediaCaption = document.createElement('p');
    mediaCaption.className = 'media-viewer-caption';
    panel.append(header, mediaStage, mediaCaption);
    mediaDialog.append(panel);
    mediaDialog.addEventListener('click', (event) => {
      if (event.target === mediaDialog) mediaDialog.close();
    });
    mediaDialog.addEventListener('close', () => {
      const video = mediaStage.querySelector('video');
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      mediaStage.replaceChildren();
      unlockPageScroll();
    });
    document.body.append(mediaDialog);
  }

  articleReader.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-media-preview]');
    if (!trigger || typeof HTMLDialogElement === 'undefined') return;
    if (!mediaDialog) createMediaDialog();

    const type = trigger.dataset.mediaPreview;
    const source = trigger.dataset.mediaSrc;
    if (!source || !['image', 'video'].includes(type)) return;
    mediaTitle.textContent = trigger.dataset.mediaTitle || (type === 'image' ? '图片预览' : '视频预览');
    mediaCaption.textContent = trigger.dataset.mediaCaption || '';
    mediaCaption.hidden = !mediaCaption.textContent;

    if (type === 'image') {
      const image = document.createElement('img');
      image.alt = trigger.dataset.mediaTitle || '';
      image.decoding = 'async';
      image.fetchPriority = 'high';
      image.src = source;
      mediaStage.replaceChildren(image);
    } else {
      const video = document.createElement('video');
      video.controls = true;
      video.playsInline = true;
      video.preload = 'none';
      video.setAttribute('aria-label', mediaTitle.textContent);
      if (trigger.dataset.mediaPoster) video.poster = trigger.dataset.mediaPoster;
      video.src = source;
      mediaStage.replaceChildren(video);
    }

    lockPageScroll();
    mediaDialog.showModal();
  });

  function updateProgress() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const percent = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
    progress.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  }

  document.querySelector('[data-copy-link]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(window.location.href);
      button.textContent = '链接已复制';
    } catch (error) {
      console.error('[Article] Could not copy the article link.', error);
      button.textContent = '复制失败，请手动复制地址';
    }
  });
  document.querySelector('[data-print]').addEventListener('click', () => window.print());
  window.addEventListener('scroll', updateProgress, { passive: true });
  updateProgress();
})();
