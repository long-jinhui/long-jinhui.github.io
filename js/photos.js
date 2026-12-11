(() => {
  const journal = document.querySelector('.photo-journal');
  // 图片请求失败时保留封面画幅、署名和点击原图的入口；兼容脚本就绪前的失败。
  function markUnavailable(image) {
    image.closest('.journal-image')?.classList.add('is-unavailable');
  }
  journal.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement) markUnavailable(event.target);
  }, true);
  journal.querySelectorAll('.journal-image img').forEach(image => {
    if (image.complete && !image.naturalWidth) markUnavailable(image);
  });
  const viewer = journal.querySelector('dialog');
  if (!viewer?.showModal) return;
  const image = viewer.querySelector('.journal-full');
  const zoom = viewer.querySelector('.journal-zoom');
  const back = viewer.querySelector('[data-back]');
  const slot = viewer.querySelector('[data-credit]');
  const prev = viewer.querySelector('[data-prev]');
  const next = viewer.querySelector('[data-next]');
  const indexList = viewer.querySelector('.journal-viewer-index');
  let photos = [];

  // 直接复用相册网格的缩略图地址，切换相册时重建缩略图索引。
  function buildIndex() {
    indexList.hidden = photos.length < 2;
    if (indexList.hidden) {
      indexList.replaceChildren();
      return;
    }
    indexList.replaceChildren(...photos.map((link, index) => {
      const thumbnail = link.querySelector('img');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', thumbnail.alt);
      const preview = document.createElement('img');
      preview.src = thumbnail.currentSrc || thumbnail.getAttribute('src');
      preview.alt = '';
      preview.loading = 'lazy';
      button.append(preview);
      button.addEventListener('click', () => show(index));
      return button;
    }));
  }
  let position = 0;
  let opener;

  // 用 API 提供的尺寸先布局，本地和图床图片在加载完成后用自然尺寸校正。
  function sizePreview(width, height) {
    if (width && height) {
      viewer.style.setProperty('--journal-ratio', width / height);
    }
  }
  image.addEventListener('load', () => sizePreview(image.naturalWidth, image.naturalHeight));

  // 横竖比例决定显示区域；只在原图模式加载未缩放的高质量地址。
  function setOriginal(open) {
    const link = photos[position];
    viewer.classList.toggle('is-original', open);
    viewer.classList.remove('is-pixel');
    back.hidden = !open;
    zoom.setAttribute('aria-label', open ? '按实际像素查看' : '查看原图');
    let src = link.dataset.previewSrc;
    if (open) {
      src = link.dataset.originalSrc;
    } else if (link.hasAttribute('data-unsplash-preview')) {
      const url = new URL(src);
      const pixelWidth = Math.ceil(Math.min(viewer.clientWidth, 1180) * window.devicePixelRatio);
      url.searchParams.set('w', Math.min(2400, pixelWidth));
      src = url.href;
    }
    image.src = src;
    viewer.scrollTop = 0;
  }

  zoom.onclick = () => {
    if (!viewer.classList.contains('is-original')) {
      setOriginal(true);
      back.focus();
      return;
    }
    const actualSize = viewer.classList.toggle('is-pixel');
    zoom.setAttribute('aria-label', actualSize ? '适应窗口' : '按实际像素查看');
  };
  back.onclick = () => {
    setOriginal(false);
    zoom.focus();
  };
  viewer.addEventListener('cancel', event => {
    if (!viewer.classList.contains('is-original')) return;
    event.preventDefault();
    back.click();
  });

  // 链接的默认目标是原比例大图；支持 dialog 时在当前组内循环浏览。
  function show(index) {
    position = (index + photos.length) % photos.length;
    const link = photos[position];
    const thumbnail = link.querySelector('img');
    image.alt = thumbnail.alt;
    viewer.style.removeProperty('--journal-ratio');
    sizePreview(thumbnail.getAttribute('width') || thumbnail.naturalWidth, thumbnail.getAttribute('height') || thumbnail.naturalHeight);
    const credit = link.parentElement.querySelector('.journal-source');
    slot.replaceChildren();
    slot.hidden = !credit;
    setOriginal(false);

    // 所有翻图入口共用当前项，且只滚动索引本身。
    indexList.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const current = indexList.children[position];
    if (current) {
      current.setAttribute('aria-current', 'true');
      const viewport = indexList.getBoundingClientRect();
      const bounds = current.getBoundingClientRect();
      indexList.scrollLeft += Math.min(0, bounds.left - viewport.left) + Math.max(0, bounds.right - viewport.right);
    }
    if (credit) slot.append(credit.content.cloneNode(true));
    viewer.querySelector('[data-counter]').textContent = (position + 1) + ' / ' + photos.length;
    prev.hidden = next.hidden = photos.length === 1;
  }

  journal.addEventListener('click', event => {
    const link = event.target.closest('.journal-image');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    opener = link;
    // 封面保留相册链接作为回退，弹窗内从模板读取同组其余照片。
    const coverAlbum = link.closest('.annual-entry');
    photos = coverAlbum
      ? [link, ...coverAlbum.querySelector('.journal-cover-photos').content.querySelectorAll('.journal-image')]
      : Array.from(link.closest('.journal-album').querySelectorAll('.journal-image'));
    buildIndex();
    viewer.showModal();
    show(photos.indexOf(link));
  });
  prev.onclick = () => show(position - 1);
  next.onclick = () => show(position + 1);
  viewer.querySelector('[data-close]').onclick = () => viewer.close();
  viewer.addEventListener('keydown', event => {
    if (viewer.classList.contains('is-original')) return;
    if (event.key === 'ArrowLeft') prev.click();
    if (event.key === 'ArrowRight') next.click();
  });
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const rect = viewer.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
  });
  viewer.addEventListener('close', () => {
    viewer.querySelector('[data-credit]').replaceChildren();
    opener?.focus({ preventScroll: true });
  });
})();
