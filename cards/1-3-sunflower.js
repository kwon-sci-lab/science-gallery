/*
  1-3 해바라기 황금각 — 수학과학관 전시 틀의 첫 견본(2026-12-09)
  들어가며: 황금각 해바라기에서 두 방향 나선을 켜고 번호를 붙여 센다.
  해 보기 ①: n번째 씨앗을 각도 n×α, 반지름 √n에 놓는다(보겔 모형, 1979). α를 바꿔 본다.
             놓는 차례: 가운데부터(번호 차례) 또는 가장자리부터(실제 해바라기에서 꽃이 생기는 차례, 2026-12-11).
  수학 이야기: 분수 사다리 그림, 나선 수 띠 그림(나선 수로 각도 읽기), 반지름 n과 √n 비교 그림.
  해 보기 ②: 새 싹은 반지름 1인 원(생장점 가장자리)에서 앞선 싹들이 미는 힘 Σ1/d³가 가장 작은 곳에 생긴다.
             싹 하나가 생길 때마다 모든 싹의 반지름이 e^G 배가 된다(두아디·쿠데르 1992의 생각을 따른 모형).
  설계 문서: 설계/1-3 해바라기.md (공개 안 됨)
*/
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const PHI = (1 + Math.sqrt(5)) / 2;
  const GOLD = 360 * (1 - 1 / PHI);          // 137.5077…°
  const SCREEN = '#0b1020';
  const FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const COL_A = '#74c0fc';                    // 파란 나선
  const COL_B = '#f783ac';                    // 분홍 나선
  const FIBS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987];
  const SKIP = 10;                            // 씨앗 크기를 잴 때 가운데 씨앗 몇 개는 뺀다(가운데는 원래 성글다)
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isFib = k => FIBS.indexOf(k) >= 0;
  const LUCAS = [1, 3, 4, 7, 11, 18, 29, 47, 76, 123, 199, 322, 521, 843, 1364];
  const isLucas = k => LUCAS.indexOf(k) >= 0;
  const isGold = d => Math.abs(d - GOLD) < 1e-6;

  function fitCanvas(cv) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function label(ctx, str, x, y, o) {
    o = o || {};
    ctx.font = (o.weight || 600) + ' ' + (o.size || 12) + 'px ' + FONT;
    ctx.fillStyle = o.color || 'rgba(233,236,245,.8)';
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.baseline || 'alphabetic';
    ctx.fillText(str, x, y);
  }

  // 씨앗 색: 가운데 노랑 → 바깥 주황(32단계)
  const SEED_COLORS = [];
  for (let i = 0; i < 32; i++) {
    const t = i / 31, a = [255, 224, 102], b = [255, 140, 40];
    SEED_COLORS.push('rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(',') + ')');
  }

  /* ═════════════════ 씨앗 자리와 재기 ═════════════════ */

  // n번째 씨앗(1부터): 반지름 √n, 각도 n×deg. 화면 위쪽에서 시작해 시계 방향으로 돈다. 단위는 c = 1.
  function place(N, deg, radial) {
    const a = deg * Math.PI / 180, x = new Float64Array(N + 1), y = new Float64Array(N + 1);
    for (let n = 1; n <= N; n++) {
      const r = radial === 'lin' ? n * Math.sqrt(N) / N : Math.sqrt(n), t = n * a - Math.PI / 2;
      x[n] = r * Math.cos(t); y[n] = r * Math.sin(t);
    }
    return { N, deg, x, y };
  }

  // 가장 가까운 두 씨앗 사이 거리(가운데 skip개 제외). 칸으로 나눠 가까운 쌍만 본다.
  function minGap(P, skip) {
    const cell = 2.4, R = Math.sqrt(P.N) + 2, M = Math.ceil(2 * R / cell) + 1;
    const head = new Int32Array(M * M).fill(-1), next = new Int32Array(P.N + 1).fill(-1);
    for (let n = skip + 1; n <= P.N; n++) {
      const k = Math.floor((P.x[n] + R) / cell) * M + Math.floor((P.y[n] + R) / cell);
      next[n] = head[k]; head[k] = n;
    }
    let m = cell;
    for (let i = skip + 1; i <= P.N; i++) {
      const gx = Math.floor((P.x[i] + R) / cell), gy = Math.floor((P.y[i] + R) / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const X = gx + dx, Y = gy + dy;
        if (X < 0 || Y < 0 || X >= M || Y >= M) continue;
        for (let j = head[X * M + Y]; j !== -1; j = next[j]) {
          if (j <= i) continue;
          const d = Math.hypot(P.x[i] - P.x[j], P.y[i] - P.y[j]);
          if (d < m) m = d;
        }
      }
    }
    return m;
  }

  // i번 씨앗의 가장 가까운 씨앗 k개: [거리, 번호]
  function nearest(P, i, k) {
    const arr = [];
    for (let j = 1; j <= P.N; j++) if (j !== i) arr.push([Math.hypot(P.x[i] - P.x[j], P.y[i] - P.y[j]), j]);
    arr.sort((a, b) => a[0] - b[0]);
    return arr.slice(0, k);
  }

  // 바깥쪽 씨앗의 가까운 이웃 번호 차 두 가지(= 바깥에 보이는 두 나선의 수).
  // 둘째는 첫째와 방향이 엇갈리는 것만 고른다(같은 나선 위의 더 먼 씨앗, 예: 131과 262는 한 무리)
  function rimFamilies(P) {
    const i = Math.max(2, Math.round(P.N * 0.93));
    let k1 = 0, ux = 0, uy = 0;
    for (const [, j] of nearest(P, i, 12)) {
      const k = Math.abs(j - i), vx = P.x[j] - P.x[i], vy = P.y[j] - P.y[i], L = Math.hypot(vx, vy) || 1;
      if (!k1) { k1 = k; ux = vx / L; uy = vy / L; continue; }
      if (k % k1 === 0 || Math.abs(ux * vy - uy * vx) / L < 0.35) continue;
      return [k1, k].sort((a, b) => a - b);
    }
    return [k1];
  }

  // 나선 보이기: 씨앗마다 번호가 더 큰(바깥쪽) 가장 가까운 이웃을 시계 방향 쪽에서 하나, 반대쪽에서 하나 잇는다.
  // 이어진 선이 그대로 두 방향의 나선이 된다. 가운데에서 바깥으로 가며 나선 수가 바뀌는 모습도 보인다.
  // 바깥으로 가는 몫(반지름 차 ÷ 거리)이 0.34보다 작은 이웃은 잇지 않는다(2026-12-11).
  // 가장자리 씨앗은 더 바깥 이웃이 없어서 테두리를 따라 옆 씨앗과 이어지며 톱니 모양이 생겼다.
  // 계산 확인: 제대로 된 나선 이웃은 띠가 바뀌기 직전(번호 67, 187, 508, 1360, 3610)에도 이 몫이 0.380, 0.370, 0.365, 0.362, 0.360.
  // 씨앗 500·1720·5000개에서 안쪽 이음은 하나도 바뀌지 않고 가장자리 이음만(34, 89, 144개) 빠진다
  const OUT_MIN = 0.34;
  function spiralLinks(P, maxD) {
    const cell = maxD, R = Math.sqrt(P.N) + 2, M = Math.ceil(2 * R / cell) + 1;
    const head = new Int32Array(M * M).fill(-1), next = new Int32Array(P.N + 1).fill(-1);
    for (let n = 1; n <= P.N; n++) {
      const k = Math.floor((P.x[n] + R) / cell) * M + Math.floor((P.y[n] + R) / cell);
      next[n] = head[k]; head[k] = n;
    }
    const cw = new Int32Array(P.N + 1), ccw = new Int32Array(P.N + 1), m2 = maxD * maxD;
    for (let i = 2; i <= P.N; i++) {
      const gx = Math.floor((P.x[i] + R) / cell), gy = Math.floor((P.y[i] + R) / cell);
      let b1 = m2, b2 = m2;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const X = gx + dx, Y = gy + dy;
        if (X < 0 || Y < 0 || X >= M || Y >= M) continue;
        for (let j = head[X * M + Y]; j !== -1; j = next[j]) {
          if (j <= i) continue;
          const ddx = P.x[j] - P.x[i], ddy = P.y[j] - P.y[i], d2 = ddx * ddx + ddy * ddy;
          if (d2 >= m2) continue;
          const ri = Math.hypot(P.x[i], P.y[i]), rj = Math.hypot(P.x[j], P.y[j]);
          if (rj - ri < OUT_MIN * Math.sqrt(d2)) continue;
          const c = P.x[i] * P.y[j] - P.y[i] * P.x[j];
          if (c > 0) { if (d2 < b1) { b1 = d2; cw[i] = j; } }
          else if (c < 0) { if (d2 < b2) { b2 = d2; ccw[i] = j; } }
        }
      }
    }
    return { cw, ccw };
  }

  // 굵은 선이 출발할 씨앗: 가운데 바로 옆(30번째쯤)에서 양쪽 모두 이웃이 이어진 씨앗.
  // 맨 가운데(2~20번째)는 이웃 사이 각도가 커서(32°~52°) 선이 가운데를 한 바퀴 감아 돌므로 피한다
  function chainStart(L) {
    for (let i = Math.min(30, L.cw.length - 1); i < L.cw.length; i++) if (L.cw[i] && L.ccw[i]) return i;
    return 0;
  }

  // 굵은 선이 지나는 씨앗들: 옅은 선(to)을 그대로 따라 바깥으로 간다.
  // 건너뛰는 번호가 작아지면 멈춘다. 맨 가장자리에서는 더 큰 번호의 이웃이 아직 없어서(씨앗 수 끝) 작은 번호로 돌아가기 때문
  function chainPath(to, i, upto) {
    const path = [i];
    let k = 0;
    while (to[i] && to[i] <= upto && to[i] - i >= k) { k = to[i] - i; i = to[i]; path.push(i); }
    return path;
  }

  // 굵은 선이 몇 번째 뒤 씨앗으로 이어졌는지(바뀐 차례대로)
  function chainSteps(path) {
    const ks = [];
    for (let t = 1; t < path.length; t++) { const k = path[t] - path[t - 1]; if (ks[ks.length - 1] !== k) ks.push(k); }
    return ks;
  }

  // 바깥 나선 k개짜리가 감기는 쪽: 시계 방향 쪽이면 분홍(1), 반대쪽이면 파랑(0),
  // 거의 같은 방향(0.1° 안, 예: 137.6°에서 225번째 뒤는 딱 86바퀴)이면 감기지 않고 곧게 뻗는 줄(2)
  function sideOf(P, k) {
    const j = Math.max(2, Math.round(P.N * 0.93)), i = Math.max(1, j - k);   // 안쪽 씨앗 i에서 바깥 이웃 j로
    const c = P.x[i] * P.y[j] - P.y[i] * P.x[j], sinA = c / (Math.hypot(P.x[i], P.y[i]) * Math.hypot(P.x[j], P.y[j]));
    return Math.abs(sinA) < Math.sin(0.1 * Math.PI / 180) ? 2 : c > 0 ? 1 : 0;
  }

  // 나선 수로 각도 읽기. list: [[나선 수 k, 쪽]]
  // 분홍(시계 방향 쪽) 나선 k개 = k번째 뒤 씨앗이 p바퀴를 조금 넘게 돌았다 → 각도 > p/k바퀴
  // 파랑(반대쪽) 나선 k개 = k번째 뒤 씨앗이 p바퀴에 조금 못 미쳤다 → 각도 < p/k바퀴
  // 두 쪽이 다 있으면 각도가 그 사이에 갇힌다(2026-12-10 계산 확인: 1°~180°를 0.37° 간격으로, 씨앗 500·5000개에서 어긋난 곳 없음)
  function readAngle(deg, list) {
    const x = deg / 360;
    let lo = null, hi = null;
    for (const [k, side] of list) {
      if (side !== 0 && side !== 1) return null;
      const p = Math.round(k * x), off = k * x - p;
      if ((off > 0) !== (side === 1)) return null;
      if (side === 1) lo = { k, p, v: p / k * 360 }; else hi = { k, p, v: p / k * 360 };
    }
    return lo && hi && lo.v < hi.v ? { lo, hi } : null;
  }
  function fmtRange(r) {
    const d = r.hi.v - r.lo.v < 0.1 ? 3 : 2;
    return { lo: r.lo.v.toFixed(d) + '°', hi: r.hi.v.toFixed(d) + '°', w: (r.hi.v - r.lo.v).toFixed(d) + '°' };
  }

  // 각도가 분수 p/q바퀴에 아주 가까워서 씨앗 N개 안에서 곧은 바큇살 q줄로 보이는지
  function spokes(deg, N) {
    const x = deg / 360;
    for (let q = 1; q <= 89; q++) {
      const p = Math.round(x * q);
      if (Math.abs(x - p / q) * q * N < 0.5) return { p, q };
    }
    return null;
  }

  // 해바라기 그리기. o: { from, upto, seedR(c 단위), families: [{k, color, maxD}], dim, grow }
  // from~upto번 씨앗만 그린다. grow(n): 0~1, 1보다 작으면 막 생긴 싹(작게, 연두색) — 실제 순서 보기에서 쓴다
  const YOUNG = '#c0eb75';
  function drawSun(ctx, cx, cy, R, P, o) {
    o = o || {};
    const n0 = o.from || 1, n1 = o.upto == null ? P.N : o.upto;
    const s = R / (Math.sqrt(o.fitN || P.N) + 0.9);   // fitN: 이만큼의 씨앗이 화면에 꽉 차게(하나씩 놓을 때 크게 보이려고)
    const rad = Math.max(0.6, (o.seedR || 0.55) * s);
    ctx.globalAlpha = o.dim ? 0.45 : 1;
    for (let b = o.grow ? -1 : 0; b < 32; b++) {
      ctx.fillStyle = b < 0 ? YOUNG : SEED_COLORS[b];
      ctx.beginPath();
      for (let n = n0; n <= n1; n++) {
        const g = o.grow ? o.grow(n) : 1;
        if ((g < 1 ? -1 : Math.min(31, Math.floor(Math.sqrt(n / P.N) * 32))) !== b) continue;
        const X = cx + P.x[n] * s, Y = cy + P.y[n] * s, r = Math.max(g < 1 ? 1 : 0.6, rad * g);
        ctx.moveTo(X + r, Y);
        ctx.arc(X, Y, r, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (o.families) for (const f of o.families) {
      ctx.strokeStyle = f.color;
      ctx.lineWidth = f.width || clamp(s * 0.18, 1, 2.4);
      ctx.globalAlpha = f.alpha || 0.9;
      ctx.beginPath();
      const md2 = f.maxD ? f.maxD * f.maxD : Infinity;
      for (let n = n0; n + f.k <= n1; n++) {
        const j = n + f.k, dx = P.x[j] - P.x[n], dy = P.y[j] - P.y[n];
        if (dx * dx + dy * dy > md2) continue;
        ctx.moveTo(cx + P.x[n] * s, cy + P.y[n] * s);
        ctx.lineTo(cx + P.x[j] * s, cy + P.y[j] * s);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    return s;
  }

  // 나선 k개에 번호 붙이기: 맨 바깥 씨앗 k개가 나선마다 하나씩이다
  function numberFamily(ctx, cx, cy, s, P, k, color, off) {
    const items = [];
    for (let n = P.N - k + 1; n <= P.N; n++) {
      let a = Math.atan2(P.y[n], P.x[n]) + Math.PI / 2;
      a = ((a % TAU) + TAU) % TAU;
      items.push([a, n]);
    }
    items.sort((p, q) => p[0] - q[0]);
    const size = k > 40 ? 9.5 : 11;
    items.forEach(([, n], i) => {
      const r = Math.hypot(P.x[n], P.y[n]), f = (r + (off || 1.35)) / r;
      label(ctx, String(i + 1), cx + P.x[n] * s * f, cy + P.y[n] * s * f,
        { size, weight: 800, color, align: 'center', baseline: 'middle' });
    });
  }

  function fmtDeg(d) { return isGold(d) ? '137.51°' : d.toFixed(2) + '°'; }

  /* ═════════════════ 1 들어가며 ═════════════════ */
  const Intro = (function () {
    const cv = $('#intro-canvas'), btnA = $('#intro-a'), btnB = $('#intro-b'), cap = $('#intro-cap');
    const P = place(500, GOLD);
    const fam = rimFamilies(P);           // 예: [34, 55]
    const st = { a: false, b: false };

    function draw() {
      const { ctx, w, h } = fitCanvas(cv);
      if (w < 20 || h < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const R = Math.min(w, h) / 2 - 44;
      const families = [];
      if (st.a) families.push({ k: fam[0], color: COL_A, maxD: 3.2 });
      if (st.b) families.push({ k: fam[1], color: COL_B, maxD: 3.2 });
      const s = drawSun(ctx, w / 2, h / 2, R, P, { seedR: 0.6, families, dim: families.length > 0 });
      if (st.a) numberFamily(ctx, w / 2, h / 2, s, P, fam[0], COL_A, 1.4);
      if (st.b) numberFamily(ctx, w / 2, h / 2, s, P, fam[1], COL_B, st.a ? 2.9 : 1.4);
    }

    function update() {
      btnA.setAttribute('aria-pressed', String(st.a));
      btnB.setAttribute('aria-pressed', String(st.b));
      if (st.a && st.b) {
        const r = readAngle(GOLD, fam.map(k => [k, sideOf(P, k)])), f = r && fmtRange(r);
        cap.innerHTML = '씨앗 ' + P.N + '개에서 파란 나선 <strong>' + fam[0] + '개</strong>, 분홍 나선 <strong>' + fam[1] + '개</strong>. 서로 반대로 감기고, 둘 다 피보나치 수예요. 그것도 이웃한 두 피보나치 수예요.' +
          (f ? ' 이 두 수만 알면 씨앗 사이 각도가 <strong>' + f.lo + '와 ' + f.hi + ' 사이</strong>라는 것을 알 수 있어요(<a href="#m-read">수학 이야기 4</a>).' : '');
      }
      else if (st.a) cap.innerHTML = '씨앗 ' + P.N + '개에서 파란 나선은 <strong>' + fam[0] + '개</strong>예요. 테두리의 번호를 따라 세어 보세요.';
      else if (st.b) cap.innerHTML = '씨앗 ' + P.N + '개에서 분홍 나선은 <strong>' + fam[1] + '개</strong>예요. 파란 나선과 반대 방향으로 감겨요.';
      else cap.textContent = '씨앗 ' + P.N + '개예요. 단추를 눌러 나선을 켜 보세요. 바깥 테두리에 나선마다 번호가 붙어요.';
      draw();
    }

    btnA.addEventListener('click', () => { st.a = !st.a; update(); });
    btnB.addEventListener('click', () => { st.b = !st.b; update(); });
    return { draw };
  })();

  /* ═════════════════ 2 해 보기: 각도 바꾸기 ═════════════════ */
  const Sun = (function () {
    const cv = $('#sun-canvas'), status = $('#sun-status'), readout = $('#sun-readout');
    const slider = $('#sun-angle'), out = $('#sun-angle-out'), turnOut = $('#sun-turn-out');
    const nSlider = $('#sun-n'), nOut = $('#sun-n-out'), nNum = $('#sun-n-num'), nPresets = $$('#sun-n-presets [data-n]');
    const playBtn = $('#sun-play'), bigBtn = $('#sun-big'), pickBtn = $('#sun-pick');
    const player = $('#sun-player'), backBtn = $('#sun-back'), fwdBtn = $('#sun-fwd'), numIn = $('#sun-angle-num');
    const speedBtns = $$('[data-speed]', player), endBtn = $('#sun-end'), orderBtns = $$('#try-angle [data-order]'), legend = $('#sun-legend');
    const presetBox = $('#sun-presets'), spABtn = $('#sun-sp-a'), spBBtn = $('#sun-sp-b');

    const PRESETS = [
      { label: '90°', v: 90 }, { label: '99.50°', v: 360 / (3 + 1 / PHI) }, { label: '120°', v: 120 }, { label: '135°', v: 135 },
      { label: '137.4°', v: 137.4 }, { label: '황금각 137.51°', v: GOLD }, { label: '137.6°', v: 137.6 }, { label: '144°', v: 144 }
    ];
    // spA·spB: 파란·분홍 나선 보기(가장 가까운 이웃끼리 잇기, 들어가며처럼 한 색씩 켠다)
    // spiral: 0 끄기, k > 0 n번과 n+k번 잇기(수학 이야기 3에서 보냄)
    // order: 'num' 가운데부터(번호 차례), 'real' 가장자리부터(실제 해바라기에서 꽃이 생기는 차례)
    const st = { deg: GOLD, N: 5000, big: false, pick: false, picked: 0, spA: false, spB: false, spiral: 0, anim: null, speed: 1, order: 'num' };
    let P = null, gap = 0, goldGap = 0, goldN = 0, fams = [], sp = null, links = null, ring = null, ringMax = 0;

    function getLinks() { if (!links) links = spiralLinks(P, 3.2); return links; }
    function famSide(k) { return sideOf(P, k); }

    PRESETS.forEach(p => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = p.label;
      b.addEventListener('click', () => setDeg(p.v));
      p.btn = b; presetBox.appendChild(b);
    });

    function recompute() {
      P = place(st.N, st.deg);
      gap = minGap(P, SKIP);
      if (goldN !== st.N) { goldGap = minGap(place(st.N, GOLD), SKIP); goldN = st.N; }
      fams = rimFamilies(P);
      sp = spokes(st.deg, st.N);
      links = null;   // 나선 보이기를 켤 때 계산한다
      if (st.picked > st.N) st.picked = 0;
      // 실제 순서 보기: 씨앗마다 가장자리에서 몇 걸음째 고리인지(0 = 맨 바깥)
      ring = new Int16Array(st.N + 1);
      const Rm = Math.sqrt(st.N);
      for (let n = 1; n <= st.N; n++) ring[n] = Math.floor((Rm - Math.sqrt(n)) / BAND);
      ringMax = ring[1];
    }

    function setDeg(d) {
      st.deg = clamp(d, 0, 180);
      stopAnim();
      recompute(); update();
    }
    // 씨앗 수: 조절바, 직접 넣기(20~10000 아무 정수), 대표 씨앗 수 단추(2026-12-11 선생님: "입력해서 갯수 정할 수도 있게")
    function setN(v) {
      st.N = clamp(Math.round(v), 20, 10000);
      stopAnim(); recompute(); update();
    }
    function setSpiral(k) { st.spiral = k; if (k) st.spA = st.spB = false; update(); }
    function toggleSide(side) {
      st[side] = !st[side];
      if (st[side]) st.spiral = 0;
      update();
    }
    function setBig(on) { st.big = on; update(); }
    function setPick(on) { st.pick = on; if (!on) st.picked = 0; update(); }

    function score() { return goldGap > 0 ? Math.round(100 * gap / goldGap) : 0; }

    /* 하나씩 놓기(2026-12-09 선생님: 너무 빠르고, 멈춰서 볼 시간이 필요하다)
       지금 각도 그대로 놓는다. '보통'은 처음 10개를 1초에 1.5개쯤(약 7초), 그다음은 점점 빠르게(500개에 약 18초, 5000개에 약 19초).
       (같은 날 선생님: 1분은 너무 느리다 → 1.5배 빠르게 시작하고 더 빨리 가속)
       ⏸로 멈추고, ◀ 하나 / 하나 ▶로 한 개씩 넘겨 볼 수 있다 */
    const RAMP_C = 10;
    function rate(n) { return 1.5 * st.speed * Math.max(1, Math.pow(n / RAMP_C, 1.5)); }

    /* 실제 순서 보기(2026-12-11 선생님: "실제 순서 보기도 만들어 줘")
       실제 해바라기는 꽃을 만드는 고리 모양 띠가 가장자리에서 가운데로 좁혀 들어오며 꽃의 싹을 만든다
       (Hernández & Green 1993, Palmer 연구진 재인용). 그래서 이 보기는 같은 무늬를 바깥 고리부터 생기게 그린다.
       - 한 걸음 = 띠가 BAND(씨앗 줄 사이 간격쯤, c 단위)만큼 들어온다. 그 고리의 싹은 한꺼번에 그린다.
         띠 안에서 어느 싹이 먼저 생기는지는 나타내지 않으려는 것이다(거베라에서는 여럿이 거의 함께: Zhang 2021).
       - 막 생긴 싹은 작게(연두색) 그리고 2.5걸음 동안 다 자란 크기로 키운다. 크기·띠 폭·빠르기는 실제를 잰 값이 아니다.
       - '보통'은 처음 3걸음을 1초에 한 걸음, 그다음은 점점 빠르게(씨앗 5000개에 약 11초) */
    const BAND = 1.65, GROW = 2.5;
    function rateReal(f) { return st.speed * Math.max(1, (f + 1) / 3); }
    function ringsBorn(f) { return f < 0.5 ? 0 : Math.min(ringMax + 1, Math.floor(f - 0.5) + 1); }   // 생긴 고리 수
    function bornFrom(c) { let lo = st.N + 1; while (lo > 1 && ring[lo - 1] < c) lo--; return lo; }   // 생긴 씨앗: lo번~N번
    function growOf(n, f) { return Math.min(1, 0.4 + 0.6 * (f - ring[n] - 0.5) / GROW); }

    function syncPlayer() {
      const a = st.anim, real = st.order === 'real';
      player.classList.toggle('is-idle', !a);
      playBtn.textContent = !a ? (real ? '▶ 가장자리부터 생기기' : '▶ 하나씩 놓기') : a.playing ? '⏸ 잠깐 멈춤' : '▶ 이어서';
      backBtn.textContent = real ? '◀ 한 걸음' : '◀ 하나';
      fwdBtn.textContent = real ? '한 걸음 ▶' : '하나 ▶';
      backBtn.setAttribute('aria-label', real ? '띠를 한 걸음 바깥으로 되돌리기' : '씨앗 하나 빼기');
      fwdBtn.setAttribute('aria-label', real ? '띠를 한 걸음 가운데로 옮기기' : '씨앗 하나 더 놓기');
      endBtn.textContent = real ? '다 생기기 ⏭' : '다 놓기 ⏭';
      if (a && a.real) { backBtn.disabled = a.c <= 0; fwdBtn.disabled = a.c > ringMax; }
      else { backBtn.disabled = !a || a.n <= 1; fwdBtn.disabled = !a || a.n >= st.N; }
      speedBtns.forEach(b => b.setAttribute('aria-pressed', String(parseFloat(b.dataset.speed) === st.speed)));
      orderBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.order === st.order)));
      legend.hidden = !real;   // 그림 설명은 조절 막대 아래에(그림 위에 두면 휴대폰에서 씨앗을 가린다)
    }
    function loop() {
      const a = st.anim, tok = a.tok = (a.tok || 0) + 1;
      a.last = performance.now();
      requestAnimationFrame(function tick(ts) {
        if (st.anim !== a || !a.playing || a.tok !== tok) return;
        const dt = Math.min(0.1, Math.max(0, (ts - a.last) / 1000));
        a.last = ts;
        if (a.real) {
          // 띠가 계속 움직이고 싹이 자라므로 매번 그린다
          a.f += rateReal(a.f) * dt;
          if (a.f >= ringMax + 0.5 + GROW) { stopAnim(); update(); return; }
          const c = ringsBorn(a.f);
          if (c !== a.c) { a.c = c; syncPlayer(); setStatus(); }
          draw();
          requestAnimationFrame(tick);
          return;
        }
        a.f += rate(a.f) * dt;
        if (a.f >= st.N) { stopAnim(); update(); return; }
        const n = Math.floor(a.f);
        if (n !== a.n) { a.n = n; syncPlayer(); draw(); setStatus(); }
        requestAnimationFrame(tick);
      });
    }
    function startAnim() {
      st.anim = st.order === 'real' ? { real: true, f: 0, c: 0, playing: true } : { n: 1, f: 1, playing: true };
      syncPlayer(); draw(); setStatus();
      loop();
    }
    function setOrder(o) {
      if (st.order === o) return;
      st.order = o;
      stopAnim(); update(); syncPlayer();
    }
    function stopAnim() {
      if (!st.anim) return;
      st.anim = null;
      syncPlayer();
    }
    function pauseAnim() {
      const a = st.anim;
      if (!a || !a.playing) return;
      a.playing = false;
      if (!a.real) a.f = a.n;
      syncPlayer(); setStatus();
    }
    function resumeAnim() {
      const a = st.anim;
      if (!a || a.playing) return;
      if (a.real ? a.f >= ringMax + 0.5 + GROW : a.n >= st.N) { stopAnim(); update(); return; }
      a.playing = true;
      if (!a.real) a.f = a.n;
      syncPlayer(); setStatus();
      loop();
    }
    function stepAnim(d) {
      const a = st.anim;
      if (!a) return;
      a.playing = false;
      if (a.real) {
        // 한 걸음: 고리 하나가 막 생긴 때로 맞춘다(0걸음 = 띠가 가장자리에 있고 싹은 아직 없다)
        a.c = clamp(a.c + d, 0, ringMax + 1);
        a.f = a.c ? a.c - 0.5 : 0;
      } else a.n = a.f = clamp(a.n + d, 1, st.N);
      syncPlayer(); draw(); setStatus();
    }

    // 실제 순서 보기의 바탕: 머리 테두리, 아직 싹이 없는 매끈한 가운데, 꽃을 만드는 띠(초록)
    const BAND_COL = '140,233,154';
    function drawBand(ctx, cx, cy, s, f) {
      const Rm = Math.sqrt(P.N), head = Rm + 0.9, rc = Rm - f * BAND;   // rc: 띠 가운데(c 단위)
      const half = Math.max(BAND / 2, 4 / s);   // 씨앗이 많아 그림이 작아져도 띠는 8px 넘게 보이게
      const rin = clamp(rc - half, 0, head), rout = clamp(rc + half, 0, head);
      ctx.strokeStyle = 'rgba(233,236,245,.3)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, head * s, 0, TAU); ctx.stroke();
      if (rin > 0) {
        ctx.fillStyle = 'rgba(233,236,245,.08)';
        ctx.beginPath(); ctx.arc(cx, cy, rin * s, 0, TAU); ctx.fill();
      }
      if (rout > 0) {
        ctx.fillStyle = 'rgba(' + BAND_COL + ',.3)';
        ctx.beginPath(); ctx.arc(cx, cy, rout * s, 0, TAU);
        if (rin > 0) ctx.arc(cx, cy, rin * s, 0, TAU, true);
        ctx.fill();
        ctx.strokeStyle = 'rgba(' + BAND_COL + ',.75)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, cy, rout * s, 0, TAU); ctx.stroke();
        if (rin > 0) { ctx.beginPath(); ctx.arc(cx, cy, rin * s, 0, TAU); ctx.stroke(); }
      }
    }
    function draw() {
      const { ctx, w, h } = fitCanvas(cv);
      if (w < 20 || h < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 16;
      const a = st.anim, real = !!(a && a.real), num = !!(a && !a.real);
      const upto = num ? a.n : P.N;
      const from = real ? bornFrom(a.c) : 1;
      const seedR = st.big ? Math.max(0.02, gap / 2 * 0.98) : 0.55;
      let families = null;
      if (st.spiral > 0) families = [{ k: st.spiral, color: COL_A, alpha: 0.85 }];
      const fitN = num ? clamp(Math.ceil(upto * 1.25), 30, P.N) : 0;   // 처음 몇 개는 크게, 놓을수록 점점 멀리
      const showLinks = (st.spA || st.spB) && !sp;
      if (real) drawBand(ctx, cx, cy, R / (Math.sqrt(P.N) + 0.9), a.f);
      const s = drawSun(ctx, cx, cy, R, P, { from, upto, seedR, families, fitN, dim: showLinks, grow: real ? n => growOf(n, a.f) : null });
      if (showLinks) {
        const L = getLinks();
        // 색 = 감기는 방향. 파랑: 바깥 이웃이 시계 반대 방향 쪽(한 바퀴를 조금 덜 돈 씨앗), 분홍: 시계 방향 쪽(조금 더 돈 씨앗)
        // 2026-12-11 선생님: "실제 해보기에서의 나선은 아무런 규칙이 안 보여"
        // → 두 색을 옅게 겹쳐 그리면 그물처럼 보여서, 들어가며처럼 한 색씩 켜고 진하게 그린다
        const sets = [];
        if (st.spA) sets.push([L.ccw, COL_A]);
        if (st.spB) sets.push([L.cw, COL_B]);
        ctx.lineWidth = clamp(s * 0.22, 1.2, 2.6);
        ctx.globalAlpha = sets.length > 1 ? 0.75 : 0.9;
        sets.forEach(([to, col]) => {
          ctx.strokeStyle = col;
          ctx.beginPath();
          for (let i = Math.max(2, from); i <= upto; i++) {
            const j = to[i];
            if (!j || j > upto) continue;
            ctx.moveTo(cx + P.x[i] * s, cy + P.y[i] * s);
            ctx.lineTo(cx + P.x[j] * s, cy + P.y[j] * s);
          }
          ctx.stroke();
        });
        // 굵은 선: 가운데 씨앗 하나에서 가는 선을 그대로 따라 바깥까지 간 나선 하나씩(가까운 이웃만 잇는다).
        // 진한 가는 선 위에서도 보이게 어두운 테를 두른다
        ctx.globalAlpha = 1;
        ctx.lineJoin = 'round';
        const i0 = chainStart(L), bw = clamp(s * 0.45, 2.5, 4);
        if (i0 && i0 <= upto && i0 >= from) {
          sets.forEach(([to, col]) => {
            const path = chainPath(to, i0, upto);
            [[SCREEN, bw + 4], [col, bw]].forEach(([c, lw]) => {
              ctx.strokeStyle = c; ctx.lineWidth = lw;
              ctx.beginPath();
              path.forEach((i, t) => {
                if (t) ctx.lineTo(cx + P.x[i] * s, cy + P.y[i] * s); else ctx.moveTo(cx + P.x[i] * s, cy + P.y[i] * s);
              });
              ctx.stroke();
            });
          });
          // 출발한 씨앗
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(cx + P.x[i0] * s, cy + P.y[i0] * s, Math.max(3, s * 0.5), 0, TAU); ctx.fill();
        }
      }

      // 하나씩 놓는 중: 가장 최근 씨앗까지 팔을 그리고, 앞 씨앗에서 돈 각도를 표시
      if (num && upto <= 40 && upto >= 2) {
        const n = upto, a1 = Math.atan2(P.y[n - 1], P.x[n - 1]), a2 = Math.atan2(P.y[n], P.x[n]);
        const L = (Math.sqrt(n) + 1.4) * s;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(233,236,245,.45)';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a1) * L, cy + Math.sin(a1) * L); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(233,236,245,.9)';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a2) * L, cy + Math.sin(a2) * L); ctx.stroke();
        const ar = Math.min(L * 0.55, 46 + n);
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(cx, cy, ar, a1, a1 + st.deg * Math.PI / 180); ctx.stroke();
        const mid = a1 + st.deg * Math.PI / 360;
        label(ctx, fmtDeg(st.deg), cx + Math.cos(mid) * (ar + 18), cy + Math.sin(mid) * (ar + 18),
          { size: 14, weight: 800, color: '#ffd43b', align: 'center', baseline: 'middle' });
      }
      // 하나씩 놓는 중에는 가장 최근 씨앗에 늘 동그라미와 번호
      if (num) {
        const n = upto, X = cx + P.x[n] * s, Y = cy + P.y[n] * s, r = Math.max(seedR * s, 0.55 * s) + 4;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.stroke();
        const txt = n + '번째', ty = Y - r - 8;
        ctx.font = '700 12px "Pretendard Variable", Pretendard, sans-serif';
        const tw = ctx.measureText(txt).width + 8;
        ctx.fillStyle = 'rgba(11,16,32,.75)';
        ctx.fillRect(X - tw / 2, ty - 12, tw, 17);
        label(ctx, txt, X, ty, { size: 12, weight: 700, color: '#fff', align: 'center' });
      }

      // 이웃 찾기
      if (st.picked && !st.anim) {
        const i = st.picked, X = cx + P.x[i] * s, Y = cy + P.y[i] * s;
        const nb = nearest(P, i, 6);
        ctx.lineWidth = 2;
        nb.forEach(([, j], idx) => {
          const d = j - i, good = isFib(Math.abs(d));
          const Xj = cx + P.x[j] * s, Yj = cy + P.y[j] * s;
          ctx.strokeStyle = good ? 'rgba(140,233,154,.95)' : 'rgba(255,107,107,.95)';
          ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(Xj, Yj); ctx.stroke();
          if (idx < 4) {
            const L = Math.hypot(Xj - X, Yj - Y) || 1, ex = Xj + (Xj - X) / L * 26, ey = Yj + (Yj - Y) / L * 26;
            ctx.fillStyle = 'rgba(11,16,32,.8)';
            ctx.fillRect(ex - 19, ey - 10, 38, 19);
            label(ctx, (d > 0 ? '+' : '−') + Math.abs(d), ex, ey,
              { size: 12.5, weight: 800, color: good ? '#8ce99a' : '#ff8787', align: 'center', baseline: 'middle' });
          }
        });
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(X, Y, Math.max(6, seedR * s + 3), 0, TAU); ctx.stroke();
      }
    }

    function setStatus() {
      if (st.anim && st.anim.real) {
        const a = st.anim, k = st.N + 1 - bornFrom(a.c);
        status.innerHTML = !a.c
          ? '<strong>가장자리부터</strong>: 초록 띠가 꽃을 만드는 띠예요. 아직 생긴 꽃의 싹이 없어요.'
          : a.playing
            ? '실제 해바라기처럼 <strong>가장자리부터</strong> 꽃의 싹이 생기는 중이에요. 초록 띠가 가운데로 좁혀 들어와요. 지금까지 <strong>' + k + '개</strong>(모두 ' + st.N + '개).'
            : '<strong>잠깐 멈췄어요.</strong> 꽃의 싹 <strong>' + k + '개</strong>가 생겼어요(모두 ' + st.N + '개). 바깥 것일수록 먼저 생긴 것이에요. <b>한 걸음 ▶</b>과 <b>◀ 한 걸음</b>으로 띠를 옮겨 보세요.';
        return;
      }
      if (st.anim) {
        const a = st.anim;
        status.innerHTML = a.playing
          ? '씨앗을 하나씩 놓는 중이에요. 지금 <strong>' + a.n + '번째</strong>(모두 ' + st.N + '개) · 새 씨앗은 앞 씨앗에서 ' + fmtDeg(st.deg) + ' 돌린 자리에 놓여요.'
          : '<strong>잠깐 멈췄어요.</strong> <strong>' + a.n + '번째</strong> 씨앗까지 놓았어요(모두 ' + st.N + '개). <b>하나 ▶</b>와 <b>◀ 하나</b>로 한 개씩 넘겨 보세요.';
        return;
      }
      const sc = score();
      if (sp) {
        status.innerHTML = sp.q === 1
          ? '씨앗이 모두 같은 방향에 놓여 <strong>한 줄</strong>이 돼요.'
          : '한 바퀴의 <strong>' + sp.p + '/' + sp.q + '</strong>만큼 돌아서 ' + sp.q + '번째마다 같은 방향으로 돌아와요. 씨앗이 <strong>' + sp.q + '줄 바큇살</strong>로 겹쳐 쌓이고 줄 사이가 비어요.';
      } else if (isGold(st.deg)) {
        status.innerHTML = '<strong>황금각</strong>이에요. 씨앗이 빈틈없이 고르게 퍼지고, ' + fams[0] + '개와 ' + fams[1] + '개의 나선이 보여요.';
      } else if (sc >= 90) {
        status.innerHTML = '씨앗이 꽤 고르게 퍼졌어요. 바깥에 나선 ' + fams.join('개와 ') + '개가 보여요.' +
          (fams.length === 2 && isLucas(fams[0]) && isLucas(fams[1]) && !isFib(fams[1]) ? ' 피보나치 수가 아니라 <strong>루카스 수</strong>예요.' : '');
      } else if (sc >= 40) {
        status.innerHTML = '바깥으로 갈수록 나선 사이에 <strong>빈틈</strong>이 생겨요. 씨앗을 늘리면 빈틈이 더 커져요.';
      } else {
        status.innerHTML = '씨앗이 몇 갈래로 몰리고 그 사이가 <strong>텅 비어요</strong>.';
      }
    }

    function update() {
      // 손잡이
      slider.value = st.deg.toFixed(2);
      if (document.activeElement !== numIn) numIn.value = st.deg.toFixed(2);
      out.textContent = fmtDeg(st.deg);
      const x = st.deg / 360;
      turnOut.textContent = (isGold(st.deg) ? '황금각 · ' : '') + '한 바퀴의 ' + x.toFixed(5) + '배' +
        (sp && sp.q > 1 ? ' = ' + sp.p + '/' + sp.q + '바퀴' : '');
      PRESETS.forEach(p => p.btn.setAttribute('aria-pressed', String(Math.abs(p.v - st.deg) < 1e-6)));
      spABtn.setAttribute('aria-pressed', String(st.spA));
      spBBtn.setAttribute('aria-pressed', String(st.spB));
      nSlider.value = st.N; nOut.textContent = st.N;
      if (document.activeElement !== nNum) nNum.value = st.N;
      nPresets.forEach(b => b.setAttribute('aria-pressed', String(parseInt(b.dataset.n, 10) === st.N)));
      bigBtn.setAttribute('aria-pressed', String(st.big));
      pickBtn.setAttribute('aria-pressed', String(st.pick));
      cv.classList.toggle('is-pick', st.pick);

      // 재 보기
      const sc = score();
      let html = '씨앗 크기 점수 <b>' + sc + '</b> <span style="color:var(--ink-3)">(황금각 = 100)</span>' +
        '<div class="meter"><span style="width:' + clamp(sc, 0, 100) + '%"></span></div>' +
        '<div style="margin-top:8px">';
      if (sp && sp.q > 1) html += '바큇살 <b>' + sp.q + '</b>줄 (' + sp.p + '/' + sp.q + '바퀴)';
      else if (sp) html += '씨앗이 한 줄로 늘어섰어요';
      else {
        // 나선 보기를 켜면 색(감기는 방향)을 붙이고 파랑부터
        const on = st.spA || st.spB, two = fams.length === 2;
        const list = fams.map(k => [k, on ? famSide(k) : -1]);
        if (on) list.sort((p, q) => p[1] - q[1]);
        const c = ([k, side]) => side < 0 ? '<b>' + k + '</b>개' : side === 2 ? '감기지 않고 곧게 뻗은 줄 <b>' + k + '</b>개'
          : '<b style="color:' + (side ? COL_B : COL_A) + '">' + (side ? '분홍 ' : '파랑 ') + k + '</b>개';
        html += '바깥에 보이는 나선 ' + list.map(c).join('와 ') +
          (two && isFib(fams[0]) && isFib(fams[1]) ? ' <span class="good">피보나치 수</span>'
            : two && isLucas(fams[0]) && isLucas(fams[1]) ? ' <span class="good">루카스 수</span>' : '');
      }
      html += '</div>';
      const spOn = st.spA || st.spB;
      if (spOn && sp) html += '<div style="margin-top:6px;color:var(--ink-3)">바큇살로 늘어서서 나선이 생기지 않아요.</div>';
      else if (spOn) {
        const L = getLinks(), i0 = chainStart(L);
        const blue = '<b style="color:' + COL_A + '">파랑</b>', pink = '<b style="color:' + COL_B + '">분홍</b>';
        const chains = [];
        if (st.spA) chains.push([blue, i0 ? chainSteps(chainPath(L.ccw, i0, P.N)) : []]);
        if (st.spB) chains.push([pink, i0 ? chainSteps(chainPath(L.cw, i0, P.N)) : []]);
        // 나선 수로 각도 읽기(나선을 세는 까닭)
        const r = fams.length === 2 ? readAngle(st.deg, fams.map(k => [k, famSide(k)])) : null, f = r && fmtRange(r);
        html += '<div class="spiral-note"><p><b>가는 선</b>: 씨앗마다 바깥쪽에서 <b>가장 가까운 씨앗</b>을 이었어요. 시계 방향 쪽 이웃과 이은 선은 ' + pink + ', 반대쪽 이웃과 이은 선은 ' + blue + '이에요. 나선은 이렇게 이웃끼리 이은 줄이고, 색은 나선이 <b>감기는 방향</b>이에요.' +
          (st.spA && st.spB ? ' 두 색을 함께 켜면 두 무리가 엇갈려 그물처럼 보여요. 한 색씩 켜면 나선이 잘 보여요.' : '') + '</p>' +
          (isGold(st.deg) ? '<p><b>씨앗 수에 따라 달라져요</b>: 씨앗이 많을수록 바깥에서 세는 나선 수가 커지고, 나선이 기운 정도도 달라져요. <a href="#intro">들어가며</a> 그림은 씨앗 500개라서 파랑 34개, 분홍 55개예요. 씨앗 수를 500으로 맞추면 바깥쪽은 같은 나선이 돼요.</p>' : '') +
          (f ? '<p><b>나선을 세는 까닭</b>: ' + pink + ' ' + r.lo.k + '개는 ' + r.lo.k + '번째 뒤 씨앗이 ' + r.lo.p + '바퀴를 조금 넘게 돌았다는 뜻, ' +
            blue + ' ' + r.hi.k + '개는 ' + r.hi.k + '번째 뒤 씨앗이 ' + r.hi.p + '바퀴에 조금 못 미쳤다는 뜻이에요. 그래서 나선 수만 알아도 각도가 <b>' + f.lo + ' ~ ' + f.hi + '</b> 사이라는 것을 알 수 있어요(<a href="#m-read">수학 이야기 4</a>).</p>' : '') +
          '<p><b>굵은 선</b>: 흰 점 씨앗에서 가는 선을 그대로 따라 바깥으로 간 나선 하나예요.' +
          (chains.some(([, ks]) => ks.length > 1)
            ? ' 선이 살짝 꺾이는 곳마다 몇 번째 뒤 씨앗과 이어지는지가 커져요. ' + chains.map(([c, ks]) => c + '은 ' + ks.join(' → ') + '번째 뒤').join(', ') + ' 씨앗이에요. 까닭은 <a href="#m-fib">수학 이야기 3</a>에 있어요.'
            : '') + '</p></div>';
      }
      if (st.spiral > 0) {
        html += '<div style="margin-top:6px">나선 잇기 k = <b>' + st.spiral + '</b>: n번과 n+' + st.spiral + '번을 이었어요. ' +
          (isFib(st.spiral) ? '피보나치 수라 매끄러운 나선이 ' + st.spiral + '개 생겨요.' : '피보나치 수가 아니라 선이 엉뚱한 방향으로 뻗어요.') + '</div>';
      }
      if (st.picked) {
        const nb = nearest(P, st.picked, 4).map(([, j]) => j - st.picked);
        html += '<div style="margin-top:6px">고른 씨앗 <b>' + st.picked + '번</b>의 가까운 이웃: ' +
          nb.map(d => '<span class="' + (isFib(Math.abs(d)) ? 'good' : '') + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '</span>').join(', ') + '</div>';
      } else if (st.pick) {
        html += '<div style="margin-top:6px;color:var(--ink-3)">그림에서 씨앗 하나를 눌러 보세요.</div>';
      }
      readout.innerHTML = html;

      setStatus();
      draw();
    }

    // 이벤트
    slider.addEventListener('input', () => setDeg(parseFloat(slider.value)));
    $$('.fine-btns [data-d]').forEach(b => b.addEventListener('click', () => {
      setDeg(Math.round((st.deg + parseFloat(b.dataset.d)) * 100) / 100);
    }));
    nSlider.addEventListener('input', () => setN(parseInt(nSlider.value, 10)));
    nNum.addEventListener('change', () => {
      const v = parseFloat(nNum.value);
      if (isFinite(v)) setN(v); else update();
      nNum.value = st.N;   // 범위 밖(예: 5, 99999)이나 빈칸이면 실제로 쓴 값(20, 10000)을 바로 보여 준다
    });
    nNum.addEventListener('blur', () => { nNum.value = st.N; });
    nPresets.forEach(b => b.addEventListener('click', () => setN(parseInt(b.dataset.n, 10))));
    numIn.addEventListener('change', () => {
      const v = parseFloat(numIn.value);
      if (isFinite(v)) setDeg(Math.round(v * 100) / 100); else update();
      numIn.value = st.deg.toFixed(2);   // 범위 밖(예: 200°)이면 실제로 쓴 값(180°)을 바로 보여 준다
    });
    numIn.addEventListener('blur', () => { numIn.value = st.deg.toFixed(2); });
    playBtn.addEventListener('click', () => {
      if (!st.anim) startAnim();
      else if (st.anim.playing) pauseAnim();
      else resumeAnim();
    });
    $('#sun-restart').addEventListener('click', () => {
      const wasPlaying = st.anim && st.anim.playing;
      startAnim();
      if (!wasPlaying) pauseAnim();
    });
    endBtn.addEventListener('click', () => { stopAnim(); update(); });
    orderBtns.forEach(b => b.addEventListener('click', () => setOrder(b.dataset.order)));
    backBtn.addEventListener('click', () => stepAnim(-1));
    fwdBtn.addEventListener('click', () => stepAnim(1));
    speedBtns.forEach(b => b.addEventListener('click', () => { st.speed = parseFloat(b.dataset.speed); syncPlayer(); }));
    spABtn.addEventListener('click', () => toggleSide('spA'));
    spBBtn.addEventListener('click', () => toggleSide('spB'));
    bigBtn.addEventListener('click', () => setBig(!st.big));
    pickBtn.addEventListener('click', () => setPick(!st.pick));
    cv.addEventListener('pointerdown', e => {
      if (!st.pick || st.anim) return;
      const rect = cv.getBoundingClientRect();
      const w = rect.width, h = rect.height, R = Math.min(w, h) / 2 - 16, s = R / (Math.sqrt(P.N) + 0.9);
      const px = (e.clientX - rect.left - w / 2) / s, py = (e.clientY - rect.top - h / 2) / s;
      let best = 0, bd = Infinity;
      for (let n = 1; n <= P.N; n++) { const d = Math.hypot(P.x[n] - px, P.y[n] - py); if (d < bd) { bd = d; best = n; } }
      st.picked = bd < 2.5 ? best : 0;
      update();
    });

    recompute(); update(); syncPlayer();

    function show(deg, spiral) {
      if (deg != null) setDeg(deg);
      if (spiral != null) setSpiral(spiral);
      if (window.Exhibit) window.Exhibit.go('try-angle');
      else $('#try-angle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    // 다른 탭으로 가면 잠깐 멈춤(돌아오면 그 자리에서 이어 볼 수 있다)
    function stop() { pauseAnim(); }
    return { draw, show, stop };
  })();

  /* ═════════════════ 3 수학 이야기: 그림 ═════════════════ */
  const Ladder = (function () {
    const cv = $('#ladder-canvas');
    const ITEMS = [
      { f: '1/2', v: 180, q: 2 }, { f: '1/3', v: 120, q: 3 }, { f: '2/5', v: 144, q: 5 }, { f: '3/8', v: 135, q: 8 },
      { f: '5/13', v: 360 * 5 / 13, q: 13 }, { f: '8/21', v: 360 * 8 / 21, q: 21 }, { f: '13/34', v: 360 * 13 / 34, q: 34 },
      { f: '황금각', v: GOLD, q: 0 }
    ];
    const N = 260;
    ITEMS.forEach(it => { it.P = place(N, it.v); });
    let layout = { cols: 4, cw: 0, ch: 0 };

    function draw() {
      const w0 = cv.clientWidth;
      if (w0 < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      const cols = w0 >= 520 ? 4 : 2, rows = ITEMS.length / cols;
      const cw = w0 / cols, ch = cw + 34;
      cv.style.height = Math.round(rows * ch) + 'px';
      const { ctx, w } = fitCanvas(cv);
      layout = { cols, cw: w / cols, ch };
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, rows * ch);
      ITEMS.forEach((it, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        const cx = c * layout.cw + layout.cw / 2, cy = r * ch + layout.cw / 2 + 4;
        drawSun(ctx, cx, cy, layout.cw / 2 - 10, it.P, { seedR: 0.6 });
        const gold = it.q === 0;
        label(ctx, gold ? '황금각 137.5°' : it.f + '바퀴 · ' + (Math.round(it.v * 100) / 100) + '°', cx, r * ch + layout.cw + 12,
          { size: 12, weight: 700, color: gold ? '#ffd43b' : 'rgba(233,236,245,.85)', align: 'center' });
        label(ctx, gold ? '줄 없음' : it.q + '줄', cx, r * ch + layout.cw + 28,
          { size: 12.5, weight: 800, color: gold ? '#8ce99a' : '#74c0fc', align: 'center' });
      });
    }

    cv.addEventListener('click', e => {
      const rect = cv.getBoundingClientRect();
      const c = Math.floor((e.clientX - rect.left) / (rect.width / layout.cols));
      const r = Math.floor((e.clientY - rect.top) / layout.ch);
      const it = ITEMS[r * layout.cols + c];
      if (it) Sun.show(it.v, 0);
    });
    return { draw };
  })();

  const SqrtFig = (function () {
    const cv = $('#sqrt-canvas');
    const N = 300, PL = place(N, GOLD, 'lin'), PS = place(N, GOLD);
    function draw() {
      const w0 = cv.clientWidth;
      if (w0 < 20) return;
      cv.style.height = Math.round(w0 / 2 + 30) + 'px';
      const { ctx, w, h } = fitCanvas(cv);
      if (w < 20 || h < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const R = Math.min(w / 4, (h - 30) / 2) - 10;
      drawSun(ctx, w / 4, R + 10, R, PL, { seedR: 0.45 });
      drawSun(ctx, w * 3 / 4, R + 10, R, PS, { seedR: 0.55 });
      label(ctx, '반지름 ∝ n : 가운데만 빽빽', w / 4, h - 10, { size: 12.5, weight: 700, align: 'center' });
      label(ctx, '반지름 ∝ √n : 고르게', w * 3 / 4, h - 10, { size: 12.5, weight: 800, color: '#8ce99a', align: 'center' });
    }
    return { draw };
  })();

  /* 나선 수 띠 그림(2026-12-10 선생님: "나선이 뭐야? 이건 왜 그려져? 이게 필요해?")
     황금각 씨앗 5000개. 씨앗마다 바깥쪽 가장 가까운 이웃이 몇 번째 뒤인지(분홍 쪽, 파랑 쪽) 짝으로 띠를 나눈다.
     계산해 보면 띠는 씨앗 번호 8, 24, 68, 188, 509, 1361, 3611에서 깔끔하게 바뀐다(섞이지 않음).
     가장자리 씨앗(번호 > 씨앗 수 − 가장 큰 번호 차)은 더 바깥 이웃이 없어서 회색으로 둔다.
     띠 색은 한 색(청록)의 밝기 차례: 가운데 어둡게 → 바깥 밝게(바깥일수록 나선 수가 크고 각도를 더 좁게 읽는다) */
  const ZoneFig = (function () {
    const cv = $('#zone-canvas'), table = $('#zone-table'), note = $('#zone-note');
    if (!cv || !table) return { draw() {} };
    const N = 5000, P = place(N, GOLD), L = spiralLinks(P, 3.2);
    const RAMP = ['#087f5b', '#099268', '#0ca678', '#12b886', '#20c997', '#38d9a9', '#63e6be', '#96f2d7'];
    const RIM = 'rgba(233,236,245,.28)';
    let kmax = 0;
    for (let i = 2; i <= N; i++) kmax = Math.max(kmax, L.cw[i] ? L.cw[i] - i : 0, L.ccw[i] ? L.ccw[i] - i : 0);
    const raw = {}, order = [];
    for (let i = 2; i <= N - kmax; i++) {
      if (!L.cw[i] || !L.ccw[i]) continue;
      const kp = L.cw[i] - i, kb = L.ccw[i] - i, key = kp + '/' + kb;
      let z = raw[key];
      if (!z) { z = raw[key] = { kp, kb, n: 0, first: i, last: i }; order.push(z); }
      z.n++; z.last = i;
    }
    const zones = order.filter(z => z.n >= 3).sort((a, b) => a.first - b.first);
    const zoneOf = new Int8Array(N + 1).fill(-1);
    zones.forEach((z, zi) => {
      z.color = RAMP[Math.min(zi, RAMP.length - 1)];
      z.range = readAngle(GOLD, [[z.kp, 1], [z.kb, 0]]);
      for (let i = z.first; i <= z.last; i++) {
        if (L.cw[i] - i === z.kp && L.ccw[i] - i === z.kb) zoneOf[i] = zi;
      }
    });
    let hover = -1, geo = { cx: 0, cy: 0, s: 1 };

    // 표: 가운데에서 바깥으로
    const tb = table.querySelector('tbody');
    tb.innerHTML = zones.map((z, zi) => {
      const f = z.range && fmtRange(z.range);
      // 좁은 화면에서는 가운뎃점과 물결표에서만 줄을 바꾼다
      return '<tr data-zone="' + zi + '"><td class="nw"><span class="swatch" style="background:' + z.color + '"></span>' + (zi + 1) + '</td>' +
        '<td><span class="nw">분홍 <b>' + z.kp + '</b></span> · <span class="nw">파랑 <b>' + z.kb + '</b></span></td>' +
        '<td class="num">' + (f ? '<span class="nw">' + f.lo + '</span> ~ <span class="nw">' + f.hi + '</span>' : '—') + '</td><td class="num nw">' + (f ? f.w : '—') + '</td></tr>';
    }).join('') +
      '<tr class="zone-rim"><td class="nw"><span class="swatch" style="background:' + RIM + '"></span>—</td><td colspan="3">가장자리: 더 바깥 씨앗이 없어 세지 않아요</td></tr>';
    const rows = $$('tr[data-zone]', tb);

    function setHover(zi) {
      if (zi === hover) return;
      hover = zi;
      rows.forEach(tr => tr.classList.toggle('is-on', parseInt(tr.dataset.zone, 10) === zi));
      if (note) {
        const z = zones[zi], f = z && z.range && fmtRange(z.range);
        note.innerHTML = z && f
          ? (zi + 1) + '번 띠: 분홍 나선 <strong>' + z.kp + '</strong>개, 파랑 나선 <strong>' + z.kb + '</strong>개 → 각도는 <strong>' + f.lo + ' ~ ' + f.hi + '</strong> 사이(씨앗 ' + z.first + '~' + z.last + '번째)'
          : '그림이나 표의 띠에 손가락(마우스)을 올려 보세요.';
      }
      draw();
    }

    function draw() {
      const w0 = cv.clientWidth;
      if (w0 < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      cv.style.height = Math.round(Math.min(w0, 460)) + 'px';
      const { ctx, w, h } = fitCanvas(cv);
      if (w < 20 || h < 20) return;
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 10, s = R / (Math.sqrt(N) + 0.9);
      geo = { cx, cy, s };
      const rad = Math.max(0.7, 0.55 * s);
      // 띠마다 한 번에 칠한다(고른 띠가 있으면 나머지는 흐리게)
      for (let zi = -1; zi < zones.length; zi++) {
        ctx.fillStyle = zi < 0 ? RIM : zones[zi].color;
        ctx.globalAlpha = hover >= 0 && zi !== hover ? 0.3 : 1;
        ctx.beginPath();
        for (let n = 1; n <= N; n++) {
          if (zoneOf[n] !== zi) continue;
          const X = cx + P.x[n] * s, Y = cy + P.y[n] * s;
          ctx.moveTo(X + rad, Y);
          ctx.arc(X, Y, rad, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // 띠 경계
      ctx.strokeStyle = 'rgba(233,236,245,.55)';
      ctx.lineWidth = 1;
      zones.forEach((z, zi) => {
        if (!zi) return;
        const r = (Math.sqrt(z.first - 1) + Math.sqrt(z.first)) / 2 * s;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      });
      const rimR = (Math.sqrt(N - kmax) + Math.sqrt(N - kmax + 1)) / 2 * s;
      ctx.beginPath(); ctx.arc(cx, cy, rimR, 0, TAU); ctx.stroke();
      // 이름표: 아래쪽 반지름을 따라, 띠가 이름표보다 넓을 때만
      zones.forEach((z, zi) => {
        const r1 = Math.sqrt(z.first) * s, r2 = Math.sqrt(z.last) * s;
        if (r2 - r1 < 15) return;
        const y = cy + (r1 + r2) / 2, txt = z.kp + '·' + z.kb;
        ctx.font = '800 11.5px ' + FONT;
        const tw = ctx.measureText(txt).width + 8;
        ctx.fillStyle = 'rgba(11,16,32,.82)';
        ctx.fillRect(cx - tw / 2, y - 8, tw, 16);
        label(ctx, txt, cx, y, { size: 11.5, weight: 800, color: '#fff', align: 'center', baseline: 'middle' });
      });
    }

    function zoneAt(e) {
      const rect = cv.getBoundingClientRect();
      const px = (e.clientX - rect.left - geo.cx) / geo.s, py = (e.clientY - rect.top - geo.cy) / geo.s;
      const n = Math.round(px * px + py * py);   // 반지름 √n이므로 n ≈ r²
      for (let d = 0; d < 6; d++) for (const m of [n - d, n + d]) if (m >= 1 && m <= N && zoneOf[m] >= 0) return zoneOf[m];
      return -1;
    }
    cv.addEventListener('pointermove', e => setHover(zoneAt(e)));
    cv.addEventListener('pointerdown', e => setHover(zoneAt(e)));
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setHover(-1); });
    rows.forEach(tr => {
      const zi = parseInt(tr.dataset.zone, 10);
      tr.addEventListener('pointerenter', () => setHover(zi));
      tr.addEventListener('click', () => setHover(zi));
    });
    table.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setHover(-1); });
    return { draw, zones };
  })();

  $$('#ladder-table tr[data-deg]').forEach(tr => tr.addEventListener('click', () => {
    const d = tr.dataset.deg;
    Sun.show(d === 'gold' ? GOLD : parseFloat(d), 0);
  }));
  $$('[data-go-spiral]').forEach(b => b.addEventListener('click', () => Sun.show(GOLD, parseInt(b.dataset.goSpiral, 10))));

  /* ═════════════════ 4 해 보기: 저절로 생기는 황금각 ═════════════════ */
  const Grow = (function () {
    const cv = $('#grow-canvas'), gcv = $('#grow-graph'), status = $('#grow-status'), readout = $('#grow-readout');
    const playBtn = $('#grow-play'), resetBtn = $('#grow-reset'), gSlider = $('#grow-g'), gOut = $('#grow-g-out');
    const backBtn = $('#grow-back'), fwdBtn = $('#grow-fwd'), gPresets = $$('#grow-presets [data-gset]');
    const modeBtns = $$('#grow-mode [data-gmode]'), speedBtns = $$('#grow-speed [data-gspeed]');
    const RAMP_N = 15;   // '보통'은 처음 15개를 1초에 1.5개, 그다음은 싹 수에 비례해 점점 빠르게
    const RAMP0 = { G0: 1.0, G1: 0.02, N: 450 };   // '해바라기처럼': 싹 450개 동안 G를 1.0 → 0.02로 줄인다(만든 사람이 정한 값, 실측 아님)
    const RV = 6;                              // 화면에 보이는 반지름(생장점 반지름의 6배)
    const MAXK = 1000, M = 720;
    const CT = new Float64Array(M), ST = new Float64Array(M);
    for (let m = 0; m < M; m++) { CT[m] = Math.cos(m / M * TAU); ST[m] = Math.sin(m / M * TAU); }

    const gs = { mode: 'ramp', ramp: Object.assign({}, RAMP0), Gfix: 0.4, speed: 1.5, playing: false, r: [], th: [], sz: [], div: [], gg: [], ring: null, acc: 0, last: 0 };

    function Gnow() {
      const R = gs.ramp;
      return gs.mode === 'ramp' ? R.G0 * Math.pow(R.G1 / R.G0, Math.min(1, (gs.r.length - 1) / R.N)) : gs.Gfix;
    }

    // 다음 싹이 느낄 '미는 힘'의 합: 지금 싹들이 e^G 배 밀려난 뒤, 반지름 1 원 위 M곳에서
    function field(g) {
      const e = new Float64Array(M);
      for (let i = gs.r.length - 1; i >= 0; i--) {
        const r = gs.r[i] * g;
        if (r > 40) break;
        const x = r * Math.cos(gs.th[i]), y = r * Math.sin(gs.th[i]);
        for (let m = 0; m < M; m++) {
          const dx = CT[m] - x, dy = ST[m] - y, d2 = dx * dx + dy * dy;
          e[m] += 1 / (d2 * Math.sqrt(d2));
        }
      }
      return e;
    }
    function energy(t, g) {
      const c = Math.cos(t), s = Math.sin(t);
      let e = 0;
      for (let i = gs.r.length - 1; i >= 0; i--) {
        const r = gs.r[i] * g;
        if (r > 40) break;
        const dx = c - r * Math.cos(gs.th[i]), dy = s - r * Math.sin(gs.th[i]), d2 = dx * dx + dy * dy;
        e += 1 / (d2 * Math.sqrt(d2));
      }
      return e;
    }

    function addBud() {
      const G = Gnow(), g = Math.exp(G);
      const e = field(g);
      let best = 0;
      for (let m = 1; m < M; m++) if (e[m] < e[best]) best = m;
      let a = (best - 1) / M * TAU, b = (best + 1) / M * TAU;
      for (let it = 0; it < 24; it++) {
        const c = b - (b - a) / PHI, d = a + (b - a) / PHI;
        if (energy(c, g) < energy(d, g)) b = d; else a = c;
      }
      const t = (a + b) / 2;
      for (let i = 0; i < gs.r.length; i++) gs.r[i] *= g;
      let dmin = Infinity;
      for (let i = gs.r.length - 1; i >= 0; i--) {
        if (gs.r[i] > 4) break;
        const d = Math.hypot(Math.cos(t) - gs.r[i] * Math.cos(gs.th[i]), Math.sin(t) - gs.r[i] * Math.sin(gs.th[i]));
        if (d < dmin) dmin = d;
      }
      let dv = (t - gs.th[gs.th.length - 1]) * 180 / Math.PI;
      dv = ((dv % 360) + 360) % 360;
      if (dv > 180) dv = 360 - dv;
      gs.r.push(1); gs.th.push(t); gs.sz.push(Math.min(0.45, 0.5 * dmin)); gs.div.push(dv); gs.gg.push(g);
    }

    // 싹 하나 빼기: 마지막 싹을 지우고, 그때 밀려난 만큼 되돌린다
    function removeBud() {
      if (gs.r.length <= 1) return;
      const g = gs.gg.pop();
      gs.r.pop(); gs.th.pop(); gs.sz.pop(); gs.div.pop();
      for (let i = 0; i < gs.r.length; i++) gs.r[i] /= g;
    }

    function reset() {
      gs.r = [1]; gs.th = [-Math.PI / 2]; gs.sz = [0.45]; gs.div = []; gs.gg = []; gs.acc = 0;
      gs.ring = field(Math.exp(Gnow()));
    }

    function spread(k) {
      const d = gs.div.slice(-k);
      return d.length ? Math.max(...d) - Math.min(...d) : 0;
    }
    function avgDiv(k) {
      const d = gs.div.slice(-k);
      return d.length ? d.reduce((s, x) => s + x, 0) / d.length : 0;
    }

    // 보이는 나선 수: 반지름이 화면의 55%쯤인 싹의 가장 가까운 두 싹의 번호 차
    function parastichy() {
      let ii = -1, bd = Infinity, vis = 0;
      for (let i = gs.r.length - 1; i >= 0; i--) {
        if (gs.r[i] > RV) break;
        vis++;
        const d = Math.abs(gs.r[i] - RV * 0.55);
        if (d < bd) { bd = d; ii = i; }
      }
      if (vis < 6 || ii < 0) return null;
      const ds = [];
      for (let j = gs.r.length - 1; j >= 0; j--) {
        if (gs.r[j] > RV * 3) break;
        if (j === ii) continue;
        ds.push([Math.hypot(gs.r[ii] * Math.cos(gs.th[ii]) - gs.r[j] * Math.cos(gs.th[j]),
          gs.r[ii] * Math.sin(gs.th[ii]) - gs.r[j] * Math.sin(gs.th[j])), Math.abs(j - ii)]);
      }
      ds.sort((p, q) => p[0] - q[0]);
      const out = [];
      for (const [, k] of ds) { if (out.indexOf(k) < 0) out.push(k); if (out.length === 2) break; }
      return out.sort((a, b) => a - b);
    }

    function draw() {
      const { ctx, w, h } = fitCanvas(cv);
      if (w < 20 || h < 20) return;   // 숨은 탭의 그림은 그리지 않는다
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, s = (Math.min(w, h) / 2 - 14) / RV;

      // 생장점
      ctx.fillStyle = 'rgba(140,233,154,.07)';
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.92, 0, TAU); ctx.fill();

      // 가장자리 띠: 밝을수록 빈자리(다음 싹이 느낄 힘이 작다)
      if (gs.ring) {
        let lo = Infinity, hi = -Infinity;
        const L = new Float64Array(M);
        for (let m = 0; m < M; m++) { L[m] = Math.log(gs.ring[m]); lo = Math.min(lo, L[m]); hi = Math.max(hi, L[m]); }
        const span = Math.max(1e-6, hi - lo);
        ctx.lineWidth = Math.max(5, s * 0.16);
        for (let m = 0; m < M; m += 4) {
          const q = 1 - (L[m] - lo) / span;           // 1 = 가장 빈자리
          const v = Math.pow(q, 3);
          ctx.strokeStyle = 'rgba(' + Math.round(60 + 195 * v) + ',' + Math.round(70 + 142 * v) + ',' + Math.round(110 - 51 * v) + ',' + (0.35 + 0.6 * v).toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(cx, cy, s, m / M * TAU - 0.005, (m + 4) / M * TAU + 0.005); ctx.stroke();
        }
      }

      // 싹(오래된 것부터 그려 새 싹이 위에 오게)
      let start = gs.r.length - 1;
      while (start > 0 && gs.r[start - 1] <= RV * 1.25) start--;
      for (let i = start; i < gs.r.length; i++) {
        const r = gs.r[i], x = cx + r * Math.cos(gs.th[i]) * s, y = cy + r * Math.sin(gs.th[i]) * s;
        const t = clamp(Math.log(r) / Math.log(RV), 0, 1);
        const col = [Math.round(170 - 90 * t), Math.round(245 - 85 * t), Math.round(170 - 60 * t)];
        ctx.fillStyle = 'rgb(' + col.join(',') + ')';
        ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, gs.sz[i] * r * s), 0, TAU); ctx.fill();
      }

      // 가장 최근 두 싹 사이 각도
      const n = gs.r.length;
      if (n >= 2) {
        const a1 = gs.th[n - 2], a2 = gs.th[n - 1];
        ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a2) * s, cy + Math.sin(a2) * s, gs.sz[n - 1] * s + 4, 0, TAU); ctx.stroke();
        let d = a2 - a1;
        d = ((d % TAU) + TAU) % TAU;
        if (d > Math.PI) d -= TAU;
        ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.55, a1, a1 + d, d < 0); ctx.stroke();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = 'rgba(255,212,59,.6)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a1) * s * gs.r[n - 2], cy + Math.sin(a1) * s * gs.r[n - 2]);
        ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a2) * s, cy + Math.sin(a2) * s);
        ctx.stroke();
        ctx.setLineDash([]);
        label(ctx, gs.div[gs.div.length - 1].toFixed(1) + '°', cx, cy + 5,
          { size: clamp(s * 0.22, 12, 18), weight: 800, color: '#ffd43b', align: 'center', baseline: 'middle' });
      } else {
        label(ctx, '생장점', cx, cy, { size: 13, weight: 700, color: 'rgba(233,236,245,.7)', align: 'center', baseline: 'middle' });
      }
    }

    function drawGraph() {
      const { ctx, w, h } = fitCanvas(gcv);
      if (w < 20 || h < 20) return;
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, w, h);
      const L = 34, Rm = 8, T = 10, B = 20;
      const xmax = Math.max(RAMP0.N + 50, gs.div.length);
      const X = k => L + (w - L - Rm) * k / xmax, Y = v => T + (h - T - B) * (185 - v) / (185 - 85);
      [[180, '180°', 'rgba(233,236,245,.55)'], [GOLD, '137.5°', '#ffd43b'], [100, '100°', 'rgba(233,236,245,.35)']].forEach(([v, t, c]) => {
        ctx.strokeStyle = c; ctx.lineWidth = 1;
        ctx.setLineDash(v === GOLD ? [] : [3, 4]);
        ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - Rm, Y(v)); ctx.stroke();
        label(ctx, t, L - 4, Y(v), { size: 10, color: c, align: 'right', baseline: 'middle' });
      });
      ctx.setLineDash([]);
      ctx.fillStyle = '#8ce99a';
      for (let k = 0; k < gs.div.length; k++) {
        const v = clamp(gs.div[k], 85, 185);
        ctx.fillRect(X(k) - 1, Y(v) - 1, 2.2, 2.2);
      }
      label(ctx, '싹 번호 →', w - Rm, h - 5, { size: 10, color: 'rgba(233,236,245,.5)', align: 'right' });
    }

    function setStatus() {
      const n = gs.div.length, a = avgDiv(5);
      let msg;
      if (n === 0) msg = '▶ 키우기를 눌러 보세요. 가운데 둥근 곳이 생장점이고, 둘레의 <strong>밝은 곳</strong>이 다음 싹이 생길 가장 빈자리예요.';
      else if (gs.r.length >= MAXK) msg = '다 자랐어요. <b>⏮ 처음</b>을 눌러 다시 키워 보세요.';
      else if (a > 175) msg = '새 싹이 바로 앞 싹의 <strong>반대쪽(180°)</strong>에 번갈아 생겨요.';
      else if (n > 40 && spread(10) > 8) msg = '각도가 한 값에 <strong>자리 잡지 못하고 흔들려요</strong>. 처음부터 G가 아주 작거나 G가 갑자기 바뀌면 이렇게 되기도 해요(이 모형의 계산).';
      else if (n > 40 && a >= 135.5 && a <= 141.5) msg = '싹 사이 각도가 <strong>137.5°(황금각) 근처</strong>에 모였어요. 137.5°라는 숫자는 어디에도 넣지 않았어요!';
      else if (n > 40 && a >= 95 && a <= 106) msg = '137.5°가 아니라 <strong>100°쯤</strong>에 자리 잡았어요. 처음부터 G가 작으면 다른 길로 가기도 해요.';
      else if (n > 40) msg = '싹 사이 각도가 <strong>' + a.toFixed(1) + '°쯤</strong>에 있어요.';
      else msg = '각도가 아직 자리를 잡는 중이에요. 새 싹이 앞선 여러 싹을 한꺼번에 피해야 해요.';
      if (!gs.playing && n > 0 && gs.r.length < MAXK) msg = '<strong>잠깐 멈췄어요.</strong> ' + msg;
      status.innerHTML = msg;
    }

    function updateUI() {
      const G = Gnow();
      gOut.textContent = G.toFixed(2);
      if (gs.mode === 'ramp') gSlider.value = G;
      modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gmode === gs.mode)));
      speedBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.gspeed) === gs.speed)));
      gPresets.forEach(b => b.setAttribute('aria-pressed', String(gs.mode === 'fix' && Math.abs(parseFloat(b.dataset.gset) - gs.Gfix) < 1e-9)));
      playBtn.textContent = gs.playing ? '⏸ 잠깐 멈춤' : gs.r.length > 1 && gs.r.length < MAXK ? '▶ 이어서' : '▶ 키우기';
      backBtn.disabled = gs.r.length <= 1;
      fwdBtn.disabled = gs.r.length >= MAXK;
      const par = parastichy();
      const n = gs.div.length;
      readout.innerHTML =
        '싹 사이 각도 <b>' + (n ? avgDiv(5).toFixed(1) + '°' : '—') + '</b> <span style="color:var(--ink-3)">(최근 5개 평균)</span><br>' +
        '밀려나는 정도 G = <b>' + G.toFixed(2) + '</b> <span style="color:var(--ink-3)">(싹 하나마다 ' + Math.exp(G).toFixed(2) + '배' +
          (gs.mode === 'ramp' ? ' · 점점 작게: ' + gs.ramp.G0 + ' → ' + gs.ramp.G1 + ', 싹 ' + gs.ramp.N + '개 동안' : '') + ')</span><br>' +
        '보이는 나선 수 ' + (par ? '<b>' + par[0] + '</b>개와 <b>' + par[1] + '</b>개' +
          (isFib(par[0]) && isFib(par[1]) ? ' <span class="good">피보나치 수</span>' : '') : '—') + '<br>' +
        '<span style="color:var(--ink-3)">생긴 싹 ' + gs.r.length + '개</span>';
      setStatus();
    }

    function render() { draw(); drawGraph(); updateUI(); }

    function loop(ts) {
      if (!gs.playing) return;
      const dt = Math.min(0.1, (ts - gs.last) / 1000);
      gs.last = ts;
      gs.acc += dt * gs.speed * Math.max(1, gs.r.length / RAMP_N);
      let added = 0;
      const t0 = performance.now();
      while (gs.acc >= 1 && added < 60 && performance.now() - t0 < 14) {
        addBud(); gs.acc -= 1; added++;
        if (gs.r.length >= MAXK) { gs.playing = false; break; }
      }
      if (added) { gs.ring = field(Math.exp(Gnow())); render(); }
      if (gs.playing) requestAnimationFrame(loop); else updateUI();
    }

    function play() {
      if (gs.playing) return;
      if (gs.r.length >= MAXK) reset();
      gs.playing = true; gs.last = performance.now(); gs.acc = 1;
      updateUI();
      requestAnimationFrame(loop);
    }
    function pause() { gs.playing = false; updateUI(); }

    function step(d) {
      if (gs.playing) gs.playing = false;
      if (d > 0) { if (gs.r.length < MAXK) addBud(); } else removeBud();
      gs.ring = field(Math.exp(Gnow()));
      render();
    }
    // G를 직접 정하면 '정해 두기'로 바뀌고, 지금까지 자란 싹은 그대로 두고 그때부터 그 값으로 자란다
    function setG(v) {
      gs.Gfix = v; gs.mode = 'fix'; gSlider.value = v;
      gs.ring = field(Math.exp(Gnow()));
      render();
    }

    playBtn.addEventListener('click', () => (gs.playing ? pause() : play()));
    resetBtn.addEventListener('click', () => { reset(); render(); });
    backBtn.addEventListener('click', () => step(-1));
    fwdBtn.addEventListener('click', () => step(1));
    gPresets.forEach(b => b.addEventListener('click', () => setG(parseFloat(b.dataset.gset))));
    // '모형 읽기 3' 표의 줄: 그 조건으로 처음부터 키운다
    $$('[data-gscn]').forEach(tr => tr.addEventListener('click', () => {
      const p = tr.dataset.gscn.split(',');
      if (p[0] === 'ramp') { gs.mode = 'ramp'; gs.ramp = { G0: parseFloat(p[1]), G1: parseFloat(p[2]), N: parseInt(p[3], 10) }; }
      else { gs.mode = 'fix'; gs.Gfix = parseFloat(p[1]); gSlider.value = p[1]; }
      reset(); render();
      if (window.Exhibit) window.Exhibit.go('sim-grow');
      play();
    }));
    modeBtns.forEach(b => b.addEventListener('click', () => {
      gs.mode = b.dataset.gmode;
      if (gs.mode === 'ramp') gs.ramp = Object.assign({}, RAMP0);
      if (gs.mode === 'fix') gs.Gfix = parseFloat(gSlider.value);
      reset(); render();
    }));
    gSlider.addEventListener('input', () => setG(parseFloat(gSlider.value)));
    speedBtns.forEach(b => b.addEventListener('click', () => { gs.speed = Number(b.dataset.gspeed); updateUI(); }));
    document.addEventListener('visibilitychange', () => { if (document.hidden && gs.playing) pause(); });

    reset(); render();
    return { draw: render, pause: () => { if (gs.playing) pause(); } };
  })();

  /* ═════════════════ 크기 바뀔 때 다시 그리기 ═════════════════ */
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { Intro.draw(); Sun.draw(); Ladder.draw(); ZoneFig.draw(); SqrtFig.draw(); Grow.draw(); }, 120);
  });
  // 전시 탭을 바꾸면: 안 보이는 탭의 움직임은 멈추고, 새로 보이는 그림은 크기에 맞춰 다시 그린다
  window.addEventListener('exhibit:show', e => {
    const id = e.detail && e.detail.id;
    if (id !== 'try-angle') Sun.stop();
    if (id !== 'try-grow') Grow.pause();
    requestAnimationFrame(() => {
      if (id === 'intro') Intro.draw();
      else if (id === 'try-angle') Sun.draw();
      else if (id === 'math') { Ladder.draw(); ZoneFig.draw(); SqrtFig.draw(); }
      else if (id === 'try-grow') Grow.draw();
    });
  });
  Intro.draw(); Ladder.draw(); ZoneFig.draw(); SqrtFig.draw();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Intro.draw(); Sun.draw(); Ladder.draw(); ZoneFig.draw(); SqrtFig.draw(); Grow.draw(); });
})();
