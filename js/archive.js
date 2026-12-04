(() => {
  const archive = document.getElementById('archive-writings');
  if (!archive) return;

  const stage = archive.querySelector('.archive-entries');
  const entries = Array.from(stage.querySelectorAll('.archive-entry'), link => ({
    link, year: link.previousElementSibling, categories: JSON.parse(link.dataset.categories),
    number: link.querySelector('.archive-number')
  }));
  const filters = Array.from(archive.querySelectorAll('[data-archive-category]'));
  const views = Array.from(archive.querySelectorAll('[data-archive-view]'));
  const count = document.getElementById('archive-count');
  let point, frame = 0;

  const spine = archive.querySelector('.archive-spine');
  const spineList = spine.querySelector('.archive-spine-list');
  const topYears = archive.querySelector('.archive-top-years');
  const topYearToggle = topYears.querySelector('.archive-top-year-toggle');
  const topYearMenu = document.getElementById('archive-top-year-menu');
  const topYearViewport = matchMedia('(max-width:1023px)');
  const compactView = matchMedia('(max-width:639px)');
  const stickyYears = matchMedia('(max-width:1023px)');
  let visibleChapters = new Map();
  let indexedCategory;
  let activeYear;
  let scrollLockUntil = 0;
  let cancelYearArrival = () => {};
  let spyFrame = 0;

  function renderFromUrl() {
    cancelYearArrival();
    const params = new URLSearchParams(location.search);
    setView(params.get('view') === 'grid' ? 'grid' : 'stream');
    const requested = params.get('category') || '';
    const category = filters.some(button => button.dataset.archiveCategory === requested) ? requested : '';
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.archiveCategory === category));

    const matches = entries.filter(entry => !category || entry.categories.includes(category));
    const shown = new Map(matches.map((entry, index) => [entry, index + 1]));
    const yearCounts = new Map();
    for (const entry of matches) {
      const year = entry.year.dataset.year;
      yearCounts.set(year, (yearCounts.get(year) || 0) + 1);
    }
    visibleChapters = new Map();
    let lastYear;
    for (const entry of entries) {
      const number = shown.get(entry);
      const year = entry.year.dataset.year;
      entry.link.hidden = number === undefined;
      entry.year.hidden = number === undefined || year === lastYear;
      const heading = entry.year.querySelector('h2');
      entry.year.removeAttribute('id');
      heading.removeAttribute('id');
      heading.classList.remove('is-arrived');
      if (!entry.year.hidden) {
        entry.year.querySelector('.archive-year-count').textContent = yearCounts.get(year) + ' 篇';
        if (!visibleChapters.has(year)) {
          visibleChapters.set(year, entry.year);
          entry.year.id = 'year-chapter-' + year;
          heading.id = 'year-num-' + year;
        }
      }
      if (number !== undefined) {
        entry.number.textContent = String(number).padStart(2, '0');
        lastYear = year;
      }
    }
    count.textContent = String(matches.length).padStart(2, '0');
    clearGlow();
    if (category !== indexedCategory) {
      indexedCategory = category;
      updateSpine(yearCounts);
    }
    const year = location.hash.match(/^#year-chapter-(\d{4})$/)?.[1];
    if (year && visibleChapters.has(year)) scrollToYear(year);
    else {
      scrollLockUntil = 0;
      updateScrollYear();
    }
  }

  function scrollToYear(year) {
    const chapter = visibleChapters.get(year);
    if (!chapter) return;
    cancelYearArrival();
    scrollLockUntil = performance.now() + 1200;
    selectYear(year);

    const heading = chapter.querySelector('h2');
    const started = performance.now();
    const margin = parseFloat(getComputedStyle(chapter).scrollMarginTop) || 0;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    let chapterTop = chapter.getBoundingClientRect().top;
    if (stickyYears.matches) {
      const gap = parseFloat(getComputedStyle(stage).rowGap) || 0;
      chapterTop = chapter.nextElementSibling.getBoundingClientRect().top - chapter.offsetHeight - gap;
    }
    const target = Math.max(0, Math.min(maxScroll, window.scrollY + chapterTop - margin));
    let fallback;
    let pulse;

    function stop() {
      clearTimeout(fallback);
      clearTimeout(pulse);
      document.removeEventListener('scrollend', onScrollEnd);
    }

    function playAfterLanding() {
      stop();
      pulse = setTimeout(() => {
        if (location.hash !== '#year-chapter-' + year || chapter.hidden) return;
        heading.classList.remove('is-arrived');
        void heading.offsetWidth;
        heading.classList.add('is-arrived');
      }, Math.max(0, 200 - (performance.now() - started)));
    }

    function onScrollEnd() {
      if (Math.abs(window.scrollY - target) <= 2) playAfterLanding();
    }

    cancelYearArrival = stop;
    document.addEventListener('scrollend', onScrollEnd);
    fallback = setTimeout(playAfterLanding, 1000);
    if (Math.abs(window.scrollY - target) <= 2) playAfterLanding();
    else if (stickyYears.matches) window.scrollTo({ top: target, behavior: 'smooth' });
    else chapter.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function updateSpine(yearCounts) {
    spine.hidden = yearCounts.size <= 1;
    spineList.replaceChildren();
    topYears.hidden = spine.hidden;
    setTopYearMenu(false);
    topYearMenu.replaceChildren();
    activeYear = undefined;
    for (const [year, count] of yearCounts) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'archive-spine-button';
      button.dataset.year = year;
      button.setAttribute('aria-label', '跳转至 ' + year + ' 年，共 ' + count + ' 篇');
      for (const [name, label] of [['full', year + ' · ' + String(count).padStart(2, '0')], ['short', year.slice(-2)], ['dash', '']]) {
        const span = document.createElement('span');
        span.className = 'archive-spine-' + name;
        span.textContent = label;
        span.setAttribute('aria-hidden', 'true');
        button.append(span);
      }
      button.addEventListener('click', () => jumpToYear(year));
      spineList.append(button);

      const shortcut = document.createElement('button');
      shortcut.type = 'button';
      shortcut.dataset.year = year;
      shortcut.textContent = year;
      shortcut.appendChild(document.createElement('span')).textContent = String(count).padStart(2, '0');
      shortcut.addEventListener('click', () => {
        topYearToggle.focus({ preventScroll: true });
        setTopYearMenu(false);
        jumpToYear(year);
      });
      topYearMenu.append(shortcut);
    }
  }

  function setTopYearMenu(open) {
    if (!open && topYearMenu.contains(document.activeElement)) document.activeElement.blur();
    topYearToggle.setAttribute('aria-expanded', String(open));
    topYearMenu.classList.toggle('is-open', open);
    topYearMenu.inert = !open;
  }

  topYearToggle.addEventListener('click', () => setTopYearMenu(topYearMenu.inert));
  document.addEventListener('pointerdown', event => {
    if (!topYearMenu.inert && !topYears.contains(event.target)) setTopYearMenu(false);
  });
  topYears.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !topYearMenu.inert) {
      topYearToggle.focus({ preventScroll: true });
      setTopYearMenu(false);
    }
    if (event.key === 'ArrowDown' && event.target === topYearToggle) {
      event.preventDefault();
      setTopYearMenu(true);
      topYearMenu.querySelector('button')?.focus({ preventScroll: true });
    }
  });
  window.addEventListener('scroll', () => {
    if (!topYearMenu.inert) setTopYearMenu(false);
  }, { passive: true });
  topYearViewport.addEventListener('change', () => setTopYearMenu(false));

  function jumpToYear(year) {
    const url = new URL(location.href);
    url.hash = 'year-chapter-' + year;
    if (url.href !== location.href) history.pushState(history.state, '', url);
    scrollToYear(year);
  }

  function selectYear(year) {
    if (activeYear === year) return;
    activeYear = year;
    const chapter = visibleChapters.get(year);
    if (chapter && topYears.parentElement !== chapter) {
      setTopYearMenu(false);
      chapter.append(topYears);
    }
    for (const button of [...spineList.children, ...topYearMenu.children]) {
      if (button.dataset.year === year) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }

  function updateScrollYear() {
    if (performance.now() < scrollLockUntil || !visibleChapters.size) return;
    const chapters = Array.from(visibleChapters);
    let year = chapters[0][0];
    if (!topYearViewport.matches && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24) {
      year = chapters.at(-1)[0];
    } else {
      for (const [chapterYear, chapter] of chapters) {
        if (chapter.getBoundingClientRect().top <= (topYearViewport.matches ? 57 : 160)) year = chapterYear;
      }
    }
    selectYear(year);
  }

  function clearGlow() {
    point = null;
    stage.classList.remove('has-glow');
  }

  for (const button of filters) button.addEventListener('click', () => {
    const url = new URL(location.href);
    const category = button.dataset.archiveCategory;
    if (category) url.searchParams.set('category', category);
    else url.searchParams.delete('category');
    url.hash = '';
    history.pushState(history.state, '', url);
    renderFromUrl();
  });

  function setView(view) {
    if (compactView.matches) view = 'stream';
    archive.dataset.view = view;
    for (const control of views) control.setAttribute('aria-pressed', String(control.dataset.archiveView === view));
  }

  for (const button of views) button.addEventListener('click', () => {
    const view = button.dataset.archiveView;
    const url = new URL(location.href);
    if (view === 'grid') url.searchParams.set('view', view);
    else url.searchParams.delete('view');
    history.replaceState(history.state, '', url);
    setView(view);
    clearGlow();
    updateScrollYear();
  });

  if (archive.dataset.glow === 'true') {
    stage.addEventListener('pointermove', event => {
      if (archive.dataset.view !== 'grid' || event.pointerType !== 'mouse') return;
      point = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!point) return;
        for (const { link } of entries) {
          if (link.hidden) continue;
          const rect = link.getBoundingClientRect();
          link.style.setProperty('--mx', point.x - rect.left + 'px');
          link.style.setProperty('--my', point.y - rect.top + 'px');
        }
        stage.classList.add('has-glow');
      });
    });
    stage.addEventListener('pointerleave', clearGlow);
    stage.addEventListener('pointercancel', clearGlow);
    window.addEventListener('scroll', clearGlow, { passive: true });
    window.addEventListener('blur', clearGlow);
  }
  window.addEventListener('scroll', () => {
    if (spyFrame || spine.hidden) return;
    spyFrame = requestAnimationFrame(() => {
      spyFrame = 0;
      updateScrollYear();
    });
  }, { passive: true });
  compactView.addEventListener('change', () => {
    setView(new URLSearchParams(location.search).get('view') === 'grid' ? 'grid' : 'stream');
    clearGlow();
  });
  window.addEventListener('popstate', renderFromUrl);
  renderFromUrl();
  archive.querySelector('.archive-segments').hidden = false;
  archive.querySelector('.archive-toolbar').hidden = false;
})();
