/* 과학 갤러리 · 메인 화면 동작 */
(function () {
  const G = window.GALLERY;
  const $ = (sel, el) => (el || document).querySelector(sel);
  const fieldName = id => (G.fields.find(f => f.id === id) || {}).name || id;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const firstOpen = (G.halls.find(h => h.open) || G.halls[0]).no;
  const state = { hall: firstOpen, field: 'all', math: 'all' };

  function hallFromHash() {
    const m = location.hash.match(/^#hall-(\d+)$/);
    if (!m) return null;
    const h = G.halls.find(x => x.no === Number(m[1]) && x.open);
    return h ? h.no : null;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(c => c && node.appendChild(c));
    return node;
  }

  /* ── 전시관 버튼 ── */
  function renderHalls() {
    const list = $('.hall-list');
    list.innerHTML = '';
    G.halls.forEach(h => {
      const b = el('button', { type: 'button', class: 'hall' }, [
        el('span', { class: 'hall-num', text: h.no + '관' }),
        el('span', { class: 'hall-name', text: h.short }),
        el('span', { class: 'hall-status', text: h.open ? '전시 중' : '준비 중' })
      ]);
      if (!h.open) {
        b.disabled = true;
        b.title = h.no + '관은 준비 중이에요';
      } else {
        b.addEventListener('click', () => selectHall(h.no, true));
      }
      if (h.no === state.hall) {
        b.classList.add('is-active');
        b.setAttribute('aria-current', 'true');
      }
      list.appendChild(b);
    });
  }

  function selectHall(no, fromClick) {
    state.hall = no;
    state.field = 'all';
    state.math = 'all';
    renderHalls();
    renderHallView();
    if (fromClick) {
      history.replaceState(null, '', '#hall-' + no);
      $('.hall-view').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  /* ── 거르기 버튼 ── */
  function hallCards() {
    return G.cards.filter(c => c.hall === state.hall);
  }

  function chip(label, value, group, count, field) {
    const pressed = state[group] === value;
    const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(pressed) });
    if (field) {
      b.setAttribute('data-field', field);
      b.appendChild(el('span', { class: 'dot', 'aria-hidden': 'true' }));
    }
    b.appendChild(el('span', { text: label }));
    if (count != null) b.appendChild(el('span', { class: 'count', text: String(count) }));
    if (count === 0) b.disabled = true;
    b.addEventListener('click', () => {
      state[group] = pressed && value !== 'all' ? 'all' : value;
      renderFilters();
      renderCards();
    });
    return b;
  }

  function renderFilters() {
    const cards = hallCards();
    const fieldBox = $('.chips[data-group="field"]');
    const mathBox = $('.chips[data-group="math"]');
    fieldBox.innerHTML = '';
    mathBox.innerHTML = '';

    fieldBox.appendChild(chip('전체', 'all', 'field', null));
    G.fields.forEach(f => {
      const n = cards.filter(c => c.fields.includes(f.id)).length;
      fieldBox.appendChild(chip(f.name, f.id, 'field', n, f.id));
    });

    mathBox.appendChild(chip('전체', 'all', 'math', null));
    G.mathTags.forEach(tag => {
      const n = cards.filter(c => c.math.includes(tag)).length;
      if (n > 0) mathBox.appendChild(chip(tag, tag, 'math', n));
    });
  }

  /* ── 카드 ── */
  function renderCard(c) {
    const ready = !!c.page;
    const canvas = el('canvas', { role: 'img', 'aria-label': c.title + ' 미리보기 그림' });
    canvas.dataset.thumb = c.thumb;

    const screen = el('div', { class: 'card-screen' }, [canvas]);

    const meta = el('div', { class: 'card-meta' }, [el('span', { class: 'card-no', text: c.id })]);
    c.fields.forEach(f => meta.appendChild(el('span', { class: 'field-tag', 'data-field': f, text: fieldName(f) })));
    meta.appendChild(el('span', { class: 'card-state' + (ready ? ' is-ready' : ''), text: ready ? (c.beta ? '시험판 열어 보기 →' : '열어 보기 →') : '준비 중' }));

    const tags = el('ul', { class: 'math-tags', 'aria-label': '수학 주제' });
    c.math.forEach(t => tags.appendChild(el('li', { text: t })));

    const body = el('div', { class: 'card-body' }, [
      meta,
      el('h3', { text: c.title }),
      el('p', { class: 'card-line', text: c.line }),
      tags
    ]);

    const card = ready
      ? el('a', { class: 'card', href: c.page }, [screen, body])
      : el('article', { class: 'card' }, [screen, body]);
    return card;
  }

  function renderCards() {
    const grid = $('.card-grid');
    const list = hallCards().filter(c =>
      (state.field === 'all' || c.fields.includes(state.field)) &&
      (state.math === 'all' || c.math.includes(state.math))
    );
    grid.innerHTML = '';
    list.forEach(c => grid.appendChild(renderCard(c)));
    $('.empty').hidden = list.length > 0;

    const total = hallCards().length;
    const ready = hallCards().filter(c => c.page && !c.beta).length;
    const beta = hallCards().filter(c => c.page && c.beta).length;
    const filtered = state.field !== 'all' || state.math !== 'all';
    $('.result-count').textContent = filtered
      ? '카드 ' + total + '장 중 ' + list.length + '장'
      : '카드 ' + total + '장 · 완성 ' + ready + '장' + (beta ? ' · 시험판 ' + beta + '장' : '');

    drawThumbs();
  }

  function renderHallView() {
    const h = G.halls.find(x => x.no === state.hall);
    $('.hall-badge').textContent = h.no + '관';
    $('.hall-title').textContent = h.name;
    $('.math-note-text').textContent = h.math;
    renderFilters();
    renderCards();
  }

  /* ── 썸네일 그리기 ── */
  function drawThumbs() {
    document.querySelectorAll('canvas[data-thumb]').forEach(cv => {
      const draw = window.THUMBS[cv.dataset.thumb];
      const w = cv.clientWidth, h = cv.clientHeight;
      if (!draw || !w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = window.SCREEN_BG;
      ctx.fillRect(0, 0, w, h);
      draw(ctx, w, h);
    });
  }

  /* ── 첫 화면 그림: 펜로즈 타일링을 천천히 돌려요 ── */
  function initHero() {
    const canvas = $('#hero-canvas');
    if (!canvas) return;
    let tile = null, tileSize = 0, w = 0, h = 0, dpr = 1;
    let angle = 0, last = 0, visible = true, raf = 0;
    const SPEED = (Math.PI * 2) / 240; // 4분에 한 바퀴

    function build() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      tileSize = Math.ceil(Math.hypot(w, h)) + 8;
      tile = document.createElement('canvas');
      tile.width = Math.round(tileSize * dpr);
      tile.height = Math.round(tileSize * dpr);
      const tctx = tile.getContext('2d');
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      window.drawHeroTiling(tctx, tileSize, Math.max(20, Math.min(30, w / 20)));
    }

    function paint() {
      if (!tile) return;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = window.SCREEN_BG;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(angle);
      ctx.drawImage(tile, -tileSize / 2, -tileSize / 2, tileSize, tileSize);
      ctx.restore();
      window.vignette(ctx, w, h, 0.7);
    }

    function loop(ts) {
      if (last) angle += SPEED * Math.min(0.1, (ts - last) / 1000);
      last = ts;
      paint();
      raf = visible ? requestAnimationFrame(loop) : 0;
    }

    build();
    paint();
    if (reduceMotion) return { rebuild() { build(); paint(); } };

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting;
        if (visible && !raf) { last = 0; raf = requestAnimationFrame(loop); }
      }).observe(canvas);
    }
    raf = requestAnimationFrame(loop);
    return { rebuild() { build(); paint(); } };
  }

  /* ── 시작 ── */
  state.hall = hallFromHash() || state.hall;
  renderHalls();
  renderHallView();
  const hero = initHero();

  $('[data-action="reset"]').addEventListener('click', () => {
    state.field = 'all';
    state.math = 'all';
    renderFilters();
    renderCards();
  });

  window.addEventListener('hashchange', () => {
    const no = hallFromHash();
    if (no && no !== state.hall) selectHall(no, false);
  });

  let resizeTimer = 0, lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      drawThumbs();
      if (hero) hero.rebuild();
    }, 150);
  });

  // 글꼴을 받은 뒤 한 번 더 그려서 그림 속 글자도 같은 글꼴로
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawThumbs);
})();
