(() => {
  const get = id => document.getElementById(id);
  const dialog = get('spotlight');
  const input = get('spotlight-input');
  const results = get('spotlight-results');
  const status = get('spotlight-status');
  const scopeBar = get('spotlight-scope');
  const article = document.querySelector('article .article-content');
  const root = new URL(dialog.dataset.index, location.href);
  const nav = get('spotlight-nav');
  const entry = get('spotlight-entry');
  const locator = get('spotlight-location');
  const empty = get('spotlight-empty');
  const suggestions = get('spotlight-suggestions');
  const storageKey = 'node-search-recent-v2';
  let cachedIndex, opener, scope, revision = 0, selected = -1, marks = [], focused = 0;

  function readRecent() {
    try { return JSON.parse(localStorage.getItem(storageKey)) || []; } catch { return []; }
  }

  function samePage(url) {
    return url.origin === location.origin &&
      url.pathname.replace(/(?:index\.html)?\/$|index\.html$/i, '') === location.pathname.replace(/(?:index\.html)?\/$|index\.html$/i, '');
  }

  if (article) {
    try {
      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      localStorage.setItem(storageKey, JSON.stringify([
        { url: url.href, title: document.querySelector('article h1')?.textContent.trim() || document.title },
        ...readRecent().filter(item => item.url !== url.href)
      ].slice(0, 5)));
    } catch {}
  }

  function loadIndex() {
    if (!cachedIndex) cachedIndex = fetch(root).then(response => {
      if (!response.ok) throw new Error('Search index unavailable');
      return response.json();
    }).catch(error => { cachedIndex = undefined; throw error; });
    return cachedIndex;
  }

  function pattern(query) {
    return new RegExp(Array.from(query, char => '\\^$.*+?()[]{}|'.includes(char) ? '\\' + char : char).join(''), 'giu');
  }

  function textMatches(query) {
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    const matches = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest('script,style,noscript,mark:not(.search-highlight)')) continue;
      for (const match of node.data.matchAll(pattern(query))) matches.push({ node, offset: match.index, length: match[0].length });
    }
    return matches;
  }

  function clearMarks() {
    const parents = new Set(marks.map(mark => mark.parentNode));
    marks.forEach(mark => mark.replaceWith(document.createTextNode(mark.textContent)));
    parents.forEach(parent => parent?.normalize());
    marks = [];
    locator.hidden = true;
  }

  function focusMatch(index) {
    if (!marks.length) return;
    marks[focused]?.classList.remove('is-current');
    focused = (index + marks.length) % marks.length;
    const mark = marks[focused];
    mark.classList.add('is-current');
    mark.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
    get('spotlight-position').textContent = '定位 ' + (focused + 1) + ' / ' + marks.length;
  }

  function locate(query, index) {
    clearMarks();
    const matches = textMatches(query);
    for (const { node, offset, length } of matches.reverse()) {
      const range = document.createRange();
      range.setStart(node, offset);
      range.setEnd(node, offset + length);
      const mark = document.createElement('mark');
      mark.className = 'search-highlight';
      range.surroundContents(mark);
      marks.unshift(mark);
    }
    if (!marks.length) {
      document.querySelector('article h1')?.scrollIntoView({ block: 'center' });
      return;
    }
    locator.hidden = false;
    focusMatch(index);
  }

  function fragment(text, query) {
    const out = document.createDocumentFragment();
    let end = 0;
    for (const match of text.matchAll(pattern(query))) {
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      out.append(text.slice(end, match.index), mark);
      end = match.index + match[0].length;
    }
    out.append(text.slice(end));
    return out;
  }

  function snippet(text, offset, length) {
    const start = Math.max(0, offset - 40);
    const end = Math.min(text.length, offset + length + 40);
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function addResult({ title, excerpt, url, index = 0, current = false, note = '', source = '' }, query) {
    const li = results.appendChild(document.createElement('li'));
    const item = document.createElement(url ? 'a' : 'button');
    li.append(item);
    if (url) item.href = url;
    else item.type = 'button';
    const heading = item.appendChild(document.createElement('span'));
    heading.className = 'spotlight-row';
    const icon = heading.appendChild(document.createElement('i'));
    icon.className = 'spotlight-doc';
    icon.setAttribute('aria-hidden', 'true');
    const label = heading.appendChild(document.createElement('strong'));
    label.append(fragment(title, query));
    const badges = heading.appendChild(document.createElement('span'));
    badges.className = 'spotlight-badges';
    for (const value of [current ? '当前页' : '', source].filter(Boolean)) {
      const badge = badges.appendChild(document.createElement('small'));
      badge.textContent = value;
    }
    if (note || excerpt) {
      const details = item.appendChild(document.createElement('span'));
      details.className = 'spotlight-detail';
      if (note) details.append(note);
      if (excerpt) details.append(note ? ' · ' : '', fragment(excerpt, query));
    }
    if (!url) item.addEventListener('click', () => {
      dialog.close();
      requestAnimationFrame(() => locate(query, index));
    });
  }

  async function search() {
    const version = ++revision;
    const query = input.value.trim();
    const needle = query.toLocaleLowerCase();
    selected = -1;
    empty.hidden = true;
    results.replaceChildren();
    get('spotlight-home').hidden = Boolean(query);
    status.textContent = '';
    if (!query) return;
    if (scope === 'article') {
      const matches = textMatches(query);
      matches.forEach(({ node, offset, length }, index) => addResult({
        title: '匹配位置 #' + (index + 1), excerpt: snippet(node.data, offset, length), index, note: '点击直达'
      }, query));
      if (!matches.length) {
        const title = document.querySelector('article h1')?.textContent.trim() || '';
        const tags = Array.from(document.querySelectorAll('article a[rel="tag"], article a[href*="/tags/"]'), link => link.textContent.trim());
        if ([title, ...tags].some(value => value.toLocaleLowerCase().includes(needle))) {
          addResult({ title, excerpt: tags.join(' · '), note: '标题／标签命中' }, query);
        }
      }
    } else {
      status.textContent = '正在加载搜索索引…';
      try {
        const index = await loadIndex();
        if (version !== revision) return;
        const ranked = index.flatMap(post => {
          const metadata = [...post.tags, ...post.categories].join(' · ');
          const offset = post.content.toLocaleLowerCase().indexOf(needle);
          const categoryHit = post.categories.some(category => category.toLocaleLowerCase().includes(needle));
          const weight = post.title.toLocaleLowerCase().includes(needle) ? 3 :
            metadata.toLocaleLowerCase().includes(needle) ? 2 :
            post.subtitle.toLocaleLowerCase().includes(needle) || offset >= 0 ? 1 : 0;
          return weight ? [{ post, metadata, offset, weight, categoryHit }] : [];
        }).sort((a, b) => b.weight - a.weight);
        for (const { post, metadata, offset, weight, categoryHit } of ranked) {
          const url = new URL(post.path, root);
          const current = Boolean(article && samePage(url));
          url.searchParams.set('highlight', query);
          addResult({ title: post.title, url: current ? null : url.href, current,
            excerpt: offset < 0 ? post.subtitle || metadata : snippet(post.content, offset, query.length),
            note: post.date, source: weight === 3 ? '标题命中' : weight === 2 ? (categoryHit ? '分类命中' : '标签命中') : offset >= 0 ? '正文命中' : '副标题命中' }, query);
        }
      } catch {
        if (version === revision) status.textContent = '搜索索引加载失败，可重新输入后重试。';
        return;
      }
    }
    status.textContent = results.children.length ? '找到 ' + results.children.length + (scope === 'article' ? ' 条结果' : ' 篇文章') : '';
    empty.hidden = Boolean(results.children.length);
  }

  function setScope(next) {
    scope = next;
    scopeBar.querySelectorAll('[data-scope]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scope === scope)));
    input.placeholder = scope === 'article' ? '在当前文章内搜索并定位…' : '搜索全站文章、标签或正文…';
    search();
    input.focus();
  }

  function open(trigger) {
    if (dialog.open) return;
    opener = trigger;
    const recent = get('spotlight-recent');
    recent.replaceChildren();
    for (const item of readRecent()) {
      let url;
      try { url = new URL(item.url); } catch { continue; }
      if (url.origin !== location.origin) continue;
      const link = recent.appendChild(document.createElement('li')).appendChild(document.createElement('a'));
      link.href = url.href;
      link.className = 'spotlight-row';
      const icon = link.appendChild(document.createElement('i'));
      icon.className = 'spotlight-doc';
      icon.setAttribute('aria-hidden', 'true');
      const title = link.appendChild(document.createElement('span'));
      title.className = 'spotlight-recent-title';
      title.textContent = item.title;
    }
    if (!recent.children.length) recent.textContent = '暂无最近阅读';
    scopeBar.hidden = !article;
    input.value = '';
    dialog.showModal();
    setScope(article ? 'article' : 'global');
    suggestions.replaceChildren();
    loadIndex().then(posts => {
      if (!dialog.open) return;
      for (const link of recent.querySelectorAll('a')) {
        const post = posts.find(post => new URL(post.path, root).pathname === new URL(link.href).pathname);
        if (!post?.categories.length) continue;
        const category = link.appendChild(document.createElement('small'));
        category.className = 'spotlight-recent-category';
        category.textContent = post.categories[0];
      }
      suggestions.replaceChildren();
      const words = [...new Set(posts.flatMap(post => [...post.tags, ...post.categories]))].filter(word => word !== '其他').slice(0, 5);
      for (const word of words) {
        const button = suggestions.appendChild(document.createElement('button'));
        button.type = 'button';
        button.textContent = word;
        button.addEventListener('click', () => {
          input.value = word;
          setScope('global');
        });
      }
    }).catch(() => {});
  }

  nav.hidden = false;
  if (entry && 'IntersectionObserver' in window) {
    const showNav = show => {
      nav.classList.toggle('is-hidden', !show);
      nav.disabled = !show;
    };
    showNav(false);
    new IntersectionObserver(([item]) => showNav(!item.isIntersecting && item.boundingClientRect.bottom <= 56),
      { rootMargin: '-56px 0px 0px 0px' }).observe(entry);
  }
  entry?.addEventListener('click', () => open(entry));
  nav.addEventListener('click', () => open(nav));
  get('spotlight-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { revision++; opener?.focus(); });
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open(document.activeElement);
    }
  });
  scopeBar.querySelectorAll('[data-scope]').forEach(button => button.addEventListener('click', () => setScope(button.dataset.scope)));
  input.addEventListener('input', search);
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (article && event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      setScope(scope === 'article' ? 'global' : 'article');
      return;
    }
    const items = Array.from(results.querySelectorAll('li > a, li > button'));
    if (!items.length) return;
    if (event.key === 'Enter') { event.preventDefault(); items[Math.max(0, selected)].click(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[selected]?.removeAttribute('data-selected');
      selected = selected < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1) :
        (selected + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[selected].setAttribute('data-selected', '');
      items[selected].scrollIntoView({ block: 'nearest' });
    }
  });
  locator.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => focusMatch(focused + Number(button.dataset.step))));
  get('spotlight-clear').addEventListener('click', () => {
    clearMarks();
    const url = new URL(location.href);
    url.searchParams.delete('highlight');
    history.replaceState(history.state, '', url);
  });
  const incoming = new URLSearchParams(location.search).get('highlight')?.trim();
  if (article && incoming) requestAnimationFrame(() => locate(incoming, 0));
})();
