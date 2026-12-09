/*
  수학과학관 전시 틀: 위에 고정된 전시 메뉴(탭)와 탭마다 다른 화면 (2026-12-09)
  - .ex-nav 안의 a[href="#아이디"] 하나가 탭 하나예요.
  - id가 그 아이디인 .ex-sec, 그리고 data-tab="그 아이디"인 .ex-sec가 그 탭의 화면이에요.
  - 탭을 바꾸면 window에 'exhibit:show' 사건({ detail: { id } })을 보내요.
    카드 스크립트는 이것을 듣고 그림을 다시 그리거나, 안 보이는 탭의 움직임을 멈춰요.
  - 맨 아래에 이전·다음 단추를 붙여요. 주소 끝(#아이디)으로 탭을 바로 열 수 있고, 뒤로 가기도 돼요.
  - 카드 스크립트에서 다른 탭으로 보낼 때는 Exhibit.go('아이디')를 불러요.
*/
(function () {
  'use strict';

  const nav = document.querySelector('.ex-nav');
  if (!nav) return;
  const links = Array.from(nav.querySelectorAll('a[href^="#"]'));
  const tabs = links.map(a => a.getAttribute('href').slice(1));
  const secs = Array.from(document.querySelectorAll('.ex-sec'));
  const tabOf = sec => sec.dataset.tab || sec.id;
  document.body.classList.add('ex-tabs');

  // 메뉴가 원래 놓인 자리(위에 붙기 전)를 재려고 바로 앞에 빈 표시를 둔다
  const mark = document.createElement('div');
  mark.className = 'ex-nav-mark';
  nav.before(mark);

  // 이전·다음 단추
  const pager = document.createElement('nav');
  pager.className = 'ex-pager';
  pager.setAttribute('aria-label', '이전 칸, 다음 칸');
  secs[secs.length - 1].after(pager);

  function nameOf(i) {
    const a = links[i], b = a.querySelector('b');
    const num = b ? b.textContent.trim() : String(i + 1);
    return { num, name: a.textContent.replace(b ? b.textContent : '', '').trim() };
  }

  function updatePager(i) {
    pager.innerHTML = '';
    [[i - 1, 'prev', '← 앞 칸'], [i + 1, 'next', '다음 칸 →']].forEach(([j, cls, cap]) => {
      if (j < 0 || j >= tabs.length) return;
      const { num, name } = nameOf(j);
      const a = document.createElement('a');
      a.href = '#' + tabs[j];
      a.className = cls;
      a.innerHTML = '<small>' + cap + '</small><span><b>' + num + '</b> ' + name + '</span>';
      pager.appendChild(a);
    });
  }

  function topbarH() {
    const t = document.querySelector('.topbar');
    return t ? t.getBoundingClientRect().height : 0;
  }

  // 메뉴가 화면 위에 막 붙는 스크롤 위치
  function stickY() {
    return mark.getBoundingClientRect().top + window.scrollY - topbarH();
  }

  function tabFor(id) {
    if (!id) return null;
    if (tabs.indexOf(id) >= 0) return id;
    const el = document.getElementById(id);
    const sec = el && el.closest('.ex-sec');
    return sec ? tabOf(sec) : null;
  }

  let current = null;

  function show(id, opts) {
    opts = opts || {};
    const tab = tabFor(id) || tabs[0];
    const changed = tab !== current;
    current = tab;
    secs.forEach(s => { s.hidden = tabOf(s) !== tab; });
    const i = tabs.indexOf(tab);
    links.forEach((a, k) => {
      a.classList.toggle('is-on', k === i);
      if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    updatePager(i);
    if (opts.push) {
      const h = '#' + (id && tabFor(id) ? id : tab);
      if (location.hash !== h) history.pushState(null, '', h);
    }

    // 메뉴 안에서 지금 탭이 보이게(좁은 화면에서 메뉴가 옆으로 넘칠 때)
    const act = links[i];
    if (act && nav.scrollWidth > nav.clientWidth + 2) {
      nav.scrollLeft = act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2;
    }

    // 화면 위치: 탭 안의 특정 자리로 가는 링크면 그 자리로, 아니면 새 탭의 맨 위로
    if (opts.scroll) {
      const target = id && id !== tab ? document.getElementById(id) : null;
      if (target) target.scrollIntoView({ block: 'start' });
      else {
        const y = stickY();
        if (window.scrollY > y) window.scrollTo(0, y);
      }
    }

    if (changed || opts.fire) {
      setTimeout(() => window.dispatchEvent(new CustomEvent('exhibit:show', { detail: { id: tab } })), 0);
    }
  }

  // 페이지 안 링크(#…)는 탭을 바꾸는 링크로
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    if (!tabFor(id)) return;
    e.preventDefault();
    show(id, { push: true, scroll: true });
  });

  window.addEventListener('popstate', () => show(decodeURIComponent(location.hash.slice(1)), { scroll: true }));

  window.Exhibit = {
    go: id => show(id, { push: true, scroll: true }),
    current: () => current
  };

  const first = decodeURIComponent(location.hash.slice(1));
  show(first, { fire: true });
  if (first && first !== tabFor(first)) {
    const el = document.getElementById(first);
    if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 0);
  }
})();
