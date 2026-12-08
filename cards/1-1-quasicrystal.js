/*
  1-1 준결정 시뮬레이터
  ① 한 줄 결정: 정사각 격자를 기울어진 띠로 잘라 직선 위로 떨어뜨린다(자르고 투영하기).
  ② 평면 결정: 드브라위 다중 격자. 방향 180°·j/N 인 평행선 묶음 N개, 교점마다 마름모 하나.
  ③ 준결정 키우기: 씨앗에 마름모 조각을 무작위로 붙이되 꼭짓점 규칙으로 거른다(아무렇게나 / 규칙만 / 한 가지뿐인 자리부터).
  ④ 원자로 만들기: 원자 500개의 분자 동역학. 두 원자 사이 에너지의 우물 모양에 따라 육각형·정사각형 결정 또는 10겹 준결정이 저절로 생긴다.
  설계 문서: 설계/1-1 준결정.md (공개 안 됨)
*/
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const PHI = (1 + Math.sqrt(5)) / 2;
  const SCREEN = '#0b1020';
  const FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const COL_L = '#ffa94d';   // 긴 간격
  const COL_S = '#74c0fc';   // 짧은 간격
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function fitCanvas(cv) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }

  function label(ctx, str, x, y, o) {
    o = o || {};
    ctx.font = (o.weight || 600) + ' ' + (o.size || 12) + 'px ' + FONT;
    ctx.fillStyle = o.color || 'rgba(233,236,245,.8)';
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.baseline || 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function seeded(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  function gcd(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }

  /* ═════════════════ ① 한 줄 결정 ═════════════════ */
  const Line = (function () {
    const cv = $('#line-canvas'), cv2 = $('#chain-canvas');
    const slider = $('#slope'), out = $('#slope-out'), status = $('#line-status');
    const presetBox = $('#slope-presets'), readout = $('#line-readout');
    const arrowBtn = $('#line-arrow-btn'), countBtn = $('#line-count-btn');
    const playBtn = $('#line-play'), restartBtn = $('#line-restart');
    const speedBtns = $$('#line-speed [data-speed]'), walkOut = $('#walk-readout');
    const STEPS = 300;              // 아래 띠에 보이는 칸 수
    const MAX_P = STEPS / 4;        // 처음 화면: 4번 이상 되풀이돼야 '되풀이'로 본다
    const KEEP = 512;               // 이어 그리기에서 기억해 두는 최근 칸 수
    const BINS = 480;               // 높이 막대를 나눈 칸 수
    const MAX_N = 1e7;              // 이어 그리기를 멈추는 칸 수(계산 정밀도 때문)
    const fmt = n => n.toLocaleString('ko-KR');

    const presets = [
      { label: '1/2', v: 1 / 2 },
      { label: '2/3', v: 2 / 3 },
      { label: '3/5', v: 3 / 5 },
      { label: '5/8', v: 5 / 8 },
      { label: '8/13', v: 8 / 13 },
      { label: '0.618… (황금비)', short: '0.618…', v: 1 / PHI },
      { label: '0.414… (√2−1)', short: '0.414…', v: Math.SQRT2 - 1 }
    ];

    const st = { m: 0.5, preset: presets[0], arrow: false, count: false, speed: 5, playing: false };
    let wk = null;    // 이어 그리기 상태(null이면 처음 화면)
    let cam = null;   // 이어 그리기 화면이 보고 있는 곳

    presets.forEach(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p.label;
      b.addEventListener('click', () => { slider.value = p.v.toFixed(3); setSlope(p.v, p); });
      p.el = b;
      presetBox.appendChild(b);
    });
    slider.addEventListener('input', () => setSlope(parseFloat(slider.value), null));

    function setSlope(m, preset) {
      st.m = m; st.preset = preset;
      // 이어 그리는 중이면 새 기울기로 처음부터 다시, 멈춰 있었으면 처음 화면으로
      if (wk) { wk = st.playing ? newWalker(m) : null; cam = null; }
      draw();
    }

    arrowBtn.addEventListener('click', () => { st.arrow = !st.arrow; draw(); });
    countBtn.addEventListener('click', () => { st.count = !st.count; draw(); });

    /* ── 계산 ── */
    function geom(m) {
      const th = Math.atan(m), s = Math.sin(th), c = Math.cos(th), w = s + c;
      const C = -0.37 * w;          // 띠의 아래 경계(경계에 격자점이 딱 걸리지 않게 고른 값)
      return { m, s, c, w, C, y0: Math.ceil(C / c) };
    }

    // 처음 화면: 띠 안의 격자점을 따라 300칸 걷는다(가로 = L, 세로 = S)
    function build(m) {
      const g = geom(m);
      let x = 0, y = g.y0;
      const pts = [[x, y]], steps = [];
      for (let i = 0; i < STEPS; i++) {
        if (-g.s * x + g.c * y >= g.C + g.s) { x++; steps.push(0); } else { y++; steps.push(1); }
        pts.push([x, y]);
      }
      return Object.assign(g, { pts, steps });
    }

    function smallestPeriod(a, maxP) {
      for (let P = 1; P <= maxP; P++) {
        let ok = true;
        for (let i = 0; i + P < a.length; i++) if (a[i] !== a[i + P]) { ok = false; break; }
        if (ok) return P;
      }
      return 0;
    }

    // 이어 그리기: 한 칸씩 끝없이 걷는다. 점의 '띠 안 높이' h가 다음 걸음을 정한다.
    function newWalker(m) {
      const g = geom(m);
      const w = Object.assign(g, {
        x: 0, y: g.y0, n: 0, nL: 0, acc: 0,
        best: Infinity, rec: [], recD: 0, period: 0,
        px: new Float64Array(KEEP), py: new Float64Array(KEEP), ps: new Int8Array(KEEP),
        bins: new Uint32Array(BINS)
      });
      w.h0 = w.h = g.c * g.y0 - g.C;
      w.py[0] = g.y0;
      w.bins[binOf(w, w.h)]++;
      return w;
    }
    const binOf = (w, h) => clamp(Math.floor(h / w.w * BINS), 0, BINS - 1);

    function stepWalker(w) {
      let k;
      if (-w.s * w.x + w.c * w.y >= w.C + w.s) { w.x++; w.nL++; k = 0; } else { w.y++; k = 1; }
      w.n++;
      const r = w.n % KEEP;
      w.px[r] = w.x; w.py[r] = w.y; w.ps[r] = k;
      w.h = w.c * w.y - w.s * w.x - w.C;
      w.bins[binOf(w, w.h)]++;
      if (!w.period) {
        const d = Math.abs(w.h - w.h0);
        if (d < 1e-9) w.period = w.n;                         // 처음 높이로 딱 돌아왔다 → 여기서부터 되풀이
        else if (d < w.best - 1e-12) { w.best = d; w.rec.push(w.n); w.recD = d; }
      }
    }

    // 최근 count칸(점 count+1개, 걸음 count개)
    function recent(w, count) {
      const k = Math.min(count, w.n, KEEP - 1), first = w.n - k;
      const pts = [], steps = [];
      for (let i = first; i <= w.n; i++) {
        const r = i % KEEP;
        pts.push([w.px[r], w.py[r]]);
        if (i > first) steps.push(w.ps[r]);
      }
      return { pts, steps, first };
    }
    const pointAt = (w, i) => [w.px[i % KEEP], w.py[i % KEEP]];

    /* ── 그리기 ── */
    function layout(W, H) {
      const u = Math.max(Math.min(W / 21.5, H / 12.6), Math.min(20, W / 12));   // 좁은 화면에서도 점이 너무 작지 않게
      const ox = u * 0.9, oy = H - u * 0.9;
      return { u, ox, oy, X: (W - ox) / u, Y: oy / u };
    }

    // 지금 점이 화면 오른쪽 60% 자리에 오고, 띠가 화면 가운데를 지나게
    function camTarget(w, L) {
      const kc = w.C + w.w / 2;
      const ax = w.x - 0.6 * L.X;
      return [ax, (kc + w.s * (ax + L.X / 2)) / w.c - L.Y / 2];
    }

    function drawLattice(g, pts, steps, opt) {
      const { ctx, w: W, h: H } = fitCanvas(cv);
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, W, H);
      const L = layout(W, H), u = L.u;
      const ax = opt.ax || 0, ay = opt.ay || 0;
      const S = (x, y) => [L.ox + (x - ax) * u, L.oy - (y - ay) * u];
      const vis = (x, y) => x - ax >= -1 && x - ax <= L.X + 0.6 && y - ay >= -1 && y - ay <= L.Y + 0.6;

      // 격자점
      ctx.fillStyle = 'rgba(233,236,245,.2)';
      const r0 = Math.max(1.3, u * 0.05);
      for (let i = Math.ceil(ax - 1); i <= ax + L.X + 1; i++) {
        for (let j = Math.ceil(ay - 1); j <= ay + L.Y + 1; j++) {
          const [px, py] = S(i, j);
          ctx.beginPath(); ctx.arc(px, py, r0, 0, TAU); ctx.fill();
        }
      }

      // 띠: -s·x + c·y 가 [C, C+w) 인 곳
      const yAt = (x, k) => (k + g.s * x) / g.c;
      const xa = ax - 1, xb = ax + L.X + 1;
      ctx.beginPath();
      ctx.moveTo(...S(xa, yAt(xa, g.C)));
      ctx.lineTo(...S(xb, yAt(xb, g.C)));
      ctx.lineTo(...S(xb, yAt(xb, g.C + g.w)));
      ctx.lineTo(...S(xa, yAt(xa, g.C + g.w)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,212,59,.08)';
      ctx.fill();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(255,212,59,.4)';
      ctx.lineWidth = 1;
      for (const k of [g.C, g.C + g.w]) {
        ctx.beginPath(); ctx.moveTo(...S(xa, yAt(xa, k))); ctx.lineTo(...S(xb, yAt(xb, k))); ctx.stroke();
      }
      ctx.setLineDash([]);

      // 원자를 떨어뜨릴 직선(띠 가운데)
      const kc = g.C + g.w / 2;
      ctx.strokeStyle = 'rgba(233,236,245,.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(...S(xa, yAt(xa, kc))); ctx.lineTo(...S(xb, yAt(xb, kc))); ctx.stroke();

      const foot = ([x, y]) => {
        const t = -g.s * x + g.c * y - kc;
        return [x + t * g.s, y - t * g.c];
      };
      const segVis = i => vis(...pts[i]) || vis(...pts[i + 1]);

      // 떨어뜨리는 선
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = 'rgba(233,236,245,.35)';
      ctx.lineWidth = 1;
      for (const p of pts) {
        if (!vis(...p)) continue;
        ctx.beginPath(); ctx.moveTo(...S(...p)); ctx.lineTo(...S(...foot(p))); ctx.stroke();
      }
      ctx.setLineDash([]);

      // 직선 위 원자 사이 간격(색)
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(4, u * 0.16);
      for (let i = 0; i < steps.length; i++) {
        if (!segVis(i)) continue;
        ctx.strokeStyle = steps[i] === 0 ? COL_L : COL_S;
        ctx.beginPath(); ctx.moveTo(...S(...foot(pts[i]))); ctx.lineTo(...S(...foot(pts[i + 1]))); ctx.stroke();
      }

      // 계단(격자 위의 길)
      ctx.lineWidth = Math.max(2, u * 0.08);
      ctx.lineCap = 'round';
      for (let i = 0; i < steps.length; i++) {
        if (!segVis(i)) continue;
        ctx.strokeStyle = steps[i] === 0 ? 'rgba(255,169,77,.75)' : 'rgba(116,192,252,.75)';
        ctx.beginPath(); ctx.moveTo(...S(...pts[i])); ctx.lineTo(...S(...pts[i + 1])); ctx.stroke();
      }

      // 띠 안의 격자점과 직선 위 원자
      for (const p of pts) {
        if (!vis(...p)) continue;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(...S(...p), Math.max(3, u * 0.12), 0, TAU); ctx.fill();
        ctx.fillStyle = '#e9ecf5';
        ctx.beginPath(); ctx.arc(...S(...foot(p)), Math.max(2.5, u * 0.09), 0, TAU); ctx.fill();
      }

      // 이어 그리기: 지금 점과, 그 점의 띠 안 높이
      if (opt.walker) {
        const p = pts[pts.length - 1], h = -g.s * p[0] + g.c * p[1] - g.C;
        const f = [p[0] + g.s * h, p[1] - g.c * h];
        ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(...S(...p)); ctx.lineTo(...S(...f)); ctx.stroke();
        ctx.beginPath(); ctx.arc(...S(...p), Math.max(7, u * 0.26), 0, TAU); ctx.stroke();
      }

      // 똑같아지는 화살표
      if (opt.arrow) {
        const { a, b } = opt.arrow, nx = b[0] - a[0], ny = b[1] - a[1];
        if (vis(...a) && vis(...b)) {
          arrow(ctx, S(...a), S(...b), '#ffd43b', Math.max(2.5, u * 0.09));
          const [mx, my] = S((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          pill(ctx, '가로 ' + nx + ', 세로 ' + ny, mx + 14, my + 26);
        } else {
          label(ctx, '화살표(가로 ' + nx + ', 세로 ' + ny + ')가 화면보다 길어요', 12, 22, { color: '#ffd43b', weight: 700, size: 13 });
        }
      } else if (opt.arrowMsg) {
        label(ctx, opt.arrowMsg, 12, 22, { color: '#ffd43b', weight: 700, size: 13 });
      }

      if (opt.walker) drawBar(ctx, W, H, opt.walker);
      else label(ctx, '정사각형 격자', W - 10, 20, { align: 'right', size: 12, color: 'rgba(233,236,245,.5)' });
    }

    // 오른쪽 막대: 점이 놓였던 '띠 안 높이'를 모두 쌓아 보여 준다
    function drawBar(ctx, W, H, w) {
      const bw = 20, bx = W - bw - 14, top = 44, bot = H - 18, span = bot - top;
      ctx.fillStyle = 'rgba(11,16,32,.9)';
      ctx.strokeStyle = 'rgba(255,255,255,.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const px0 = bx - 44, pw = W - px0 - 4;
      if (ctx.roundRect) ctx.roundRect(px0, 6, pw, H - 12, 10); else ctx.rect(px0, 6, pw, H - 12);
      ctx.fill(); ctx.stroke();
      label(ctx, '띠 안', px0 + pw / 2, 22, { align: 'center', size: 11.5, weight: 700, color: 'rgba(233,236,245,.75)' });
      label(ctx, '높이', px0 + pw / 2, 36, { align: 'center', size: 11.5, weight: 700, color: 'rgba(233,236,245,.75)' });
      ctx.fillStyle = 'rgba(255,212,59,.1)';
      ctx.fillRect(bx, top, bw, span);
      ctx.strokeStyle = 'rgba(255,212,59,.45)';
      ctx.strokeRect(bx + 0.5, top + 0.5, bw - 1, span - 1);
      // 지금까지 놓였던 높이
      ctx.fillStyle = 'rgba(150,205,255,.95)';
      const hh = span / BINS;
      for (let b = 0; b < BINS; b++) if (w.bins[b]) ctx.fillRect(bx, bot - (b + 1) * hh, bw, Math.max(2, hh));
      // 처음 높이(노란 선)
      const y0 = bot - w.h0 / w.w * span;
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(bx - 6, y0 - 1.5, bw + 12, 3);
      label(ctx, '처음', bx - 9, y0 + 4, { align: 'right', size: 11, weight: 800, color: '#ffd43b' });
      // 지금 높이(흰 세모)
      const yh = bot - w.h / w.w * span;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(bx + bw + 2, yh); ctx.lineTo(bx + bw + 9, yh - 5); ctx.lineTo(bx + bw + 9, yh + 5); ctx.closePath(); ctx.fill();
    }

    // 어두운 바탕을 깐 글씨(선 위에 올라가도 읽히게)
    function pill(ctx, str, x, y) {
      ctx.font = '800 14px ' + FONT;
      const tw = ctx.measureText(str).width;
      ctx.fillStyle = 'rgba(11,16,32,.88)';
      ctx.strokeStyle = 'rgba(255,212,59,.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - 8, y - 16, tw + 16, 24, 12); else ctx.rect(x - 8, y - 16, tw + 16, 24);
      ctx.fill(); ctx.stroke();
      label(ctx, str, x, y, { color: '#ffd43b', weight: 800, size: 14 });
    }

    function arrow(ctx, [x1, y1], [x2, y2], col, lw) {
      const a = Math.atan2(y2 - y1, x2 - x1), hl = lw * 4.5;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * hl * 0.8, y2 - Math.sin(a) * hl * 0.8); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - Math.cos(a - 0.4) * hl, y2 - Math.sin(a - 0.4) * hl);
      ctx.lineTo(x2 - Math.cos(a + 0.4) * hl, y2 - Math.sin(a + 0.4) * hl);
      ctx.closePath(); ctx.fill();
    }

    // steps: 오래된 것 → 새 것, idx0: steps[0]이 몇 번째 칸인지(1부터)
    function drawChain(g, steps, idx0, P, opt) {
      const { ctx, w: W, h: H } = fitCanvas(cv2);
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, W, H);
      const pad = 14;
      const band = gi => P && Math.floor((gi - 1) / P) % 2 === 0;   // 되풀이 덩어리마다 번갈아 바탕

      // 윗줄: 원자 줄(크게). 처음 화면은 맨 앞부터, 이어 그리기는 가장 최근 것까지
      const U = clamp(W / 16, 22, 54), y1 = 44, room = W - 2 * pad - 12;
      const len = k => (k === 0 ? g.c : g.s) * U;
      let a0 = 0, a1 = 0, used = 0;
      if (opt.newest) {
        a1 = steps.length; a0 = a1;
        while (a0 > 0 && used + len(steps[a0 - 1]) <= room) { used += len(steps[a0 - 1]); a0--; }
      } else {
        while (a1 < steps.length && used + len(steps[a1]) <= room) { used += len(steps[a1]); a1++; }
      }
      const atoms = [pad + 6];
      for (let k = a0; k < a1; k++) atoms.push(atoms[atoms.length - 1] + len(steps[k]));
      for (let k = a0; k < a1; k++) {
        if (!band(idx0 + k)) continue;
        ctx.fillStyle = 'rgba(255,212,59,.13)';
        ctx.fillRect(atoms[k - a0], y1 - 18, atoms[k - a0 + 1] - atoms[k - a0], 46);
      }
      if (opt.newest) {
        if (a1 > a0) label(ctx, fmt(idx0 + a0) + '~' + fmt(idx0 + a1 - 1) + '칸째', pad, 13, { size: 11.5, weight: 700, color: 'rgba(233,236,245,.6)' });
        if (P) label(ctx, '한 덩어리 ' + fmt(P) + '칸', W - pad, 13, { align: 'right', color: '#ffd43b', weight: 800, size: 12 });
      } else if (P) {
        if (P <= a1) {
          ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2;
          const xa = atoms[0], xb = atoms[P];
          ctx.beginPath(); ctx.moveTo(xa, 22); ctx.lineTo(xb, 22); ctx.moveTo(xa, 18); ctx.lineTo(xa, 26); ctx.moveTo(xb, 18); ctx.lineTo(xb, 26); ctx.stroke();
          label(ctx, '한 덩어리 ' + P + '칸', xa, 13, { color: '#ffd43b', weight: 800, size: 12 });
        } else {
          label(ctx, '한 덩어리 ' + P + '칸(아래 띠에서 보세요)', pad, 13, { color: '#ffd43b', weight: 800, size: 12 });
        }
      }
      ctx.lineWidth = 5;
      ctx.lineCap = 'butt';
      for (let k = a0; k < a1; k++) {
        const col = steps[k] === 0 ? COL_L : COL_S, xa = atoms[k - a0], xb = atoms[k - a0 + 1];
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(xa, y1); ctx.lineTo(xb, y1); ctx.stroke();
        label(ctx, steps[k] === 0 ? 'L' : 'S', (xa + xb) / 2, y1 + 22, { align: 'center', size: 11.5, weight: 800, color: col });
      }
      atoms.forEach((ax, i) => {
        const g2 = ctx.createRadialGradient(ax - 2, y1 - 2, 1, ax, y1, 7);
        g2.addColorStop(0, '#ffffff'); g2.addColorStop(1, '#8d97b5');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(ax, y1, 6, 0, TAU); ctx.fill();
        if (opt.newest && i === atoms.length - 1) {
          ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(ax, y1, 10, 0, TAU); ctx.stroke();
        }
      });

      // 아랫줄: 300칸 띠
      const by = H - 58, bh = 28, bw = (W - 2 * pad) / STEPS;
      for (let k = 0; k < steps.length; k++) {
        if (!band(idx0 + k)) continue;
        ctx.fillStyle = 'rgba(255,212,59,.13)';
        ctx.fillRect(pad + k * bw, by - 4, bw + 0.3, bh + 8);
      }
      for (let k = 0; k < steps.length; k++) {
        ctx.fillStyle = steps[k] === 0 ? COL_L : COL_S;
        ctx.fillRect(pad + k * bw, by, Math.max(0.8, bw - 0.25), bh);
      }
      label(ctx, opt.caption, pad, H - 12, { size: 11.5, color: 'rgba(233,236,245,.55)' });
      label(ctx, 'L 긴 간격', W - pad - 70, H - 12, { size: 11.5, weight: 800, color: COL_L, align: 'right' });
      label(ctx, 'S 짧은 간격', W - pad, H - 12, { size: 11.5, weight: 800, color: COL_S, align: 'right' });
    }

    function drawStatic() {
      const d = build(st.m);
      const P = smallestPeriod(d.steps, MAX_P);
      const nL = d.steps.filter(v => v === 0).length, nS = STEPS - nL;
      if (P) {
        let a = 0;
        for (let i = 0; i < P; i++) if (d.steps[i] === 0) a++;
        status.innerHTML = '<strong>' + P + '칸마다</strong> 똑같은 줄이 되풀이돼요. (긴 간격 ' + a + '개 + 짧은 간격 ' + (P - a) + '개)';
      } else {
        status.innerHTML = '처음 ' + STEPS + '칸 안에서는 <strong>되풀이되는 덩어리를 찾지 못했어요.</strong> 끝까지 그럴까요? \'이어 그리기\'로 확인해 보세요.';
      }
      readout.hidden = !st.count;
      if (st.count) readout.innerHTML = '처음 ' + STEPS + '칸 안에서<br>긴 간격 L <b>' + nL + '</b>개 · 짧은 간격 S <b>' + nS + '</b>개<br>L ÷ S = <b>' + (nL / nS).toFixed(3) + '</b>';
      walkOut.hidden = true;
      drawLattice(d, d.pts, d.steps, {
        arrow: st.arrow && P ? { a: d.pts[0], b: d.pts[P] } : null,
        arrowMsg: st.arrow && !P ? '처음과 똑같아지는 화살표를 찾지 못했어요' : ''
      });
      drawChain(d, d.steps, 1, P, { caption: '처음부터 ' + STEPS + '칸' });
    }

    function drawWalk() {
      const w = wk, P = w.period;
      const L = layout(cv.clientWidth, cv.clientHeight);
      const [tx, ty] = camTarget(w, L);
      if (!cam || !st.playing || st.speed > 10 || Math.abs(cam[0] - tx) > L.X / 2) cam = [tx, ty];
      const near = recent(w, 90), far = recent(w, STEPS);

      if (P) status.innerHTML = '<strong>' + fmt(P) + '칸째에 처음 높이로 딱 돌아왔어요.</strong> 그 뒤로는 ' + fmt(P) + '칸마다 똑같은 줄이 되풀이돼요.';
      else status.innerHTML = '<strong>' + fmt(w.n) + '칸째</strong>까지 그렸어요. 아직 처음 높이로 딱 돌아온 적이 없어요.';
      if (w.n >= MAX_N) status.innerHTML += ' (1천만 칸에서 멈췄어요.)';

      readout.hidden = !st.count;
      if (st.count) readout.innerHTML = '지금까지 ' + fmt(w.n) + '칸 중<br>긴 간격 L <b>' + fmt(w.nL) + '</b>개 · 짧은 간격 S <b>' + fmt(w.n - w.nL) + '</b>개<br>L ÷ S = <b>' + (w.n > w.nL ? (w.nL / (w.n - w.nL)).toFixed(4) : '–') + '</b>';

      const recs = w.rec.slice(-10).map(fmt);
      walkOut.hidden = false;
      walkOut.innerHTML =
        '점이 놓인 띠 안 높이: <b>' + fmt(P ? P : w.n + 1) + '</b>군데' +
        (P ? ' <span class="good">(더 늘지 않아요)</span>' : ' (칸마다 하나씩 늘어요)') +
        '<br>처음 높이에 가장 가까이 돌아온 칸:<br><b>' + (w.rec.length > 10 ? '…, ' : '') + recs.join(', ') +
        (P ? (recs.length ? ', ' : '') + '<span class="good">' + fmt(P) + '(딱 맞음)</span>' : '') + '</b>' +
        (!P && w.rec.length ? '<br>그때 어긋난 높이: ' + w.recD.toPrecision(2) : '');

      let arrowOpt = null, arrowMsg = '';
      if (st.arrow) {
        if (P && P < KEEP && P <= w.n) {
          arrowOpt = { a: pointAt(w, w.n - P), b: pointAt(w, w.n) };
        } else if (P) {
          const dx = Math.round(P / (1 + w.m));
          arrowMsg = '화살표(가로 ' + fmt(dx) + ', 세로 ' + fmt(P - dx) + ')가 화면보다 길어요';
        } else arrowMsg = '처음과 똑같아지는 화살표를 아직 찾지 못했어요';
      }
      drawLattice(w, near.pts, near.steps, { ax: cam[0], ay: cam[1], walker: w, arrow: arrowOpt, arrowMsg });
      drawChain(w, far.steps, far.first + 1, P, {
        newest: true,
        caption: '최근 ' + fmt(far.steps.length) + '칸 (지금 ' + fmt(w.n) + '칸째)'
      });
    }

    function draw() {
      out.textContent = st.preset ? (st.preset.short || st.preset.label) : st.m.toFixed(3);
      presets.forEach(p => p.el.setAttribute('aria-pressed', String(st.preset === p)));
      arrowBtn.setAttribute('aria-pressed', String(st.arrow));
      countBtn.setAttribute('aria-pressed', String(st.count));
      playBtn.setAttribute('aria-pressed', String(st.playing));
      playBtn.textContent = st.playing ? '❚❚ 멈추기' : (wk ? '▶ 계속 그리기' : '▶ 이어 그리기');
      restartBtn.disabled = !wk;
      speedBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === st.speed)));
      if (wk) drawWalk(); else drawStatic();
    }

    /* ── 이어 그리기 움직임 ── */
    let raf = 0, lastTs = 0;
    function loop(ts) {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
      lastTs = ts;
      wk.acc += dt * st.speed;
      const k = Math.min(Math.floor(wk.acc), 5000, MAX_N - wk.n);
      wk.acc -= Math.floor(wk.acc);
      for (let i = 0; i < k; i++) stepWalker(wk);
      // 천천히 그릴 때는 화면이 부드럽게 따라간다
      if (cam && st.speed <= 10) {
        const L = layout(cv.clientWidth, cv.clientHeight), [tx, ty] = camTarget(wk, L), f = 1 - Math.exp(-dt * 7);
        cam = [cam[0] + (tx - cam[0]) * f, cam[1] + (ty - cam[1]) * f];
      }
      if (wk.n >= MAX_N) { pause(); return; }
      draw();
      raf = requestAnimationFrame(loop);
    }
    function play() {
      if (!wk) { wk = newWalker(st.m); cam = null; }
      st.playing = true;
      lastTs = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
      draw();
    }
    function pause() {
      st.playing = false;
      cancelAnimationFrame(raf); raf = 0;
      draw();
    }
    playBtn.addEventListener('click', () => (st.playing ? pause() : play()));
    restartBtn.addEventListener('click', () => { st.playing = false; cancelAnimationFrame(raf); raf = 0; wk = null; cam = null; draw(); });
    speedBtns.forEach(b => b.addEventListener('click', () => { st.speed = Number(b.dataset.speed); draw(); }));

    return { draw, hide: () => { if (st.playing) pause(); } };
  })();

  /* ═════════════════ ② 평면 결정 ═════════════════ */
  const Plane = (function () {
    const cv = $('#plane-canvas');
    const nSlider = $('#n-slider'), nOut = $('#n-out');
    const phSlider = $('#phason'), phPlay = $('#phason-play'), phZero = $('#phason-zero'), phNote = $('#phason-note');
    const status = $('#plane-status');
    const modeBtns = $$('[data-mode]'), colorBtns = $$('[data-color]'), colorSeg = $('#color-seg');
    const difCtl = $('#dif-controls'), rot = $('#rot'), rotOut = $('#rot-out'), disorderBtn = $('#disorder-btn');
    const toolBtns = $$('[data-tool]');
    const ovReadout = $('#overlay-readout'), ovText = $('#overlay-text'), ovBest = $('#overlay-best');
    const cntReadout = $('#count-readout'), cntR = $('#count-r'), cntROut = $('#count-r-out'), cntText = $('#count-text'), spark = $('#count-spark');
    const twocosRows = $$('#twocos-table tr[data-n]');
    const travelBtn = $('#plane-travel');

    const S0 = 26;
    const st = {
      N: 5, t: 0, vx: 0, vy: 0, s: S0,
      color: 'shape', mode: 'tiles', tool: null,
      ox: 0, oy: 0, ocx: 0, ocy: 0, ovMsg: '',
      countR: 12, rot: 0, disorder: false, playing: false, axes: true
    };

    /* ── 수학 ── */
    const basisCache = {};
    function basis(N) {
      if (!basisCache[N]) {
        const e = [];
        for (let j = 0; j < N; j++) { const a = Math.PI * j / N; e.push([Math.cos(a), Math.sin(a)]); }
        basisCache[N] = e;
      }
      return basisCache[N];
    }

    const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    const gammaCache = {};
    // 이동값 γ: 합이 0인 무작위 값. 밀기 방향 d: 무늬를 실제로 바꾸는 방향만 남긴 것
    function gammaParts(N) {
      if (gammaCache[N]) return gammaCache[N];
      const r = seeded(20261208 + N * 97);
      let g = Array.from({ length: N }, () => r() - 0.5);
      const mean = g.reduce((a, b) => a + b, 0) / N;
      g = g.map(v => v - mean);
      const e = basis(N);
      const cons = [Array(N).fill(1), e.map(v => v[0]), e.map(v => v[1])];
      const ortho = [];
      for (const c of cons) {
        let v = c.slice();
        for (const o of ortho) { const p = dot(v, o); v = v.map((x, i) => x - p * o[i]); }
        const n = Math.hypot(...v);
        if (n > 1e-9) ortho.push(v.map(x => x / n));
      }
      let d = Array.from({ length: N }, () => r() - 0.5);
      for (const o of ortho) { const p = dot(d, o); d = d.map((x, i) => x - p * o[i]); }
      const dn = Math.hypot(...d);
      d = dn > 1e-6 ? d.map(x => x / dn) : null;
      return (gammaCache[N] = { g, d });
    }
    function gammas(N, t) {
      const { g, d } = gammaParts(N);
      return d ? g.map((v, i) => v + 0.9 * t * d[i]) : g;
    }

    // 중심 (cx, cy), 반지름 R 안의 마름모들. withK이면 기준 꼭짓점의 정수 좌표 K(N개)도 담는다
    function genTiles(N, gam, cx, cy, R, withK) {
      const e = basis(N), sc = 2 / N;
      let offx = 0, offy = 0;
      for (let i = 0; i < N; i++) { offx += (gam[i] + 0.5) * e[i][0]; offy += (gam[i] + 0.5) * e[i][1]; }
      const xc = (cx - offx) * sc, yc = (cy - offy) * sc;
      const rx = R * sc + 2.2, rx2 = rx * rx, R2 = R * R;
      const out = [];
      for (let j = 0; j < N; j++) {
        const ej = e[j], pj = xc * ej[0] + yc * ej[1] + gam[j];
        for (let k = j + 1; k < N; k++) {
          const ek = e[k];
          const det = ej[0] * ek[1] - ek[0] * ej[1];
          const pk = xc * ek[0] + yc * ek[1] + gam[k];
          const d = k - j, type = Math.min(d, N - d);
          const hx = (ej[0] + ek[0]) / 2, hy = (ej[1] + ek[1]) / 2;
          for (let nj = Math.ceil(pj - rx); nj <= Math.floor(pj + rx); nj++) {
            const cj = nj - gam[j];
            for (let nk = Math.ceil(pk - rx); nk <= Math.floor(pk + rx); nk++) {
              const ck = nk - gam[k];
              const x = (cj * ek[1] - ck * ej[1]) / det;
              const y = (ej[0] * ck - ek[0] * cj) / det;
              const dx = x - xc, dy = y - yc;
              if (dx * dx + dy * dy > rx2) continue;
              let bx = 0, by = 0;
              const Ks = withK ? new Array(N) : null;
              for (let i = 0; i < N; i++) {
                const K = i === j ? nj : i === k ? nk : Math.ceil(x * e[i][0] + y * e[i][1] + gam[i]);
                bx += K * e[i][0]; by += K * e[i][1];
                if (Ks) Ks[i] = K;
              }
              const tx = bx + hx, ty = by + hy;
              const ex = tx - cx, ey = ty - cy;
              if (ex * ex + ey * ey > R2) continue;
              out.push(Ks ? { bx, by, j, k, type, cx: tx, cy: ty, K: Ks } : { bx, by, j, k, type, cx: tx, cy: ty });
            }
          }
        }
      }
      return out;
    }

    function makeIndex(tiles) {
      const map = new Map();
      for (const t of tiles) {
        const key = Math.floor(t.cx * 4) + ',' + Math.floor(t.cy * 4);
        let a = map.get(key);
        if (!a) map.set(key, (a = []));
        a.push(t);
      }
      return function find(x, y, j, k) {
        const ix = Math.floor(x * 4), iy = Math.floor(y * 4);
        for (let a = ix - 1; a <= ix + 1; a++) {
          for (let b = iy - 1; b <= iy + 1; b++) {
            const arr = map.get(a + ',' + b);
            if (!arr) continue;
            for (const t of arr) if (t.j === j && t.k === k && Math.abs(t.cx - x) < 1e-6 && Math.abs(t.cy - y) < 1e-6) return t;
          }
        }
        return null;
      };
    }

    /* ── 색 ── */
    const angleOf = (type, N) => 180 * type / N;
    const STOPS = [[0, [255, 246, 228]], [0.4, [255, 220, 170]], [0.8, [255, 150, 60]], [1, [214, 84, 22]]];
    const colorCache = {};
    function angleColor(deg) {
      const key = deg.toFixed(2);
      if (colorCache[key]) return colorCache[key];
      const t = deg / 90;
      let i = 0;
      while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++;
      const [t0, c0] = STOPS[i], [t1, c1] = STOPS[i + 1];
      const f = clamp((t - t0) / (t1 - t0), 0, 1);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
      return (colorCache[key] = 'rgb(' + c.join(',') + ')');
    }
    function dirColor(t, N) {
      const hue = (180 * (t.j + t.k) / N) % 360;
      return 'hsl(' + hue.toFixed(0) + ', 70%, 64%)';
    }
    function shapeName(type, N) {
      const a = angleOf(type, N);
      return Math.abs(a - 90) < 1e-6 ? '정사각형' : (Number.isInteger(a) ? a : a.toFixed(1)) + '° 마름모';
    }

    /* ── 화면 좌표(수학처럼 y가 위로 커진다) ── */
    let W = 0, H = 0;
    const X = x => W / 2 + (x - st.vx) * st.s;
    const Y = y => H / 2 - (y - st.vy) * st.s;
    const sMin = () => (grow.active ? 3 : 10);

    function trace(ctx, t, e, ox, oy) {
      const ej = e[t.j], ek = e[t.k];
      const x0 = t.bx + (ox || 0), y0 = t.by + (oy || 0);
      ctx.moveTo(X(x0), Y(y0));
      ctx.lineTo(X(x0 + ej[0]), Y(y0 + ej[1]));
      ctx.lineTo(X(x0 + ej[0] + ek[0]), Y(y0 + ej[1] + ek[1]));
      ctx.lineTo(X(x0 + ek[0]), Y(y0 + ek[1]));
      ctx.closePath();
    }

    /* ── 캐시 ── */
    let viewCache = null, ovCache = null, cntCache = null, difCache = null;

    function viewTiles() {
      const R = Math.hypot(W, H) / 2 / st.s + 1.5;
      const key = [st.N, st.t, st.vx.toFixed(4), st.vy.toFixed(4), R.toFixed(2)].join('|');
      if (!viewCache || viewCache.key !== key) viewCache = { key, tiles: genTiles(st.N, gammas(st.N, st.t), st.vx, st.vy, R) };
      return viewCache.tiles;
    }

    const OV_R = 30, OV_EVAL = 10, OV_MAX = 15;
    function overlaySet() {
      const key = [st.N, st.t, st.ocx, st.ocy].join('|');
      if (!ovCache || ovCache.key !== key) {
        const tiles = genTiles(st.N, gammas(st.N, st.t), st.ocx, st.ocy, OV_R);
        const find = makeIndex(tiles);
        let ref = null, best = Infinity;
        for (const t of tiles) {
          const d = (t.cx - st.ocx) ** 2 + (t.cy - st.ocy) ** 2;
          if (d < best) { best = d; ref = t; }
        }
        const same = tiles.filter(t => t.j === ref.j && t.k === ref.k);
        ovCache = { key, tiles, find, ref, same };
      }
      return ovCache;
    }
    function snapOffset(rx, ry) {
      const o = overlaySet();
      let best = null, bd = Infinity;
      for (const t of o.same) {
        const dx = t.cx - o.ref.cx, dy = t.cy - o.ref.cy;
        if (Math.hypot(dx, dy) > OV_MAX) continue;
        const dd = (dx - rx) ** 2 + (dy - ry) ** 2;
        if (dd < bd) { bd = dd; best = [dx, dy]; }
      }
      return best || [0, 0];
    }
    // 겹친 무늬가 가운데 원(반지름 OV_EVAL) 안에 떨어진 타일 중 원래 무늬와 딱 맞는 비율
    function matchFraction(ox, oy) {
      const o = overlaySet();
      let hit = 0, tot = 0;
      for (const t of o.tiles) {
        const qx = t.cx + ox - st.ocx, qy = t.cy + oy - st.ocy;
        if (qx * qx + qy * qy > OV_EVAL * OV_EVAL) continue;
        tot++;
        if (o.find(t.cx + ox, t.cy + oy, t.j, t.k)) hit++;
      }
      return tot ? hit / tot : 0;
    }
    function findBest() {
      const o = overlaySet();
      let best = null;
      for (const t of o.same) {
        const ox = t.cx - o.ref.cx, oy = t.cy - o.ref.cy, L = Math.hypot(ox, oy);
        if (L < 0.5 || L > OV_MAX) continue;
        const f = matchFraction(ox, oy);
        if (!best || f > best.f + 1e-9 || (Math.abs(f - best.f) < 1e-9 && L < best.L)) best = { f, ox, oy, L };
      }
      return best;
    }

    const CNT_MAX = 50;
    function countSet() {
      const key = [st.N, st.t, st.vx.toFixed(3), st.vy.toFixed(3)].join('|');
      if (!cntCache || cntCache.key !== key) {
        const tiles = genTiles(st.N, gammas(st.N, st.t), st.vx, st.vy, CNT_MAX);
        const types = [...new Set(tiles.map(t => t.type))].sort((a, b) => a - b);
        const list = tiles.map(t => ({ d: Math.hypot(t.cx - st.vx, t.cy - st.vy), type: t.type })).sort((a, b) => a.d - b.d);
        cntCache = { key, types, list };
      }
      return cntCache;
    }
    function countsWithin(R) {
      const c = countSet(), counts = {};
      c.types.forEach(t => (counts[t] = 0));
      for (const x of c.list) { if (x.d > R) break; counts[x.type]++; }
      return counts;
    }

    /* ── 그리기 ── */
    let pending = false;
    function requestDraw() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; draw(); });
    }

    function drawTiles(ctx) {
      const tiles = viewTiles(), e = basis(st.N);
      const groups = new Map();
      for (const t of tiles) {
        const col = st.color === 'shape' ? angleColor(angleOf(t.type, st.N)) : dirColor(t, st.N);
        let g = groups.get(col);
        if (!g) groups.set(col, (g = []));
        g.push(t);
      }
      for (const [col, arr] of groups) {
        ctx.beginPath();
        for (const t of arr) trace(ctx, t, e);
        ctx.fillStyle = col;
        ctx.fill();
      }
      ctx.beginPath();
      for (const t of tiles) trace(ctx, t, e);
      ctx.strokeStyle = SCREEN;
      ctx.lineJoin = 'round';
      ctx.lineWidth = clamp(st.s * 0.06, 0.6, 2.2);
      ctx.stroke();
    }

    function drawOverlay(ctx) {
      const o = overlaySet(), e = basis(st.N);
      const ok = new Path2D(), bad = new Path2D();
      const ccx = X(st.ocx), ccy = Y(st.ocy), cr = OV_EVAL * st.s, lim = (OV_EVAL + 1.5) ** 2;
      for (const t of o.tiles) {
        const qx = t.cx + st.ox - st.ocx, qy = t.cy + st.oy - st.ocy;
        if (qx * qx + qy * qy > lim) continue;
        const p = o.find(t.cx + st.ox, t.cy + st.oy, t.j, t.k) ? ok : bad;
        const ej = e[t.j], ek = e[t.k], x0 = t.bx + st.ox, y0 = t.by + st.oy;
        p.moveTo(X(x0), Y(y0));
        p.lineTo(X(x0 + ej[0]), Y(y0 + ej[1]));
        p.lineTo(X(x0 + ej[0] + ek[0]), Y(y0 + ej[1] + ek[1]));
        p.lineTo(X(x0 + ek[0]), Y(y0 + ek[1]));
        p.closePath();
      }
      // 원 밖은 어둡게, 원 안에는 원래 무늬를 흐리게 깔고 겹친 무늬를 색으로 칠한다
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(ccx, ccy, cr, 0, TAU);
      ctx.fillStyle = 'rgba(11,16,32,.72)';
      ctx.fill('evenodd');
      ctx.beginPath(); ctx.arc(ccx, ccy, cr, 0, TAU); ctx.clip();
      ctx.fillStyle = 'rgba(11,16,32,.35)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(70,200,100,.55)';
      ctx.fill(ok);
      ctx.fillStyle = 'rgba(240,80,120,.6)';
      ctx.fill(bad);
      ctx.lineJoin = 'round';
      ctx.lineWidth = clamp(st.s * 0.07, 1, 2.4);
      ctx.strokeStyle = 'rgba(255,140,165,1)';
      ctx.stroke(bad);
      ctx.strokeStyle = 'rgba(140,240,160,1)';
      ctx.stroke(ok);
      ctx.restore();
      // 비율을 재는 원
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ccx, ccy, cr, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawCountVeil(ctx) {
      const cx = X(st.vx), cy = Y(st.vy), r = st.countR * st.s;
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fillStyle = 'rgba(11,16,32,.66)';
      ctx.fill('evenodd');
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }

    /* ── 회절 무늬 ── */
    const DIF_R = 16, DIF_M = 176, DIF_K = 10.5;
    function vertices(R) {
      const tiles = genTiles(st.N, gammas(st.N, st.t), st.vx, st.vy, R + 1.5), e = basis(st.N);
      const seen = new Set(), pts = [];
      for (const t of tiles) {
        const ej = e[t.j], ek = e[t.k];
        const cs = [[t.bx, t.by], [t.bx + ej[0], t.by + ej[1]], [t.bx + ej[0] + ek[0], t.by + ej[1] + ek[1]], [t.bx + ek[0], t.by + ek[1]]];
        for (const [x, y] of cs) {
          const dx = x - st.vx, dy = y - st.vy;
          if (dx * dx + dy * dy > R * R) continue;
          const key = Math.round(x * 1e4) + ',' + Math.round(y * 1e4);
          if (seen.has(key)) continue;
          seen.add(key);
          pts.push([dx, dy]);
        }
      }
      return pts;
    }
    // 같은 개수의 원자를 겹치지 않게만 아무렇게나 뿌린 것(유리 같은 무질서한 고체)
    function randomAtoms(n, R, seed) {
      const r = seeded(seed), dmin = 0.62, cell = dmin, grid = new Map(), pts = [];
      let tries = 0;
      while (pts.length < n && tries < n * 200) {
        tries++;
        const a = r() * TAU, rr = R * Math.sqrt(r());
        const x = rr * Math.cos(a), y = rr * Math.sin(a);
        const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
        let ok = true;
        for (let i = gx - 1; i <= gx + 1 && ok; i++) for (let j = gy - 1; j <= gy + 1 && ok; j++) {
          const arr = grid.get(i + ',' + j);
          if (arr) for (const [px, py] of arr) if ((px - x) ** 2 + (py - y) ** 2 < dmin * dmin) { ok = false; break; }
        }
        if (!ok) continue;
        const key = gx + ',' + gy;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push([x, y]);
        pts.push([x, y]);
      }
      return pts;
    }

    function computeDiffraction() {
      const key = [st.N, st.t, st.vx.toFixed(2), st.vy.toFixed(2), st.disorder].join('|');
      if (difCache && difCache.key === key) return difCache;
      const order = vertices(DIF_R);
      // 무질서한 원자는 4번 새로 뿌려 평균을 낸다(실제 실험도 넓은 시료를 한꺼번에 보므로 얼룩이 평균돼요)
      const sets = st.disorder ? [0, 1, 2, 3].map(c => randomAtoms(order.length, DIF_R, 4242 + st.N + 97 * c)) : [order];
      const M = DIF_M, K = DIF_K, sig = DIF_R / 2.2;
      const ks = new Float64Array(M);
      for (let a = 0; a < M; a++) ks[a] = -K + 2 * K * a / (M - 1);
      const I = new Float64Array(M * M);
      const re = new Float64Array(M * M), im = new Float64Array(M * M);
      const cxA = new Float64Array(M), sxA = new Float64Array(M), cyA = new Float64Array(M), syA = new Float64Array(M);
      for (const pts of sets) {
        re.fill(0); im.fill(0);
        let sw = 0;
        for (const [x, y] of pts) {
          const w = Math.exp(-(x * x + y * y) / (2 * sig * sig));
          sw += w;
          for (let a = 0; a < M; a++) {
            cxA[a] = Math.cos(ks[a] * x) * w; sxA[a] = Math.sin(ks[a] * x) * w;
            cyA[a] = Math.cos(ks[a] * y); syA[a] = Math.sin(ks[a] * y);
          }
          for (let b = 0; b < M; b++) {
            const cy = cyA[b], sy = syA[b], row = b * M;
            for (let a = 0; a < M; a++) {
              re[row + a] += cxA[a] * cy - sxA[a] * sy;
              im[row + a] += sxA[a] * cy + cxA[a] * sy;
            }
          }
        }
        // 가운데 점의 세기(sw²)로 나눠, 질서 있는 무늬와 무질서한 무늬를 같은 잣대로 비교한다
        const norm = 1 / (sw * sw * sets.length);
        for (let i = 0; i < M * M; i++) I[i] += (re[i] * re[i] + im[i] * im[i]) * norm;
      }
      const mk = (fn) => {
        const c = document.createElement('canvas');
        c.width = M; c.height = M;
        const g = c.getContext('2d'), img = g.createImageData(M, M);
        for (let i = 0; i < M * M; i++) {
          const v = clamp(Math.log10(1 + 600 * I[i]) / Math.log10(301), 0, 1);
          const [r, gg, b] = fn(v);
          img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        return c;
      };
      const warm = mk(v => [255 * clamp(v * 1.5, 0, 1), 255 * clamp(v * 1.6 - 0.45, 0, 1), 255 * clamp(v * 2.2 - 1.3, 0, 1)]);
      const cyan = mk(v => { const u = clamp(v * 1.3 - 0.15, 0, 1); return [50 * u, 200 * u, 255 * u]; });
      const orng = mk(v => { const u = clamp(v * 1.3 - 0.15, 0, 1); return [255 * u, 130 * u, 25 * u]; });
      return (difCache = { key, warm, cyan, orng, n: order.length });
    }

    let difBusy = false;
    function drawDiffraction(ctx) {
      const key = [st.N, st.t, st.vx.toFixed(2), st.vy.toFixed(2), st.disorder].join('|');
      if (!difCache || difCache.key !== key) {
        ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, W, H);
        label(ctx, '회절 무늬를 계산하고 있어요…', W / 2, H / 2, { align: 'center', size: 16, weight: 700 });
        if (!difBusy) {
          difBusy = true;
          setTimeout(() => { computeDiffraction(); difBusy = false; requestDraw(); }, 30);
        }
        return;
      }
      const D = difCache, rad = Math.min(W, H) / 2 - 6, size = 2 * rad;
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.arc(W / 2, H / 2, rad, 0, TAU); ctx.clip();
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      if (st.rot === 0) {
        ctx.drawImage(D.warm, (W - size) / 2, (H - size) / 2, size, size);
      } else {
        ctx.drawImage(D.cyan, (W - size) / 2, (H - size) / 2, size, size);
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(W / 2, H / 2);
        ctx.rotate(-st.rot * Math.PI / 180);
        ctx.drawImage(D.orng, -size / 2, -size / 2, size, size);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, rad, 0, TAU); ctx.stroke();
      const title = st.disorder ? '무질서한 원자 ' + D.n + '개(4번 뿌려 평균)' : '타일 꼭짓점의 원자 ' + D.n + '개';
      label(ctx, title + '로', 14, 24, { size: 13.5, weight: 700, color: 'rgba(255,255,255,.85)' });
      label(ctx, '계산한 회절 무늬', 14, 44, { size: 13.5, weight: 700, color: 'rgba(255,255,255,.85)' });
    }

    function draw() {
      const f = fitCanvas(cv);
      W = f.w; H = f.h;
      const ctx = f.ctx;
      if (st.mode === 'diffraction') {
        drawDiffraction(ctx);
        return;
      }
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, W, H);
      if (grow.active) {
        drawGrow(ctx);
        if (st.axes) drawAxes(ctx);
        drawGrowMarks(ctx);
        drawHiddenPanel(ctx);
        if (sp.on) draw3D();
        return;
      }
      drawTiles(ctx);
      if (st.tool === 'overlay') drawOverlay(ctx);
      if (st.tool === 'count') drawCountVeil(ctx);
      if (st.axes && !st.tool) drawAxes(ctx);
    }

    /* ── 손잡이와 글 ── */
    function updateUI() {
      nOut.textContent = st.N;
      nSlider.value = st.N;
      const hasPhason = !!gammaParts(st.N).d;
      phSlider.disabled = !hasPhason;
      phPlay.disabled = !hasPhason;
      phZero.disabled = !hasPhason;
      phNote.textContent = hasPhason
        ? '평행선 묶음을 조금씩 밀어요. 무늬 전체가 움직이나요, 아니면 일부만 바뀌나요?'
        : 'N이 ' + st.N + '이면 아무리 밀어도 무늬가 바뀌지 않아요. 왜 그럴까요?';
      if (!hasPhason && st.playing) stopPlay();
      phSlider.value = st.t;

      modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode)));
      colorBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === st.color)));
      colorSeg.hidden = st.mode !== 'tiles';
      difCtl.hidden = st.mode !== 'diffraction';
      disorderBtn.setAttribute('aria-pressed', String(st.disorder));
      toolBtns.forEach(b => {
        b.disabled = st.mode !== 'tiles';
        b.setAttribute('aria-pressed', String(st.tool === b.dataset.tool && st.mode === 'tiles'));
      });
      cv.classList.toggle('is-static', st.mode !== 'tiles');
      twocosRows.forEach(r => r.classList.toggle('is-now', Number(r.dataset.n) === st.N));

      // 회전
      const step = 360 / (2 * st.N);
      rotOut.textContent = (st.rot % 1 ? st.rot.toFixed(1) : st.rot) + '°';

      // 상태 줄
      let msg = '끌어서 옮기고, 휠이나 두 손가락으로 크게·작게 볼 수 있어요.';
      $('#axes-row').hidden = st.mode !== 'tiles';
      updateGrowUI();
      if (grow.active) {
        const r = grow.radius;
        if (growDone()) msg = '반지름 ' + GROW_R + '칸까지 그렸어요. 무늬는 이 밖으로도 끝없이 이어져요. ⟲를 누르면 처음 무늬 화면으로 돌아가요.';
        else if (grow.playing) msg = '원점 O에서 길이 1인 선을 한 걸음씩 그어요. 네 변이 닫히면 마름모를 칠해요. 지금 반지름 <strong>' + r.toFixed(1) + '칸</strong>까지 왔어요.';
        else if (!grow.count) msg = '노란 동그라미가 처음 점(원점 O)이에요. ▶를 누르면 이 점에서부터 선을 긋기 시작해요.';
        else msg = '잠깐 멈췄어요. 반지름 ' + r.toFixed(1) + '칸까지 왔어요. 끌어서 둘러보거나 ▶로 계속 그려요.';
      } else if (travel.on) {
        msg = '오른쪽 위로 끝없이 나아가며 새로 그려요. 지금까지 <strong>' + Math.round(travel.dist).toLocaleString('ko-KR') + '칸</strong> 왔어요.';
      } else if (st.mode === 'diffraction') {
        const k = Math.round(st.rot / step);
        if (st.rot > 0 && !st.disorder && k >= 1 && Math.abs(st.rot - k * step) < 0.76) msg = '<strong>' + st.rot + '° 돌렸더니 다시 똑같은 무늬가 됐어요!</strong>';
        else if (st.disorder) msg = '같은 개수의 원자를 겹치지 않게만 아무렇게나 놓았어요. 선명한 점이 있나요?';
        else msg = '타일 꼭짓점마다 원자를 놓고 빛(전자)을 비추면 생기는 무늬를 계산했어요. 점이 선명한가요?';
      } else if (st.tool === 'overlay') {
        msg = '위에 겹친 무늬를 끌어 보세요. <strong style="color:var(--bio)">초록</strong>은 딱 맞은 곳, <strong style="color:#e8590c">분홍</strong>은 어긋난 곳이에요.';
      } else if (st.tool === 'count') {
        msg = '원 안의 타일을 모양별로 세요. 끌어서 다른 곳도 세어 보세요.';
      }
      status.innerHTML = msg;

      // 재 보기 결과
      ovReadout.hidden = st.tool !== 'overlay' || st.mode !== 'tiles';
      cntReadout.hidden = st.tool !== 'count' || st.mode !== 'tiles';
      if (!ovReadout.hidden) {
        const f = matchFraction(st.ox, st.oy);
        const pct = Math.round(f * 1000) / 10;
        ovText.innerHTML = '가운데 원 안에서 딱 맞은 타일<br><b class="' + (pct >= 100 ? 'good' : '') + '">' + pct + '%</b>' + (st.ovMsg ? '<br>' + st.ovMsg : '');
      }
      if (!cntReadout.hidden) updateCount();
    }

    function updateCount() {
      cntROut.textContent = st.countR;
      const c = countSet(), counts = countsWithin(st.countR);
      const lines = c.types.map(t => {
        const col = angleColor(angleOf(t, st.N));
        return '<span class="swatch" style="background:' + col + '"></span>' + shapeName(t, st.N) + ' <b>' + counts[t] + '</b>개';
      });
      if (c.types.length === 1) lines.push('모양이 한 가지뿐이에요.');
      else {
        const t1 = c.types[0];
        c.types.slice(1).forEach(t => {
          const r = counts[t1] ? counts[t] / counts[t1] : 0;
          lines.push(shapeName(t, st.N) + ' ÷ ' + shapeName(t1, st.N) + ' = <b>' + r.toFixed(3) + '</b>');
        });
      }
      cntText.innerHTML = lines.join('<br>');
      spark.hidden = c.types.length < 2;
      if (!spark.hidden) drawSpark();
    }

    function drawSpark() {
      const { ctx, w, h } = fitCanvas(spark);
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, w, h);
      const c = countSet(), t1 = c.types[0], t2 = c.types[1];
      const xs = [], ys = [];
      let n1 = 0, n2 = 0, idx = 0;
      for (let R = 2; R <= CNT_MAX; R += 0.5) {
        while (idx < c.list.length && c.list[idx].d <= R) {
          if (c.list[idx].type === t1) n1++; else if (c.list[idx].type === t2) n2++;
          idx++;
        }
        if (n1 > 0) { xs.push(R); ys.push(n2 / n1); }
      }
      if (!ys.length) return;
      const tail = ys.slice(Math.floor(ys.length / 3));
      let lo = Math.min(...tail), hi = Math.max(...tail);
      const pad = Math.max(0.02, (hi - lo) * 0.6);
      lo -= pad; hi += pad;
      const px = R => 8 + (R - 2) / (CNT_MAX - 2) * (w - 16);
      const py = v => h - 6 - (clamp(v, lo, hi) - lo) / (hi - lo) * (h - 26);
      ctx.strokeStyle = 'rgba(255,169,77,.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      xs.forEach((R, i) => (i ? ctx.lineTo(px(R), py(ys[i])) : ctx.moveTo(px(R), py(ys[i]))));
      ctx.stroke();
      const cx = px(st.countR);
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, 4); ctx.lineTo(cx, h - 4); ctx.stroke();
      label(ctx, '범위를 넓힐 때 비의 변화', 8, 14, { size: 10.5, color: 'rgba(233,236,245,.6)' });
    }

    function refresh() { updateUI(); requestDraw(); }

    /* ── 원점과 좌표축 ── */
    const fmt = n => n.toLocaleString('ko-KR');
    const fx = v => (Math.abs(v) < 0.005 ? '0.00' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(2));
    const fk = v => (v < 0 ? '−' + (-v) : String(v));
    const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const dirColor2 = (j, N) => 'hsl(' + Math.round(360 * j / N) + ', 85%, 63%)';
    let orgCache = null;

    // 원점 O: (0, 0)에 가장 가까운 타일 꼭짓점. 정수 좌표 K도 함께 구한다
    function origin() {
      const key = st.N + '|' + st.t;
      if (orgCache && orgCache.key === key) return orgCache;
      const e = basis(st.N), tiles = genTiles(st.N, gammas(st.N, st.t), 0, 0, 4, true);
      let best = null;
      for (const t of tiles) {
        for (const [a, b] of CORNERS) {
          const x = t.bx + a * e[t.j][0] + b * e[t.k][0], y = t.by + a * e[t.j][1] + b * e[t.k][1];
          const d = x * x + y * y;
          if (!best || d < best.d) {
            const K = t.K.slice(); K[t.j] += a; K[t.k] += b;
            best = { d, x, y, K };
          }
        }
      }
      return (orgCache = { key, x: best.x, y: best.y, K: best.K });
    }

    function haloText(ctx, str, x, y, align, color) {
      ctx.font = '700 11.5px ' + FONT;
      ctx.textAlign = align || 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(11,16,32,.9)';
      ctx.strokeText(str, x, y);
      ctx.fillStyle = color || '#ffffff';
      ctx.fillText(str, x, y);
    }

    function drawAxes(ctx) {
      const o = origin(), e = basis(st.N), s = st.s;
      const ox = X(o.x), oy = Y(o.y);
      const showX = oy > 4 && oy < H - 4, showY = ox > 4 && ox < W - 4;
      const tick = s >= 22 ? 1 : s >= 8 ? 5 : 10, lab = s >= 45 ? 1 : s >= 22 ? 5 : s >= 8 ? 10 : 20;
      const twice = fn => {
        ctx.strokeStyle = 'rgba(11,16,32,.8)'; ctx.lineWidth = 4; fn();
        ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 1.5; fn();
      };
      ctx.lineCap = 'butt';
      const xs = [], ys = [];
      for (let v = Math.ceil((st.vx - W / 2 / s - o.x) / tick) * tick; o.x + v <= st.vx + W / 2 / s; v += tick) xs.push(v);
      for (let v = Math.ceil((st.vy - H / 2 / s - o.y) / tick) * tick; o.y + v <= st.vy + H / 2 / s; v += tick) ys.push(v);
      twice(() => {
        ctx.beginPath();
        if (showX) {
          ctx.moveTo(0, oy); ctx.lineTo(W - 4, oy);
          for (const v of xs) { const l = v % lab === 0 ? 6 : 3; ctx.moveTo(X(o.x + v), oy - l); ctx.lineTo(X(o.x + v), oy + l); }
        }
        if (showY) {
          ctx.moveTo(ox, H); ctx.lineTo(ox, 4);
          for (const v of ys) { const l = v % lab === 0 ? 6 : 3; ctx.moveTo(ox - l, Y(o.y + v)); ctx.lineTo(ox + l, Y(o.y + v)); }
        }
        ctx.stroke();
      });
      // 화살촉과 이름
      ctx.fillStyle = '#ffffff';
      if (showX) {
        ctx.beginPath(); ctx.moveTo(W - 2, oy); ctx.lineTo(W - 11, oy - 5); ctx.lineTo(W - 11, oy + 5); ctx.closePath(); ctx.fill();
        haloText(ctx, 'x', W - 12, oy - 14);
        for (const v of xs) if (v && v % lab === 0) haloText(ctx, fk(v), X(o.x + v), oy + 16);
      }
      if (showY) {
        ctx.beginPath(); ctx.moveTo(ox, 2); ctx.lineTo(ox - 5, 11); ctx.lineTo(ox + 5, 11); ctx.closePath(); ctx.fill();
        haloText(ctx, 'y', ox + 14, 12);
        for (const v of ys) if (v && v % lab === 0) haloText(ctx, fk(v), ox - 10, Y(o.y + v), 'right');
      }
      if (showX && showY) haloText(ctx, 'O', ox - 9, oy + 13, 'right');

      // 걸음 방향 N개(타일의 변 방향). 번호 순서가 정수 좌표의 순서예요
      if (ox < -40 || ox > W + 40 || oy < -40 || oy > H + 40) return;
      const L = Math.max(s, 34);
      e.forEach((v, j) => {
        const ex = ox + v[0] * L, ey = oy - v[1] * L, a = Math.atan2(ey - oy, ex - ox);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(11,16,32,.85)'; ctx.lineWidth = 5.5;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = dirColor2(j, st.N); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = dirColor2(j, st.N);
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(a) * 3, ey + Math.sin(a) * 3);
        ctx.lineTo(ex - Math.cos(a - 0.5) * 8, ey - Math.sin(a - 0.5) * 8);
        ctx.lineTo(ex - Math.cos(a + 0.5) * 8, ey - Math.sin(a + 0.5) * 8);
        ctx.closePath(); ctx.fill();
        haloText(ctx, String(j + 1), ox + v[0] * (L + 12), oy - v[1] * (L + 12), 'center', dirColor2(j, st.N));
      });
    }

    /* ── 점에서부터 그리기: 원점의 점 하나에서 길이 1인 선(걸음)을 하나씩 긋는다. 네 변이 닫히면 마름모를 칠한다 ── */
    const GROW_R = 40;
    const growBtn = $('#grow-play'), growReset = $('#grow-reset'), growOut = $('#grow-readout');
    const growSpeedBtns = $$('#grow-speed [data-gspeed]');
    const ORD = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째'];
    const grow = {
      active: false, playing: false, speed: 1.5, verts: null, edges: null, tiles: null, order: null,
      count: 0, batch: 0, raf: 0, last: 0, acc: 0, seen: null, tileCnt: null, filled: null,
      nVerts: 0, hidKeys: null, same: null, hidList: null, newest: -1, start: -1, radius: 0,
      ox: 0, oy: 0, box: null, hMin: 0, hMax: 0, cv: null, g: null
    };

    // 숨은 자리: 정수 좌표 K를 평면 말고 '남는 방향'으로 비춘 자리(한 줄 결정의 '띠 안 높이'와 같은 것)
    const hidM = N => (N === 2 ? 0 : N === 6 ? 5 : 3);
    function hiddenOf(dK, N) {
      const m = hidM(N);
      if (!m) return [0, 0];
      let x = 0, y = 0;
      for (let i = 0; i < N; i++) {
        if (!dK[i]) continue;
        const a = Math.PI * m * i / N;
        x += dK[i] * Math.cos(a); y += dK[i] * Math.sin(a);
      }
      return [x, y];
    }

    function heapPush(h, k, v) {
      h.push([k, v]);
      let i = h.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; }
    }
    function heapPop(h) {
      const top = h[0], last = h.pop();
      if (h.length) {
        h[0] = last;
        for (let i = 0; ;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < h.length && h[l][0] < h[m][0]) m = l;
          if (r < h.length && h[r][0] < h[m][0]) m = r;
          if (m === i) break;
          [h[m], h[i]] = [h[i], h[m]]; i = m;
        }
      }
      return top;
    }

    function setupGrow() {
      const o = origin(), N = st.N, e = basis(N);
      const tiles = genTiles(N, gammas(N, st.t), o.x, o.y, GROW_R, true);
      const vmap = new Map(), verts = [], emap = new Map(), edges = [];
      const vkey = (x, y) => Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
      let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
      function vid(t, a, b) {
        const x = t.bx + a * e[t.j][0] + b * e[t.k][0], y = t.by + a * e[t.j][1] + b * e[t.k][1];
        const key = vkey(x, y);
        let i = vmap.get(key);
        if (i !== undefined) return i;
        const dK = t.K.map((v, n) => v - o.K[n] + (n === t.j ? a : 0) + (n === t.k ? b : 0));
        const h = hiddenOf(dK, N);
        x0 = Math.min(x0, h[0]); x1 = Math.max(x1, h[0]); y0 = Math.min(y0, h[1]); y1 = Math.max(y1, h[1]);
        i = verts.length;
        vmap.set(key, i);
        verts.push({ x, y, dK, h, adj: [], same: Math.abs(h[0]) < 1e-6 && Math.abs(h[1]) < 1e-6 });
        return i;
      }
      function eid(p, q, j) {
        const key = p < q ? p + '|' + q : q + '|' + p;
        let i = emap.get(key);
        if (i === undefined) {
          i = edges.length;
          emap.set(key, i);
          const mx = (verts[p].x + verts[q].x) / 2 - o.x, my = (verts[p].y + verts[q].y) / 2 - o.y;
          edges.push({ a: p, b: q, j, d: Math.hypot(mx, my) + 1e-4 * Math.atan2(my, mx), tiles: [] });
          verts[p].adj.push(i); verts[q].adj.push(i);
        }
        return i;
      }
      tiles.forEach((t, ti) => {
        const v = [vid(t, 0, 0), vid(t, 1, 0), vid(t, 1, 1), vid(t, 0, 1)];
        t.v = v;
        [eid(v[0], v[1], t.j), eid(v[1], v[2], t.k), eid(v[3], v[2], t.j), eid(v[0], v[3], t.k)]
          .forEach(i => edges[i].tiles.push(ti));
      });
      // 그리는 순서: 펜을 떼지 않는다. 지금 펜이 있는 점에서 그을 선이 있으면 이어서 긋고,
      // 없으면 이미 그은 선을 따라 가장 가까운 곳까지 걸어간다. 그래서 좌표는 늘 하나만 ±1 바뀐다.
      // 그을 선은 원점에서 가까운 선(가장 가까운 것 + 1.5칸 안)으로만 고른다(점에서부터 퍼져 나가게).
      let start = vmap.get(vkey(o.x, o.y));
      if (start === undefined) {
        start = 0;
        verts.forEach((v, i) => { if (Math.hypot(v.x - o.x, v.y - o.y) < Math.hypot(verts[start].x - o.x, verts[start].y - o.y)) start = i; });
      }
      const TOL = 1.5;
      const seen = new Uint8Array(verts.length), used = new Uint8Array(edges.length), heap = [], acts = [];
      const dadj = verts.map(() => []);
      const reach = i => { seen[i] = 1; for (const k of verts[i].adj) if (!used[k]) heapPush(heap, edges[k].d, k); };
      const bestAt = (v, lim) => {
        let b = -1;
        for (const k of verts[v].adj) if (!used[k] && edges[k].d <= lim && (b < 0 || edges[k].d < edges[b].d)) b = k;
        return b;
      };
      reach(start);
      let pen = start;
      for (;;) {
        while (heap.length && used[heap[0][1]]) heapPop(heap);
        if (!heap.length) break;
        const lim = heap[0][0] + TOL;
        let k = bestAt(pen, lim);
        if (k < 0) {
          const prev = new Map([[pen, null]]), q = [pen];
          let found = -1;
          for (let qi = 0; qi < q.length && found < 0; qi++) {
            for (const [w, ek] of dadj[q[qi]]) {
              if (prev.has(w)) continue;
              prev.set(w, [q[qi], ek]);
              if (bestAt(w, lim) >= 0) { found = w; break; }
              q.push(w);
            }
          }
          if (found >= 0) {
            const path = [];
            for (let v = found; prev.get(v); v = prev.get(v)[0]) path.push([prev.get(v)[0], v, prev.get(v)[1]]);
            path.reverse();
            const dur = Math.min(0.35, 2 / path.length);   // 걸어가기는 빠르게(아무리 멀어도 선 2개 긋는 시간 안에)
            for (const [a, b, ek] of path) acts.push({ walk: true, k: ek, from: a, to: b, dur });
            pen = found;
            k = bestAt(pen, lim);
          } else {
            k = heap[0][1];
            pen = seen[edges[k].a] ? edges[k].a : edges[k].b;
          }
        }
        used[k] = 1;
        const ed = edges[k], to = ed.a === pen ? ed.b : ed.a;
        acts.push({ walk: false, k, from: pen, to, dur: 1, isNew: !seen[to] });
        dadj[pen].push([to, k]); dadj[to].push([pen, k]);
        if (!seen[to]) reach(to);
        pen = to;
      }
      let hMin = 0, hMax = 0;
      for (const v of verts) { hMin = Math.min(hMin, v.h[0]); hMax = Math.max(hMax, v.h[0]); }
      Object.assign(grow, {
        active: true, verts, edges, tiles, acts, ai: 0, prog: 0, drawn: [], count: 0, batch: 0, acc: 0,
        seen: new Uint8Array(verts.length), tileCnt: new Uint8Array(tiles.length), filled: [],
        nVerts: 0, hidKeys: new Set(), same: [], hidList: [], newest: start, start, radius: 0,
        ox: o.x, oy: o.y, box: { x0, x1, y0, y1 }, hMin, hMax, g: null
      });
      st.tool = null; st.mode = 'tiles';
      st.vx = o.x; st.vy = o.y; st.s = 70;
      replotHidden();
      addVertex(start);
    }

    function addVertex(i) {
      if (grow.seen[i]) return;
      grow.seen[i] = 1;
      grow.nVerts++;
      const v = grow.verts[i];
      grow.hidKeys.add(Math.round(v.h[0] * 1e6) + ',' + Math.round(v.h[1] * 1e6));
      if (v.same) grow.same.push(i);
      grow.hidList.push(v.h);
      plotHidden(v.h);
      grow.newest = i;
      grow.radius = Math.max(grow.radius, Math.hypot(v.x - grow.ox, v.y - grow.oy));
    }
    function finishAct(a) {
      if (a.walk) return;
      grow.drawn.push(a.k);
      grow.count++;
      if (a.isNew) addVertex(a.to);
      for (const ti of grow.edges[a.k].tiles) if (++grow.tileCnt[ti] === 4) grow.filled.push(ti);
    }
    const growDone = () => grow.ai >= grow.acts.length;
    const growStarted = () => grow.ai > 0 || grow.prog > 0;
    // 지금 하고 있는 걸음(다 그렸으면 마지막 걸음)과 펜 끝의 자리
    function penNow() {
      if (!grow.active || !growStarted()) return null;
      const done = growDone(), a = done ? grow.acts[grow.acts.length - 1] : grow.acts[grow.ai];
      const f = done ? 1 : grow.prog / a.dur, A = grow.verts[a.from], B = grow.verts[a.to];
      return { a, f, done, x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, h0: A.h[0] + (B.h[0] - A.h[0]) * f };
    }

    // 숨은 자리 그림(오른쪽 아래). 점이 쌓이므로 따로 그려 둔다
    function hidGeom() {
      const P = Math.round(clamp(Math.min(W, H) * (sp.on ? 0.3 : 0.36), 96, 200));
      const b = grow.box, span = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1);
      return { P, sc: (P - 28) / span, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
    }
    function replotHidden() {
      const g = hidGeom(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!grow.cv) grow.cv = document.createElement('canvas');
      grow.cv.width = Math.round(g.P * dpr); grow.cv.height = Math.round(g.P * dpr);
      grow.cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      grow.g = g;
      grow.hidList.forEach(plotHidden);
    }
    function plotHidden(h) {
      if (!grow.g) return;
      const g = grow.g, c = grow.cv.getContext('2d');
      const same = Math.abs(h[0]) < 1e-6 && Math.abs(h[1]) < 1e-6;
      c.fillStyle = same ? '#ffd43b' : 'rgba(150,205,255,.85)';
      c.beginPath();
      c.arc(g.P / 2 + (h[0] - g.cx) * g.sc, g.P / 2 - (h[1] - g.cy) * g.sc, st.N <= 3 ? 5 : 1.6, 0, TAU);
      c.fill();
    }

    function tileColor(t) { return st.color === 'shape' ? angleColor(angleOf(t.type, st.N)) : dirColor(t, st.N); }

    function drawGrow(ctx) {
      const e = basis(st.N), V = grow.verts, m = 2 * st.s;
      const vis = (x, y) => { const sx = X(x), sy = Y(y); return sx > -m && sx < W + m && sy > -m && sy < H + m; };
      // 네 변이 다 그어진 마름모
      const groups = new Map();
      for (const ti of grow.filled) {
        const t = grow.tiles[ti];
        if (!vis(t.cx, t.cy)) continue;
        const col = tileColor(t);
        let g = groups.get(col);
        if (!g) groups.set(col, (g = []));
        g.push(t);
      }
      for (const [col, arr] of groups) {
        ctx.beginPath();
        for (const t of arr) trace(ctx, t, e);
        ctx.fillStyle = col;
        ctx.fill();
      }
      // 그은 선
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const k of grow.drawn) {
        const ed = grow.edges[k], a = V[ed.a], b = V[ed.b];
        if (!vis((a.x + b.x) / 2, (a.y + b.y) / 2)) continue;
        ctx.moveTo(X(a.x), Y(a.y)); ctx.lineTo(X(b.x), Y(b.y));
      }
      ctx.strokeStyle = 'rgba(233,236,245,.92)';
      ctx.lineWidth = clamp(st.s * 0.05, 0.6, 2.4);
      ctx.stroke();
      // 닿은 점
      if (st.s >= 16) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        const r = clamp(st.s * 0.06, 2, 3.5);
        for (let i = 0; i < V.length; i++) {
          if (!grow.seen[i]) continue;
          const sx = X(V[i].x), sy = Y(V[i].y);
          if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
          ctx.moveTo(sx + r, sy); ctx.arc(sx, sy, r, 0, TAU);
        }
        ctx.fill();
      }
      // 빠르게 그릴 때: 이번에 그은 선들을 굵게
      if (grow.drawn.length - grow.batch > 3) {
        ctx.beginPath();
        for (let i = grow.batch; i < grow.drawn.length; i++) {
          const ed = grow.edges[grow.drawn[i]];
          ctx.moveTo(X(V[ed.a].x), Y(V[ed.a].y)); ctx.lineTo(X(V[ed.b].x), Y(V[ed.b].y));
        }
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.stroke();
      }
      // 지금 긋고 있는 선(펜이 지나간 만큼만) 또는 따라 걷고 있는 선
      const pp = penNow();
      if (pp && !pp.done) {
        const A = V[pp.a.from], B = V[pp.a.to], col = dirColor2(grow.edges[pp.a.k].j, st.N);
        const ex = pp.a.walk ? B.x : pp.x, ey = pp.a.walk ? B.y : pp.y;
        ctx.beginPath(); ctx.moveTo(X(A.x), Y(A.y)); ctx.lineTo(X(ex), Y(ey));
        ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = 7.5; ctx.stroke();
        ctx.globalAlpha = pp.a.walk ? 0.5 : 1;
        ctx.strokeStyle = col; ctx.lineWidth = 4.5; ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 펜 끝
    function drawPenTip(ctx, x, y, walk) {
      ctx.beginPath(); ctx.arc(x, y, 6.5, 0, TAU);
      ctx.fillStyle = walk ? 'rgba(11,16,32,.9)' : '#ffffff'; ctx.fill();
      ctx.strokeStyle = walk ? '#ffffff' : 'rgba(11,16,32,.95)'; ctx.lineWidth = 2.2; ctx.stroke();
    }

    function drawGrowMarks(ctx) {
      const V = grow.verts, o = V[grow.start], r = clamp(st.s * 0.15, 2.2, 5.5);
      // 처음 점과 숨은 자리가 같은 점(노란 점)
      ctx.beginPath();
      for (const i of grow.same) {
        const sx = X(V[i].x), sy = Y(V[i].y);
        if (sx < -6 || sx > W + 6 || sy < -6 || sy > H + 6) continue;
        ctx.moveTo(sx + r, sy); ctx.arc(sx, sy, r, 0, TAU);
      }
      ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#ffd43b';
      ctx.fill();
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(X(o.x), Y(o.y), r + 6, 0, TAU); ctx.stroke();
      const pp = penNow();
      if (pp && !pp.done) drawPenTip(ctx, X(pp.x), Y(pp.y), pp.a.walk);
    }

    function drawHiddenPanel(ctx) {
      if (!grow.g || hidGeom().P !== grow.g.P) replotHidden();
      const g = grow.g, P = g.P, px = W - P - 12, py = H - P - 12;
      ctx.fillStyle = SCREEN;
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px - 8, py - 28, P + 16, P + 36, 10); else ctx.rect(px - 8, py - 28, P + 16, P + 36);
      ctx.fill(); ctx.stroke();
      label(ctx, '숨은 자리', px, py - 10, { size: 12, weight: 800, color: 'rgba(233,236,245,.85)' });
      label(ctx, fmt(grow.hidKeys.size) + '군데', px + P, py - 10, { size: 12, weight: 800, color: '#ffd43b', align: 'right' });
      ctx.drawImage(grow.cv, px, py, P, P);
      const hp = h => [px + P / 2 + (h[0] - g.cx) * g.sc, py + P / 2 - (h[1] - g.cy) * g.sc];
      const [sx, sy] = hp([0, 0]);
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, 8, 0, TAU); ctx.stroke();
      if (grow.count && grow.newest !== grow.start) {
        const [nx, ny] = hp(grow.verts[grow.newest].h);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(nx, ny, 5, 0, TAU); ctx.stroke();
      }
    }

    /* ── 3차원 좌표 공간: 꼭짓점을 (x, y, 숨은 방향)에 놓는다. N=3이면 정수 좌표 3개가 그대로 3차원 격자가 된다 ── */
    const cv3 = $('#space-canvas'), pair = $('#plane-pair'), spaceCell = $('#space-cell');
    const spaceBtn = $('#space-btn'), spaceCap = $('#space-cap');
    const ZC = Math.SQRT1_2;   // 숨은 방향 높이 배율. N=3이면 세 걸음 방향이 서로 수직이고 길이가 같아진다
    const sp = { on: false, yaw: -0.55, pitch: 0.62, s: 40, auto: true, W: 0, H: 0, anim: 0 };
    const LIGHT = (() => { const v = [-0.35, 0.45, 0.82], n = Math.hypot(...v); return v.map(x => x / n); })();
    const lift = (N, j) => { const e = basis(N)[j], m = hidM(N); return [e[0], e[1], m ? ZC * Math.cos(Math.PI * m * j / N) : 0]; };
    const shadeCache = new Map();
    function shade(col, b) {
      const key = col + '|' + b.toFixed(2);
      let c = shadeCache.get(key);
      if (c) return c;
      let m = col.match(/rgb\((\d+),(\d+),(\d+)\)/);
      if (m) c = 'rgb(' + [m[1], m[2], m[3]].map(v => Math.round(v * b)).join(',') + ')';
      else { m = col.match(/hsl\(([\d.]+), (\d+)%, (\d+)%\)/); c = 'hsl(' + m[1] + ', ' + m[2] + '%, ' + Math.round(m[3] * b) + '%)'; }
      shadeCache.set(key, c);
      return c;
    }
    function faceLight(N, j, k) {
      const a = lift(N, j), b = lift(N, k);
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const len = Math.hypot(...n) || 1;
      return 0.55 + 0.45 * Math.abs((n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / len);
    }

    function draw3D() {
      const f = fitCanvas(cv3), ctx = f.ctx;
      const SW = (sp.W = f.w), SH = (sp.H = f.h);
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, SW, SH);
      if (!grow.active) return;
      const N = st.N, V = grow.verts, ox = grow.ox, oy = grow.oy;
      // 그린 것을 다 보여 주고, 그림이 커지면 왼쪽 평면 그림처럼 뒤로 물러난다
      const RC = Math.max(grow.radius, 2.5), tgt = (Math.min(SW, SH) / 2 - 30) / (RC + 1.3);
      if (sp.auto) sp.s = grow.playing ? Math.min(tgt, sp.s + (tgt - sp.s) * 0.08) : tgt;   // 물러날 때는 바로(그림이 밖으로 삐져나가지 않게)
      const s = sp.s, zLo = ZC * grow.hMin, zHi = ZC * grow.hMax, zF = zLo - 1.3, zc = (zF + zHi) / 2;
      const cyw = Math.cos(sp.yaw), syw = Math.sin(sp.yaw), cp = Math.cos(sp.pitch), spi = Math.sin(sp.pitch);
      const cx0 = SW / 2, cy0 = SH / 2 + 8;
      const P = (x, y, z) => {
        const xr = x * cyw - y * syw, yr = x * syw + y * cyw, zz = z - zc;
        return [cx0 + s * xr, cy0 - s * (yr * spi + zz * cp), yr * cp - zz * spi];
      };
      const pc = [];   // 이번 그림에서 꼭짓점마다 한 번만 계산
      const pos = i => pc[i] || (pc[i] = P(V[i].x - ox, V[i].y - oy, ZC * V[i].h[0]));
      const L = RC + 1.3;
      const quad = (z, fill, stroke) => {
        const c = [[-L, -L], [L, -L], [L, L], [-L, L]].map(([x, y]) => P(x, y, z));
        ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
      };
      const poly = ps => { ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };

      // 바닥 = 2차원 평면. 무늬는 위의 점들을 바닥으로 떨어뜨린 그림자예요
      quad(zF, 'rgba(255,255,255,.035)', 'rgba(255,255,255,.14)');
      const tc = new Map();   // 마름모 색(바닥용, 빛 받은 면용)은 (j, k)마다 한 번만 만든다
      const colOf = t => {
        const key = t.j * 16 + t.k;
        let c = tc.get(key);
        if (!c) { const base = tileColor(t); c = [base, shade(base, faceLight(N, t.j, t.k))]; tc.set(key, c); }
        return c;
      };
      const pf = [];
      const floorPos = i => pf[i] || (pf[i] = P(V[i].x - ox, V[i].y - oy, zF));
      const shadows = new Map();   // 같은 색끼리 한 번에 칠한다(마름모가 수천 개라도 빠르게)
      for (const ti of grow.filled) {
        const t = grow.tiles[ti], col = colOf(t)[0];
        let arr = shadows.get(col);
        if (!arr) shadows.set(col, (arr = []));
        arr.push(t);
      }
      ctx.globalAlpha = 0.4;
      for (const [col, arr] of shadows) {
        ctx.beginPath();
        for (const t of arr) t.v.forEach((i, n) => { const p = floorPos(i); n ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.fillStyle = col; ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath();
      [[-L, 0, L, 0], [0, -L, 0, L]].forEach(([a, b, c, d]) => { const p = P(a, b, zF), q = P(c, d, zF); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); });
      ctx.stroke();
      { const p = P(L + 0.6, 0, zF), q = P(0, L + 0.6, zF); haloText(ctx, 'x', p[0], p[1]); haloText(ctx, 'y', q[0], q[1]); }

      // 판(N=3): 이 두 면 사이에 든 격자점만 무늬의 꼭짓점이 돼요(한 줄 결정의 '띠'와 같은 것)
      const slab = N >= 3, dz = N === 3 ? 0.5 * ZC : 0.12;
      if (slab) quad(zLo - dz, 'rgba(116,192,252,.07)', 'rgba(116,192,252,.45)');

      const items = [];
      for (const ti of grow.filled) {
        const t = grow.tiles[ti];
        const ps = t.v.map(pos);
        items.push({ d: (ps[0][2] + ps[1][2] + ps[2][2] + ps[3][2]) / 4, ps, col: colOf(t)[1] });
      }
      const many = grow.drawn.length - grow.batch > 3;
      // 닫힌 마름모의 변은 마름모 테두리로 그리고, 아직 마름모가 안 된 선만 따로 그린다
      grow.drawn.forEach((k, i) => {
        const ed = grow.edges[k], hot = many && i >= grow.batch;
        if (!hot && ed.tiles.some(ti => grow.tileCnt[ti] === 4)) return;
        const a = pos(ed.a), b = pos(ed.b);
        items.push({ d: (a[2] + b[2]) / 2 - 0.03, a, b, hot });
      });
      if (N === 3 && s >= 9) {
        // 판 밖의 격자점: 꼭짓점 바로 위·아래(정수 좌표에 (1, −1, 1)을 더하거나 뺀 점)
        for (let i = 0; i < V.length; i++) {
          if (!grow.seen[i]) continue;
          for (const sg of [-1, 1]) {
            const p = P(V[i].x - ox, V[i].y - oy, ZC * (V[i].h[0] + 3 * sg));
            items.push({ d: p[2], p });
          }
        }
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const lw = clamp(s * 0.033, 0.45, 1.3), near = s >= 14;
      let rest = items;
      if (!near) {
        // 멀리서 볼 때: 마름모가 수천 개라 하나씩 칠하면 느리다. 앞뒤 거리로 32칸에 나눠 담고,
        // 칸마다 같은 색끼리 한 번에 칠한다(테두리는 생략). 마름모가 몇 픽셀이라 순서 차이는 눈에 안 띈다
        const flat = items.filter(it => !it.a);   // 마름모와 회색 점
        rest = items.filter(it => it.a);          // 선은 몇 개 안 되니 하나씩
        let d0 = Infinity, d1 = -Infinity;
        for (const it of flat) { if (it.d < d0) d0 = it.d; if (it.d > d1) d1 = it.d; }
        const NB = 32, bk = Array.from({ length: NB }, () => new Map()), span = d1 - d0 || 1;
        for (const it of flat) {
          const m = bk[Math.min(NB - 1, Math.floor((d1 - it.d) / span * NB))], key = it.ps ? it.col : '#pt';
          let arr = m.get(key);
          if (!arr) m.set(key, (arr = []));
          arr.push(it.ps || it.p);
        }
        for (const m of bk) for (const [col, arr] of m) {
          ctx.beginPath();
          if (col === '#pt') {
            for (const p of arr) ctx.rect(p[0] - 1.5, p[1] - 1.5, 3, 3);
            ctx.fillStyle = 'rgba(170,180,200,.6)';
          } else {
            for (const ps of arr) { ctx.moveTo(ps[0][0], ps[0][1]); ctx.lineTo(ps[1][0], ps[1][1]); ctx.lineTo(ps[2][0], ps[2][1]); ctx.lineTo(ps[3][0], ps[3][1]); ctx.closePath(); }
            ctx.fillStyle = col;
          }
          ctx.fill();
        }
      }
      rest.sort((p, q) => q.d - p.d);
      for (const it of rest) {
        if (it.ps) {
          poly(it.ps); ctx.fillStyle = it.col; ctx.fill();
          ctx.strokeStyle = 'rgba(233,236,245,.85)'; ctx.lineWidth = lw; ctx.stroke();
        }
        else if (it.a) {
          ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(it.b[0], it.b[1]);
          if (it.hot) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.stroke(); }
          else { ctx.strokeStyle = 'rgba(233,236,245,.85)'; ctx.lineWidth = Math.max(lw, 1); ctx.stroke(); }
        } else {
          ctx.fillStyle = 'rgba(170,180,200,.6)';
          ctx.beginPath(); ctx.arc(it.p[0], it.p[1], 2, 0, TAU); ctx.fill();
        }
      }
      if (slab) quad(zHi + dz, 'rgba(116,192,252,.05)', 'rgba(116,192,252,.45)');

      // 노란 점(처음 점과 숨은 자리가 같은 점)과 원점
      const yr = clamp(s * 0.1, 1.2, 3.2);   // 멀리서 보면 작게(N=3은 노란 점이 아주 많아요)
      ctx.beginPath();
      for (const i of grow.same) { const p = pos(i); ctx.moveTo(p[0] + yr, p[1]); ctx.arc(p[0], p[1], yr, 0, TAU); }
      if (yr > 2) { ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.fillStyle = '#ffd43b'; ctx.fill();
      // 세로축(숨은 방향)과 걸음 방향 N개
      const O = P(0, 0, 0);
      if (N >= 3) {
        const p = P(0, 0, zF), q = P(0, 0, zHi + dz + Math.max(0.9, 60 / s));
        ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]);
        haloText(ctx, '숨은 방향', q[0], q[1] - 10);
      }
      const AL = Math.max(1, 30 / s);
      for (let j = 0; j < N; j++) {
        const u = lift(N, j), q = P(u[0] * AL, u[1] * AL, u[2] * AL);
        ctx.strokeStyle = 'rgba(11,16,32,.85)'; ctx.lineWidth = 5.5;
        ctx.beginPath(); ctx.moveTo(O[0], O[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        ctx.strokeStyle = dirColor2(j, N); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(O[0], O[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        const lq = P(u[0] * (AL + 0.45), u[1] * (AL + 0.45), u[2] * (AL + 0.45));
        haloText(ctx, String(j + 1), lq[0], lq[1], 'center', dirColor2(j, N));
      }
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(O[0], O[1], 8, 0, TAU); ctx.stroke();
      // 펜 끝과 그 그림자(바닥으로 떨어뜨린 자리)
      const pp = penNow();
      if (pp && !pp.done) {
        const A = pos(pp.a.from), B = pos(pp.a.to), p = P(pp.x - ox, pp.y - oy, ZC * pp.h0), q = P(pp.x - ox, pp.y - oy, zF);
        const e2 = pp.a.walk ? B : p;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(e2[0], e2[1]);
        ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = 7; ctx.stroke();
        ctx.globalAlpha = pp.a.walk ? 0.5 : 1;
        ctx.strokeStyle = dirColor2(grow.edges[pp.a.k].j, N); ctx.lineWidth = 4; ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, TAU); ctx.stroke();
        drawPenTip(ctx, p[0], p[1], pp.a.walk);
      } else if (grow.count && grow.newest !== grow.start) {
        const v = V[grow.newest], p = pos(grow.newest), q = P(v.x - ox, v.y - oy, zF);
        ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, TAU); ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(11,16,32,.82)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(6, SH - 70, 226, 64, 8); else ctx.rect(6, SH - 70, 226, 64);
      ctx.fill();
      label(ctx, '3차원 좌표 공간', 14, SH - 50, { size: 14, weight: 800, color: 'rgba(255,255,255,.9)' });
      label(ctx, N === 2 ? '좌표 2개: 평면에 다 담겨요' : N === 3 ? '좌표 3개: 세 걸음 방향이 서로 수직' : '좌표 ' + N + '개 가운데 3방향만 보여요',
        14, SH - 31, { size: 12, weight: 700, color: 'rgba(233,236,245,.75)' });
      label(ctx, '바닥 = 2차원 평면(그림자)', 14, SH - 13, { size: 12, weight: 700, color: 'rgba(233,236,245,.7)' });
    }

    function turnTo(yaw, pitch) {
      cancelAnimationFrame(sp.anim);
      sp.auto = true;
      const y0 = sp.yaw, p0 = sp.pitch, t0 = performance.now();
      let dy = yaw - y0;
      dy = ((dy + Math.PI) % TAU + TAU) % TAU - Math.PI;
      const step = ts => {
        const k = clamp((ts - t0) / 700, 0, 1), q = k * k * (3 - 2 * k);
        sp.yaw = y0 + dy * q; sp.pitch = p0 + (pitch - p0) * q;
        if (!grow.playing) draw3D();
        if (k < 1) sp.anim = requestAnimationFrame(step);
      };
      sp.anim = requestAnimationFrame(step);
    }
    const VIEWS = { top: [0, Math.PI / 2], tilt: [-0.55, 0.62], side: [-0.55, 0.06] };
    $$('[data-view]').forEach(b => b.addEventListener('click', () => turnTo(...VIEWS[b.dataset.view])));
    let drag3 = null;
    cv3.addEventListener('pointerdown', e => {
      cancelAnimationFrame(sp.anim);
      cv3.setPointerCapture(e.pointerId);
      drag3 = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: sp.yaw, pitch: sp.pitch };
      cv3.classList.add('is-dragging');
    });
    cv3.addEventListener('pointermove', e => {
      if (!drag3 || e.pointerId !== drag3.id) return;
      sp.yaw = drag3.yaw - (e.clientX - drag3.x) * 0.008;
      sp.pitch = clamp(drag3.pitch + (e.clientY - drag3.y) * 0.008, 0.04, Math.PI / 2);
      if (!grow.playing) draw3D();
    });
    const end3 = () => { drag3 = null; cv3.classList.remove('is-dragging'); };
    cv3.addEventListener('pointerup', end3);
    cv3.addEventListener('pointercancel', end3);
    cv3.addEventListener('wheel', e => {
      e.preventDefault();
      sp.auto = false;
      sp.s = clamp(sp.s * Math.exp(-e.deltaY * 0.0015), 4, 240);
      if (!grow.playing) draw3D();
    }, { passive: false });
    spaceBtn.addEventListener('click', () => {
      sp.on = !sp.on;
      if (sp.on) {
        if (travel.on) stopTravel();
        if (st.playing) stopPlay();
        if (!grow.active) setupGrow();
        st.color = 'dir';
        sp.auto = true;
      }
      refresh();
    });

    function growLoop(ts) {
      const dt = grow.last ? Math.min(0.1, (ts - grow.last) / 1000) : 0;
      grow.last = ts;
      // 선 하나를 긋는 데 '1', 이미 그은 선을 따라 걷는 데는 그보다 짧은 시간이 든다
      grow.acc += dt * grow.speed;
      grow.batch = grow.drawn.length;
      while (grow.acc > 0 && !growDone()) {
        const a = grow.acts[grow.ai], rem = a.dur - grow.prog;
        if (grow.acc >= rem) { grow.acc -= rem; grow.prog = 0; finishAct(a); grow.ai++; }
        else { grow.prog += grow.acc; grow.acc = 0; }
      }
      // 자란 만큼 화면이 물러난다
      const target = clamp((Math.min(W, H) / 2 - 24) / (grow.radius + 1.6), 3, 70), f = 1 - Math.exp(-dt * 3);
      st.s += (target - st.s) * f;
      st.vx += (grow.ox - st.vx) * f; st.vy += (grow.oy - st.vy) * f;
      if (growDone()) { grow.playing = false; grow.acc = 0; }
      updateUI(); draw();
      if (grow.playing) grow.raf = requestAnimationFrame(growLoop);
    }
    function playGrow() {
      if (travel.on) stopTravel();
      if (st.playing) stopPlay();
      if (!grow.active || growDone()) setupGrow();
      grow.playing = true; grow.last = 0;
      cancelAnimationFrame(grow.raf);
      grow.raf = requestAnimationFrame(growLoop);
      refresh();
    }
    function pauseGrow() {
      grow.playing = false;
      cancelAnimationFrame(grow.raf); grow.raf = 0;
      refresh();
    }
    function exitGrow() {
      grow.playing = false;
      cancelAnimationFrame(grow.raf); grow.raf = 0;
      grow.active = false; grow.tiles = null; grow.verts = null; grow.edges = null;
      sp.on = false;
      st.s = S0; st.vx = 0; st.vy = 0;
      refresh();
    }
    function restartGrow() {
      const was = grow.playing;
      grow.playing = false; cancelAnimationFrame(grow.raf); grow.raf = 0;
      setupGrow();
      if (was) playGrow(); else refresh();
    }
    growBtn.addEventListener('click', () => (grow.playing ? pauseGrow() : playGrow()));
    growReset.addEventListener('click', () => { grow.playing = false; cancelAnimationFrame(grow.raf); grow.raf = 0; setupGrow(); refresh(); });
    growSpeedBtns.forEach(b => b.addEventListener('click', () => { grow.speed = Number(b.dataset.gspeed); refresh(); }));
    $('#axes-btn').addEventListener('click', () => { st.axes = !st.axes; refresh(); });

    function updateGrowUI() {
      growBtn.setAttribute('aria-pressed', String(grow.playing));
      growBtn.textContent = grow.playing ? '❚❚ 멈추기'
        : grow.active && growStarted() && !growDone() ? '▶ 계속 그리기' : '▶ 점에서부터 그리기';
      growReset.disabled = !grow.active;
      growSpeedBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.gspeed) === grow.speed)));
      $('#axes-btn').setAttribute('aria-pressed', String(st.axes));
      spaceBtn.setAttribute('aria-pressed', String(sp.on));
      pair.classList.toggle('is-split', sp.on);
      spaceCell.hidden = !sp.on;
      spaceCap.hidden = !sp.on;
      if (sp.on) {
        const N = st.N;
        const far = ' 그림이 커지면 3차원 그림도 뒤로 물러나서 납작한 판처럼 보여요. 아무리 멀리 가도 높이가 두 판 사이를 벗어나지 않기 때문이에요. 휠을 굴려 당겨 보면 계단이 다시 보여요.';
        spaceCap.innerHTML = N === 2
          ? '<strong>N=2</strong>: 정수 좌표가 2개라 평면에 다 담겨요. 숨은 방향이 없어서 3차원 그림도 납작해요.'
          : N === 3
            ? '<strong>N=3</strong>: 정수 좌표가 3개라 3차원 공간에 그대로 들어가요. 세 걸음 방향은 정육면체의 세 모서리처럼 서로 수직이에요. 무늬는 판(파란 두 면) 사이에 든 격자점을 바닥으로 떨어뜨린 그림자예요. 회색 점은 판 밖이라 쓰지 않는 격자점이에요. ‘위에서’를 누르면 왼쪽 무늬와 같은 모양이 돼요.' + far
            : '<strong>N=' + N + '</strong>: 정수 좌표가 ' + N + '개라 ' + N + '차원 공간의 점이에요. 3차원에는 다 담을 수 없어서, 평면 2방향에 숨은 방향 하나(숨은 자리 그림의 가로 위치)만 세로로 세웠어요. 높이가 판 밖으로 나가지 않는 것은 N=3과 같지만, 몇 층으로 딱 나뉘지 않아요.' + far
      }
      growOut.hidden = !grow.active;
      if (!grow.active) return;
      const N = st.N, V = grow.verts, nv = grow.nVerts, nh = grow.hidKeys.size, ns = grow.same.length - 1;
      const note = nv > 24 && nh * 4 < nv ? ' <span class="good">(더 늘지 않아요)</span>' : nh === nv && nv > 1 ? ' (점마다 하나씩 늘어요)' : '';
      let html = '그은 선 <b>' + fmt(grow.count) + '</b>개 · 꼭짓점 <b>' + fmt(nv) + '</b>개 · 닫힌 마름모 <b>' + fmt(grow.filled.length) + '</b>개' +
        '<br>숨은 자리: <b>' + fmt(nh) + '</b>군데' + note +
        '<br>처음 점과 숨은 자리가 같은 점: <b>' + fmt(ns) + '</b>개' + (ns > 0 ? ' (노란 점)' : '');
      // 지금 걸음: 출발 점과 도착 점의 좌표는 꼭 하나만 1 차이 난다
      const pp = penNow();
      if (pp) {
        const a = pp.a, A = V[a.from], B = V[a.to], j = grow.edges[a.k].j, sg = B.dK[j] - A.dK[j], col = dirColor2(j, N);
        const what = a.walk ? '이미 그은 선을 따라 걸어가요' : pp.done ? '마지막으로 그은 선' : '지금 긋는 선';
        html += '<br>' + what + ': <b style="color:' + col + '">' + (j + 1) + '번 방향' + (sg < 0 ? ' 거꾸로' : '') + '</b>' +
          ' → ' + ORD[j] + ' 좌표 ' + (sg > 0 ? '+1' : '−1') +
          '<br>출발 점: (' + A.dK.map(fk).join(', ') + ')' +
          '<br>도착 점: <b>(' + B.dK.map((c, n) => (n === j ? '<span style="color:' + col + '">' + fk(c) + '</span>' : fk(c))).join(', ') + ')</b>';
        if (!a.walk && !a.isNew) html += '<br>(이미 있던 점과 이어 마름모를 닫아요)';
        html += '<br>도착 점의 평면 위 자리: (' + fx(B.x - grow.ox) + ', ' + fx(B.y - grow.oy) + ')' +
          '<br>도착 점의 숨은 자리: (' + fx(B.h[0]) + ', ' + fx(B.h[1]) + ')' + (B.same ? ' <span class="good">처음 점과 같아요</span>' : '');
      }
      growOut.innerHTML = html;
    }

    /* ── 밀기 애니메이션 ── */
    let raf = 0, t0 = 0, base = 0;
    function loop(ts) {
      if (!t0) t0 = ts;
      st.t = clamp(Math.sin(base + (ts - t0) / 1000 * 0.35), -1, 1);
      viewCache = null;
      if (st.tool) refreshToolStateForT();
      refresh();
      raf = requestAnimationFrame(loop);
    }
    function startPlay() {
      st.playing = true; phPlay.setAttribute('aria-pressed', 'true'); phPlay.textContent = '❚❚ 멈추기';
      base = Math.asin(clamp(st.t, -1, 1)); t0 = 0;
      raf = requestAnimationFrame(loop);
    }
    function stopPlay() {
      st.playing = false; phPlay.setAttribute('aria-pressed', 'false'); phPlay.textContent = '▶ 저절로 밀기';
      cancelAnimationFrame(raf); raf = 0;
    }
    function refreshToolStateForT() {
      if (st.tool === 'overlay') {
        st.ocx = st.vx; st.ocy = st.vy;
        [st.ox, st.oy] = snapOffset(st.ox, st.oy);
      }
    }

    /* ── 사건 연결 ── */
    nSlider.addEventListener('input', () => {
      st.N = Number(nSlider.value);
      st.t = gammaParts(st.N).d ? st.t : 0;
      if (st.tool === 'overlay') { st.ovMsg = ''; [st.ox, st.oy] = snapOffset(st.ox, st.oy); }
      if (grow.active) { restartGrow(); return; }
      refresh();
    });
    phSlider.addEventListener('input', () => {
      if (st.playing) stopPlay();
      st.t = Number(phSlider.value);
      refreshToolStateForT();
      if (grow.active) { restartGrow(); return; }
      refresh();
    });
    phPlay.addEventListener('click', () => {
      if (st.playing) { stopPlay(); return; }
      if (grow.active) exitGrow();
      startPlay();
    });
    phZero.addEventListener('click', () => {
      if (st.playing) stopPlay();
      st.t = 0; refreshToolStateForT();
      if (grow.active) { restartGrow(); return; }
      refresh();
    });

    modeBtns.forEach(b => b.addEventListener('click', () => {
      st.mode = b.dataset.mode;
      if (st.mode !== 'tiles' && travel.on) stopTravel();
      if (st.mode !== 'tiles' && grow.active) { exitGrow(); st.mode = b.dataset.mode; }
      refresh();
    }));

    /* ── 끝없이 둘러보기: 화면이 한 방향으로 계속 나아가며 새 타일을 그린다 ── */
    const travel = { on: false, dist: 0, raf: 0, last: 0 };
    const TR_ANG = 0.37;   // 대칭 방향과 겹치지 않게 고른 각(약 21°)
    const TR_SPEED = 2.5;  // 1초에 나아가는 칸 수
    function travelLoop(ts) {
      const dt = travel.last ? Math.min(0.1, (ts - travel.last) / 1000) : 0;
      travel.last = ts;
      st.vx += Math.cos(TR_ANG) * TR_SPEED * dt;
      st.vy += Math.sin(TR_ANG) * TR_SPEED * dt;
      travel.dist += TR_SPEED * dt;
      refresh();
      travel.raf = requestAnimationFrame(travelLoop);
    }
    function startTravel() {
      if (grow.active) exitGrow();
      travel.on = true; travel.dist = 0; travel.last = 0;
      st.mode = 'tiles'; st.tool = null;
      travelBtn.setAttribute('aria-pressed', 'true'); travelBtn.textContent = '❚❚ 멈추기';
      cancelAnimationFrame(travel.raf);
      travel.raf = requestAnimationFrame(travelLoop);
    }
    function stopTravel() {
      travel.on = false;
      cancelAnimationFrame(travel.raf); travel.raf = 0;
      travelBtn.setAttribute('aria-pressed', 'false'); travelBtn.textContent = '▶ 끝없이 둘러보기';
      refresh();
    }
    travelBtn.addEventListener('click', () => (travel.on ? stopTravel() : startTravel()));
    colorBtns.forEach(b => b.addEventListener('click', () => { st.color = b.dataset.color; refresh(); }));
    rot.addEventListener('input', () => { st.rot = Number(rot.value); refresh(); });
    disorderBtn.addEventListener('click', () => { st.disorder = !st.disorder; refresh(); });

    toolBtns.forEach(b => b.addEventListener('click', () => {
      if (travel.on) stopTravel();
      if (grow.active) exitGrow();
      const tool = b.dataset.tool;
      st.tool = st.tool === tool ? null : tool;
      st.ovMsg = '';
      if (st.tool === 'overlay') {
        st.ocx = st.vx; st.ocy = st.vy;
        [st.ox, st.oy] = snapOffset(3.2, 1.7);
      }
      refresh();
    }));
    ovBest.addEventListener('click', () => {
      const b = findBest();
      if (!b) return;
      const pct = Math.round(b.f * 1000) / 10;
      st.ovMsg = pct >= 100
        ? '<span class="good">완전히 겹치는 자리를 찾았어요!</span> 이만큼 옮기면 무늬가 그대로 되풀이돼요.'
        : '가까운 곳(15칸 안)에는 원 안 전체가 딱 맞는 자리가 없었어요. 가장 잘 맞은 자리를 보여 줄게요.';
      animateOffset(b.ox, b.oy);
    });
    function animateOffset(tx, ty) {
      const sx = st.ox, sy = st.oy, start = performance.now(), dur = 450;
      function step(ts) {
        const k = clamp((ts - start) / dur, 0, 1), e = k * k * (3 - 2 * k);
        st.ox = sx + (tx - sx) * e; st.oy = sy + (ty - sy) * e;
        if (k < 1) { requestDraw(); requestAnimationFrame(step); }
        else { st.ox = tx; st.oy = ty; refresh(); }
      }
      requestAnimationFrame(step);
    }
    cntR.addEventListener('input', () => { st.countR = Number(cntR.value); refresh(); });

    // 끌기·확대
    const pointers = new Map();
    let drag = null, pinch = null;
    function startDrag(x, y) { drag = { x, y, vx: st.vx, vy: st.vy, ox: st.ox, oy: st.oy }; }
    cv.addEventListener('pointerdown', e => {
      if (st.mode !== 'tiles') return;
      if (travel.on) stopTravel();
      if (grow.playing) pauseGrow();
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) startDrag(e.clientX, e.clientY);
      else if (pointers.size === 2) {
        drag = null;
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: st.s };
      }
      cv.classList.add('is-dragging');
    });
    cv.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        st.s = clamp(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, sMin(), 90);
        requestDraw();
      } else if (drag) {
        const dx = (e.clientX - drag.x) / st.s, dy = (e.clientY - drag.y) / st.s;
        if (st.tool === 'overlay') {
          [st.ox, st.oy] = snapOffset(drag.ox + dx, drag.oy - dy);
          st.ovMsg = '';
          updateUI();
        } else {
          st.vx = drag.vx - dx; st.vy = drag.vy + dy;
          if (st.tool === 'count') updateUI();
        }
        requestDraw();
      }
    });
    function endPointer(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) { const p = [...pointers.values()][0]; startDrag(p.x, p.y); }
      if (pointers.size === 0) { drag = null; cv.classList.remove('is-dragging'); }
    }
    cv.addEventListener('pointerup', endPointer);
    cv.addEventListener('pointercancel', endPointer);
    cv.addEventListener('wheel', e => {
      if (st.mode !== 'tiles') return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (grow.playing) pauseGrow();
      const wx = st.vx + (mx - W / 2) / st.s, wy = st.vy - (my - H / 2) / st.s;
      st.s = clamp(st.s * Math.exp(-e.deltaY * 0.0015), sMin(), 90);
      if (st.tool !== 'overlay') { st.vx = wx - (mx - W / 2) / st.s; st.vy = wy + (my - H / 2) / st.s; }
      if (st.tool) updateUI();
      requestDraw();
    }, { passive: false });

    $('#zoom-in').addEventListener('click', () => { if (grow.playing) pauseGrow(); st.s = clamp(st.s * 1.25, sMin(), 90); refresh(); });
    $('#zoom-out').addEventListener('click', () => { if (grow.playing) pauseGrow(); st.s = clamp(st.s / 1.25, sMin(), 90); refresh(); });
    $('#zoom-reset').addEventListener('click', () => {
      if (grow.active) { exitGrow(); return; }
      st.s = S0; st.vx = 0; st.vy = 0;
      if (st.tool === 'overlay') { st.ocx = 0; st.ocy = 0; [st.ox, st.oy] = snapOffset(3.2, 1.7); st.ovMsg = ''; }
      refresh();
    });
    $('#fullscreen').addEventListener('click', () => {
      const el = $('#panel-plane');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    });
    if (!document.fullscreenEnabled) $('#fullscreen').hidden = true;

    function onShow() {
      updateUI();
      draw();
    }
    function onHide() { if (st.playing) stopPlay(); if (travel.on) stopTravel(); if (grow.playing) pauseGrow(); }

    return { draw: onShow, hide: onHide, requestDraw, spark: () => { if (!cntReadout.hidden) updateCount(); } };
  })();

  /* ═════════════════ ③ 준결정 키우기 ═════════════════
     씨앗(완전한 펜로즈 무늬 한 조각)의 빈 변에 마름모 조각을 하나씩 붙여 키운다.
     꼭짓점 규칙: 완전한 펜로즈 무늬에서 실제로 나오는 '꼭짓점 둘레 모양'(+ 꼭짓점 표시 4종류)의 일부여야 한다.
     붙이는 규칙 세 가지: 아무렇게나 / 규칙만 지키며 아무 데나 / 맞는 조각이 한 가지뿐인 자리부터(Onoda 외 1988).
     진짜 펜로즈 조건: 방향이 180°·j/5이므로 이동값의 '번갈아 더한 합'(γ0−γ1+γ2−γ3+γ4)이 0이어야 한다. */
  const Grow = (function () {
    const cv = $('#kg-canvas'), statusEl = $('#kg-status'), playBtn = $('#kg-play'), resetBtn = $('#kg-reset');
    const detBtn = $('#kg-detach'), readout = $('#kg-readout'), modeNote = $('#kg-mode-note');
    const modeBtns = $$('[data-kmode]'), speedBtns = $$('[data-kspeed]');
    const N = 5, RMAX = 15, SEED_R = 1.6, DETACH_P = 0.8, CONTACT_W = 8;
    const E5 = [], HD = [];
    for (let j = 0; j < N; j++) {
      E5.push([Math.cos(Math.PI * j / N), Math.sin(Math.PI * j / N)]);
      HD.push([Math.cos(Math.PI * 3 * j / N), Math.sin(Math.PI * 3 * j / N)]);
    }
    const COL_THIN = 'rgb(255,220,170)', COL_THICK = 'rgb(255,150,60)';
    const RED = '#ff6b6b', YEL = '#ffd43b';
    const MODE_NOTE = {
      free: '빈 변 아무 데나, 겹치지만 않으면 어떤 조각이든 붙여요. 이웃과 맞는지는 보지 않아요.',
      rule: '꼭짓점 규칙을 지키는 조각만 붙여요. 붙일 자리와 조각은 무작위로 골라요. 맞는 조각이 하나도 없는 변은 빨간 선(막힌 자리)으로 남아요.',
      forced: '맞는 조각이 딱 한 가지뿐인 자리를 먼저 채워요. 그런 자리가 없을 때만 무작위로 골라요(노란 점).'
    };

    // ── 수학: 진짜 펜로즈 이동값, 다중 격자, 꼭짓점 규칙 ──
    function penroseGamma() {
      const r = seeded(20261208 + N * 97);
      let g = Array.from({ length: N }, () => r() - 0.5);
      const alt = g.reduce((s, v, i) => s + (i % 2 ? -v : v), 0);
      return g.map((v, i) => v - alt / N * (i % 2 ? -1 : 1));
    }
    function genTiles5(gam, R) {
      const e = E5, sc = 2 / N;
      let offx = 0, offy = 0;
      for (let i = 0; i < N; i++) { offx += (gam[i] + 0.5) * e[i][0]; offy += (gam[i] + 0.5) * e[i][1]; }
      const xc = -offx * sc, yc = -offy * sc, rx = R * sc + 2.2, rx2 = rx * rx, R2 = R * R;
      const out = [];
      for (let j = 0; j < N; j++) {
        const ej = e[j], pj = xc * ej[0] + yc * ej[1] + gam[j];
        for (let k = j + 1; k < N; k++) {
          const ek = e[k], det = ej[0] * ek[1] - ek[0] * ej[1], pk = xc * ek[0] + yc * ek[1] + gam[k];
          const hx = (ej[0] + ek[0]) / 2, hy = (ej[1] + ek[1]) / 2;
          for (let nj = Math.ceil(pj - rx); nj <= Math.floor(pj + rx); nj++) {
            const cj = nj - gam[j];
            for (let nk = Math.ceil(pk - rx); nk <= Math.floor(pk + rx); nk++) {
              const ck = nk - gam[k];
              const x = (cj * ek[1] - ck * ej[1]) / det, y = (ej[0] * ck - ek[0] * cj) / det;
              if ((x - xc) ** 2 + (y - yc) ** 2 > rx2) continue;
              let bx = 0, by = 0;
              const K = new Array(N);
              for (let i = 0; i < N; i++) {
                K[i] = i === j ? nj : i === k ? nk : Math.ceil(x * e[i][0] + y * e[i][1] + gam[i]);
                bx += K[i] * e[i][0]; by += K[i] * e[i][1];
              }
              const tx = bx + hx, ty = by + hy;
              if (tx * tx + ty * ty > R2) continue;
              out.push({ K, j, k, cx: tx, cy: ty });
            }
          }
        }
      }
      return out;
    }
    const kkey = K => K.join(',');
    const kplus = (K, j, s) => { const L = K.slice(); L[j] += s; return L; };
    const posOf = K => { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += K[i] * E5[i][0]; y += K[i] * E5[i][1]; } return [x, y]; };
    const hidOf = K => { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += K[i] * HD[i][0]; y += K[i] * HD[i][1]; } return [x, y]; };
    const idxOf = K => K[0] - K[1] + K[2] - K[3] + K[4];   // 꼭짓점 표시(완전한 무늬에서는 4종류)
    // 꼭짓점 둘레 각 하나의 번호: 시작 칸 s(36° 단위), 너비 w(36° 몇 개)
    const cid = (s, w) => (s % 10) * 5 + w;
    function tileGeom(B, a, b) {
      const Ka = kplus(B, a, 1), Kab = kplus(Ka, b, 1), Kb = kplus(B, b, 1), w1 = b - a, w2 = a + 5 - b;
      return { Ks: [B, Ka, Kab, Kb], cs: [cid(a, w1), cid(b, w2), cid(a + 5, w1), cid(b + 5, w2)] };
    }
    // 네 변: [아래쪽 끝, 방향, 마름모가 있는 쪽(+1 왼쪽, −1 오른쪽)]
    const tileEdges = (B, a, b) => [[B, a, 1], [kplus(B, b, 1), a, -1], [B, b, -1], [kplus(B, a, 1), b, 1]];
    const bitsAdd = (lo, hi, c) => (c < 30 ? [lo | (1 << c), hi] : [lo, hi | (1 << (c - 30))]);

    function buildAtlas(tiles) {
      const vm = new Map();
      for (const t of tiles) {
        const g = tileGeom(t.K, t.j, t.k);
        g.Ks.forEach((K, i) => {
          const key = kkey(K);
          let v = vm.get(key);
          if (!v) vm.set(key, (v = { K, cs: [] }));
          v.cs.push(g.cs[i]);
        });
      }
      const legal = new Set(), full = new Set();
      for (const v of vm.values()) {
        if (v.cs.reduce((s, c) => s + (c % 5), 0) !== 10) continue;
        const I = idxOf(v.K), cs = v.cs.slice().sort((p, q) => p - q), fk = I + '|' + cs.join('.');
        if (full.has(fk)) continue;
        full.add(fk);
        for (let m = 1; m < (1 << cs.length); m++) {
          let lo = 0, hi = 0;
          for (let i = 0; i < cs.length; i++) if (m & (1 << i)) [lo, hi] = bitsAdd(lo, hi, cs[i]);
          legal.add(I + ':' + lo + ':' + hi);
        }
      }
      return legal;
    }
    function hull(P) {
      P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], up = [];
      for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-9) lo.pop(); lo.push(p); }
      for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 1e-9) up.pop(); up.push(p); }
      return lo.slice(0, -1).concat(up.slice(0, -1));
    }
    function insidePoly(poly, x, y, tol) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1];
        if ((ex * (y - a[1]) - ey * (x - a[0])) / Math.hypot(ex, ey) < -tol) return false;
      }
      return true;
    }
    function overlap(P, Q) {
      for (const poly of [P, Q]) {
        for (let i = 0; i < 4; i++) {
          const a = poly[i], b = poly[(i + 1) % 4], nx = a[1] - b[1], ny = b[0] - a[0];
          let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
          for (const p of P) { const d = p[0] * nx + p[1] * ny; if (d < p0) p0 = d; if (d > p1) p1 = d; }
          for (const p of Q) { const d = p[0] * nx + p[1] * ny; if (d < q0) q0 = d; if (d > q1) q1 = d; }
          if (p1 <= q0 + 1e-7 || q1 <= p0 + 1e-7) return false;
        }
      }
      return true;
    }

    let base = null;   // { legal, seedTiles, wins: {표시: 껍질}, wc: 창 가운데 }
    function prepare() {
      if (base) return base;
      const gam = penroseGamma();
      const legal = buildAtlas(genTiles5(gam, 40));
      const seedTiles = genTiles5(gam, 3).filter(t => t.cx * t.cx + t.cy * t.cy <= SEED_R * SEED_R);
      // 숨은 자리 창: 완전한 무늬의 숨은 자리를 표시별로 모아 볼록 껍질(오각형)로
      const byI = {}, seen = new Set();
      let sx = 0, sy = 0, sn = 0;
      for (const t of genTiles5(gam, 30)) {
        for (const K of tileGeom(t.K, t.j, t.k).Ks) {
          const key = kkey(K);
          if (seen.has(key)) continue;
          seen.add(key);
          const h = hidOf(K), I = idxOf(K);
          (byI[I] = byI[I] || []).push(h);
          sx += h[0]; sy += h[1]; sn++;
        }
      }
      const wins = {};
      for (const I in byI) wins[I] = hull(byI[I]);
      return (base = { legal, seedTiles, wins, wc: [sx / sn, sy / sn] });
    }

    // ── 키우는 엔진 ──
    function createGrowth(rnd) {
      const { legal } = prepare();
      const verts = new Map(), tiles = new Map(), edges = new Map(), boundary = new Set(), grid = new Map(), cache = new Map();
      let nextId = 1, nBad = 0, rad = SEED_R;
      const stats = { added: 0, forced: 0, guess: 0, detached: 0 };
      const ekey = (K, j) => kkey(K) + '>' + j;
      const gkey = (x, y) => Math.floor(x / 2) + ',' + Math.floor(y / 2);
      const partialOK = (I, lo, hi) => legal.has(I + ':' + lo + ':' + hi);
      const vertexBad = v => v.n > 0 && !partialOK(v.I, v.lo, v.hi);
      function canPlace(poly, cx, cy) {
        const gx = Math.floor(cx / 2), gy = Math.floor(cy / 2);
        for (let a = gx - 1; a <= gx + 1; a++) for (let b = gy - 1; b <= gy + 1; b++) {
          const arr = grid.get(a + ',' + b);
          if (arr) for (const id of arr) if (overlap(poly, tiles.get(id).poly)) return false;
        }
        return true;
      }
      function invalidate(cx, cy) {
        for (const k of cache.keys()) { const e = edges.get(k); if (!e || (e.mx - cx) ** 2 + (e.my - cy) ** 2 < 9) cache.delete(k); }
      }
      function setBad(v) { const nb = vertexBad(v); if (nb !== v.bad) { v.bad = nb; nBad += nb ? 1 : -1; } }
      function addTile(B, a, b, kind) {
        const g = tileGeom(B, a, b), poly = g.Ks.map(posOf);
        const cx = (poly[0][0] + poly[2][0]) / 2, cy = (poly[0][1] + poly[2][1]) / 2;
        const t = { id: nextId++, B, a, b, Ks: g.Ks, cs: g.cs, keys: g.Ks.map(kkey), poly, cx, cy, kind, thick: (b - a === 2 || b - a === 3) };
        tiles.set(t.id, t);
        const gk = gkey(cx, cy);
        let arr = grid.get(gk);
        if (!arr) grid.set(gk, (arr = []));
        arr.push(t.id);
        g.Ks.forEach((K, i) => {
          let v = verts.get(t.keys[i]);
          if (!v) { const p = posOf(K); verts.set(t.keys[i], (v = { key: t.keys[i], K, x: p[0], y: p[1], h: hidOf(K), I: idxOf(K), lo: 0, hi: 0, n: 0, bad: false })); }
          [v.lo, v.hi] = bitsAdd(v.lo, v.hi, g.cs[i]);
          v.n++;
          setBad(v);
        });
        for (const [K, j, side] of tileEdges(B, a, b)) {
          const k = ekey(K, j);
          let e = edges.get(k);
          if (!e) { const p = posOf(K); edges.set(k, (e = { key: k, K, j, L: 0, R: 0, mx: p[0] + E5[j][0] / 2, my: p[1] + E5[j][1] / 2 })); }
          if (side > 0) e.L = t.id; else e.R = t.id;
          if (e.L && e.R) boundary.delete(k); else boundary.add(k);
        }
        rad = Math.max(rad, Math.hypot(cx, cy) + 1);
        invalidate(cx, cy);
        return t;
      }
      function removeTile(t) {
        tiles.delete(t.id);
        const arr = grid.get(gkey(t.cx, t.cy));
        arr.splice(arr.indexOf(t.id), 1);
        t.Ks.forEach((K, i) => {
          const v = verts.get(t.keys[i]), c = t.cs[i];
          if (c < 30) v.lo &= ~(1 << c); else v.hi &= ~(1 << (c - 30));
          v.n--;
          setBad(v);
          if (v.n === 0) verts.delete(t.keys[i]);
        });
        for (const [K, j, side] of tileEdges(t.B, t.a, t.b)) {
          const k = ekey(K, j), e = edges.get(k);
          if (side > 0) e.L = 0; else e.R = 0;
          if (!e.L && !e.R) { edges.delete(k); boundary.delete(k); } else boundary.add(k);
        }
        invalidate(t.cx, t.cy);
      }
      // 놓으면 새로 규칙을 어기게 되는 꼭짓점 수
      function costOf(g) {
        let c = 0;
        g.Ks.forEach((K, i) => {
          const v = verts.get(kkey(K));
          if (v && v.bad) return;
          const [lo, hi] = bitsAdd(v ? v.lo : 0, v ? v.hi : 0, g.cs[i]);
          if (!partialOK(idxOf(K), lo, hi)) c++;
        });
        return c;
      }
      // 경계 변 하나에 붙일 수 있는 조각들(화면 밖 조각도 '맞는 조각 수'를 셀 때는 넣는다)
      function candidates(e) {
        const empty = e.L ? -1 : 1, out = [];
        for (let k = 0; k < N; k++) {
          if (k === e.j) continue;
          for (const s of [1, -1]) {
            if ((k > e.j ? s : -s) !== empty) continue;
            const B = s > 0 ? e.K : kplus(e.K, k, -1), a = Math.min(e.j, k), b = Math.max(e.j, k);
            const g = tileGeom(B, a, b), poly = g.Ks.map(posOf);
            const cx = (poly[0][0] + poly[2][0]) / 2, cy = (poly[0][1] + poly[2][1]) / 2;
            if (!canPlace(poly, cx, cy)) continue;
            let contact = 0;
            for (const [K2, j2] of tileEdges(B, a, b)) if (edges.has(ekey(K2, j2))) contact++;
            out.push({ B, a, b, cost: costOf(g), contact, inside: cx * cx + cy * cy <= RMAX * RMAX });
          }
        }
        return out;
      }
      function info(k) {
        let c = cache.get(k);
        if (!c) {
          const cs = candidates(edges.get(k));
          c = { cs, nOk: cs.reduce((n, x) => n + (x.cost === 0 ? 1 : 0), 0) };
          cache.set(k, c);
        }
        return c;
      }
      // 이웃 변이 많이 닿는 자리(오목한 곳)일수록 잘 붙는다: 닿는 변이 하나 늘 때마다 8배
      function pick(list) {
        let s = 0;
        for (const c of list) s += Math.pow(CONTACT_W, c.contact - 1);
        let r = rnd() * s;
        for (const c of list) { r -= Math.pow(CONTACT_W, c.contact - 1); if (r <= 0) return c; }
        return list[list.length - 1];
      }
      function step(mode) {
        const all = [], ok = [], forced = [];
        for (const k of boundary) {
          const { cs, nOk } = info(k);
          for (const c of cs) { if (!c.inside) continue; all.push(c); if (c.cost === 0) ok.push(c); }
          if (nOk === 1) for (const c of cs) if (c.cost === 0 && c.inside) forced.push(c);
        }
        let c, kind;
        if (mode === 'free') { if (!all.length) return null; c = pick(all); kind = 'free'; }
        else if (mode === 'forced' && forced.length) { c = pick(forced); kind = 'forced'; }
        else { if (!ok.length) return null; c = pick(ok); kind = 'guess'; }
        stats.added++;
        if (kind === 'forced') stats.forced++; else if (mode === 'forced') stats.guess++;
        return addTile(c.B, c.a, c.b, kind);
      }
      function deadEdges() { const out = []; for (const k of boundary) if (info(k).nOk === 0) out.push(edges.get(k)); return out; }
      // 떨어졌다 다시 붙기: 막힌 자리에 닿은 조각 하나를 떼어 낸다(씨앗은 그대로)
      function detachOne() {
        const dead = deadEdges();
        if (!dead.length) return false;
        const e = dead[Math.floor(rnd() * dead.length)], t = tiles.get(e.L || e.R);
        if (!t || t.kind === 'seed') return false;
        removeTile(t);
        stats.detached++;
        return true;
      }
      for (const t of base.seedTiles) addTile(t.K, t.j, t.k, 'seed');
      return { verts, tiles, stats, step, deadEdges, detachOne, get nBad() { return nBad; }, get rad() { return rad; } };
    }

    // ── 상태와 화면 ──
    const ks = { mode: 'forced', speed: 4, detach: false, playing: false, g: null, rnd: null, raf: 0, last: 0, acc: 0, end: '', s: 40, newest: null, run: 0 };
    let W = 0, H = 0;

    function reset() {
      ks.playing = false; cancelAnimationFrame(ks.raf); ks.raf = 0;
      ks.run++;
      ks.rnd = seeded((Date.now() ^ (ks.run * 2654435761)) >>> 0);
      ks.g = createGrowth(ks.rnd);
      ks.end = ''; ks.newest = null; ks.acc = 0;
    }
    function loop(ts) {
      const dt = ks.last ? Math.min(0.1, (ts - ks.last) / 1000) : 0;
      ks.last = ts;
      ks.acc += dt * ks.speed;
      const t0 = performance.now();
      while (ks.acc >= 1 && performance.now() - t0 < 12) {
        ks.acc -= 1;
        const t = ks.g.step(ks.mode);
        if (!t) { ks.end = ks.g.rad >= RMAX - 0.5 ? 'full' : 'stuck'; break; }
        ks.newest = t;
        if (ks.detach && ks.rnd() < DETACH_P && ks.g.detachOne() && ks.newest && !ks.g.tiles.has(ks.newest.id)) ks.newest = null;
      }
      if (ks.acc > 3) ks.acc = 3;
      if (ks.end) { ks.playing = false; ks.acc = 0; }
      draw();
      if (ks.playing) ks.raf = requestAnimationFrame(loop);
    }
    function play() {
      prepare();
      if (!ks.g || ks.end) reset();
      ks.playing = true; ks.last = 0;
      cancelAnimationFrame(ks.raf);
      ks.raf = requestAnimationFrame(loop);
      draw();
    }
    function pause() { ks.playing = false; cancelAnimationFrame(ks.raf); ks.raf = 0; draw(); }

    function drawHidden(ctx) {
      const g = ks.g, { wins, wc } = base;
      const P = panelSize(), px = W - P - 12, py = H - P - 12;
      let mx = 0, my = 0, n = 0;
      for (const v of g.verts.values()) { mx += v.h[0]; my += v.h[1]; n++; }
      mx /= n; my /= n;
      let spread = 0;
      for (const v of g.verts.values()) spread = Math.max(spread, Math.hypot(v.h[0] - mx, v.h[1] - my));
      const sc = (P - 20) / (2 * Math.max(1.75, spread + 0.1)), dx = mx - wc[0], dy = my - wc[1];
      const hp = (x, y) => [px + P / 2 + (x - mx) * sc, py + P / 2 - (y - my) * sc];
      ctx.fillStyle = SCREEN; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px - 8, py - 28, P + 16, P + 36, 10); else ctx.rect(px - 8, py - 28, P + 16, P + 36);
      ctx.fill(); ctx.stroke();
      // 완전한 무늬라면 숨은 자리가 들어갈 곳(오각형 창 4개). 지금 점들의 가운데에 맞춰 놓는다
      ctx.save();
      ctx.beginPath(); ctx.rect(px, py, P, P); ctx.clip();
      for (const I in wins) {
        ctx.beginPath();
        wins[I].forEach((p, i) => { const [x, y] = hp(p[0] + dx, p[1] + dy); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.stroke();
      }
      let out = 0;
      const blue = new Path2D(), red = new Path2D(), rr = clamp(sc * 0.035, 1.3, 2.4);
      for (const v of g.verts.values()) {
        const win = wins[v.I], inside = win && insidePoly(win, v.h[0] - dx, v.h[1] - dy, 0.04);
        if (!inside) out++;
        const [x, y] = hp(v.h[0], v.h[1]), path = inside ? blue : red;
        path.moveTo(x + rr, y); path.arc(x, y, rr, 0, TAU);
      }
      ctx.fillStyle = 'rgba(150,205,255,.9)'; ctx.fill(blue);
      ctx.fillStyle = RED; ctx.fill(red);
      ctx.restore();
      label(ctx, '숨은 자리', px, py - 10, { size: 12, weight: 800, color: 'rgba(233,236,245,.85)' });
      label(ctx, out ? '창 밖 ' + fmtN(out) + '개' : '모두 창 안', px + P, py - 10, { size: 12, weight: 800, color: out ? RED : '#8ce99a', align: 'right' });
      return { out, spread };
    }
    const fmtN = n => n.toLocaleString('ko-KR');
    const panelSize = () => Math.round(clamp(Math.min(W, H) * 0.32, 110, 210));

    let last = { out: 0, spread: 0, dead: 0 };
    function draw() {
      const f = fitCanvas(cv), ctx = f.ctx;
      W = f.w; H = f.h;
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, W, H);
      prepare();
      if (!ks.g) reset();
      const g = ks.g;
      const tgt = (Math.min(W, H) / 2 - 16) / (g.rad + 0.6);
      ks.s = ks.playing ? Math.min(tgt, ks.s + (tgt - ks.s) * 0.08) : tgt;
      // 넓은 화면이면 무늬를 숨은 자리 그림 왼쪽 빈 곳의 가운데에 놓는다
      const s = ks.s, left = (W - panelSize() - 24) / 2, ox = left >= (g.rad + 0.6) * s + 8 ? left : W / 2, oy = H / 2;
      const X = x => ox + x * s, Y = y => oy - y * s;
      const trace = (path, t) => { t.poly.forEach((p, i) => (i ? path.lineTo(X(p[0]), Y(p[1])) : path.moveTo(X(p[0]), Y(p[1])))); path.closePath(); };
      const thin = new Path2D(), thick = new Path2D(), seedP = new Path2D();
      for (const t of g.tiles.values()) { trace(t.thick ? thick : thin, t); if (t.kind === 'seed') trace(seedP, t); }
      ctx.fillStyle = COL_THIN; ctx.fill(thin);
      ctx.fillStyle = COL_THICK; ctx.fill(thick);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = SCREEN; ctx.lineWidth = clamp(s * 0.05, 0.6, 1.6);
      ctx.stroke(thin); ctx.stroke(thick);
      ctx.strokeStyle = YEL; ctx.lineWidth = 2; ctx.stroke(seedP);
      // 골라서 붙인 자리(한 가지뿐인 자리부터에서 무작위로 고른 곳)
      if (ks.mode === 'forced') {
        const dots = new Path2D(), r = clamp(s * 0.2, 3.5, 6.5);
        for (const t of g.tiles.values()) if (t.kind === 'guess') { dots.moveTo(X(t.cx) + r, Y(t.cy)); dots.arc(X(t.cx), Y(t.cy), r, 0, TAU); }
        ctx.strokeStyle = 'rgba(11,16,32,.95)'; ctx.lineWidth = 2.4; ctx.stroke(dots);
        ctx.fillStyle = YEL; ctx.fill(dots);
      }
      // 막힌 자리: 맞는 조각이 하나도 없는 빈 변
      const dead = ks.mode === 'free' ? [] : g.deadEdges();
      if (dead.length) {
        const p = new Path2D();
        for (const e of dead) { const a = posOf(e.K), b = [a[0] + E5[e.j][0], a[1] + E5[e.j][1]]; p.moveTo(X(a[0]), Y(a[1])); p.lineTo(X(b[0]), Y(b[1])); }
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = clamp(s * 0.16, 3, 6); ctx.stroke(p);
        ctx.strokeStyle = RED; ctx.lineWidth = clamp(s * 0.09, 1.8, 3.5); ctx.stroke(p);
      }
      // 규칙을 어긴 꼭짓점
      if (g.nBad) {
        const p = new Path2D(), r = clamp(s * 0.07, 1.6, 3.5);
        for (const v of g.verts.values()) if (v.bad) { p.moveTo(X(v.x) + r, Y(v.y)); p.arc(X(v.x), Y(v.y), r, 0, TAU); }
        ctx.strokeStyle = 'rgba(11,16,32,.9)'; ctx.lineWidth = 1.4; ctx.stroke(p);
        ctx.fillStyle = RED; ctx.fill(p);
      }
      if (ks.newest && g.tiles.has(ks.newest.id) && ks.playing) {
        const p = new Path2D(); trace(p, ks.newest);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.stroke(p);
      }
      const h = drawHidden(ctx);
      last = { out: h.out, spread: h.spread, dead: dead.length };
      updateUI();
    }

    function updateUI() {
      const g = ks.g, st = g.stats;
      modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kmode === ks.mode)));
      speedBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.kspeed) === ks.speed)));
      detBtn.setAttribute('aria-pressed', String(ks.detach));
      modeNote.textContent = MODE_NOTE[ks.mode];
      playBtn.textContent = ks.playing ? '❚❚ 멈추기' : st.added && !ks.end ? '▶ 계속 키우기' : '▶ 키우기';
      playBtn.setAttribute('aria-pressed', String(ks.playing));
      const lines = ['붙은 조각 <b>' + fmtN(g.tiles.size) + '</b>개' + (st.detached ? ' · 떨어진 조각 ' + fmtN(st.detached) + '개' : '')];
      if (ks.mode === 'free' || g.nBad) lines.push('규칙을 어긴 꼭짓점: <b>' + fmtN(g.nBad) + '</b>개');
      if (ks.mode !== 'free') lines.push('막힌 자리(맞는 조각이 하나도 없는 변): <b>' + fmtN(last.dead) + '</b>개' + (last.dead ? '' : ' <span class="good">(없어요)</span>'));
      if (ks.mode === 'forced') lines.push('한 가지뿐인 자리에 붙임 ' + fmtN(st.forced) + '번 · 골라서 붙임 <b>' + fmtN(st.guess) + '</b>번(노란 점)');
      lines.push('숨은 자리가 퍼진 정도: <b>' + last.spread.toFixed(2) + '</b> (완전한 무늬는 1.6쯤)');
      readout.innerHTML = lines.join('<br>');
      statusEl.innerHTML = ks.end === 'full'
          ? (last.dead ? '<strong>화면 끝(반지름 15칸)까지 자랐지만, 막힌 자리 ' + fmtN(last.dead) + '개가 틈과 구멍으로 남았어요.</strong> 이 틈은 끝내 메울 수 없어요.'
            : g.nBad ? '<strong>화면 끝(반지름 15칸)까지 자랐지만, 규칙을 어긴 꼭짓점이 ' + fmtN(g.nBad) + '개예요.</strong>'
            : '<strong>다 자랐어요.</strong> 막힌 자리 없이 화면 끝(반지름 15칸)까지 채웠어요.') + ' ‘처음부터 다시’를 누르면 다른 무작위 수로 다시 키워요.'
        : ks.end === 'stuck' ? '<strong>더 붙일 맞는 조각이 없어서 멈췄어요.</strong> 남은 빈 변은 모두 막힌 자리예요.'
        : ks.playing ? '자라는 중이에요. 하얀 테두리가 방금 붙은 조각이에요.'
        : st.added ? '멈췄어요. ‘▶ 계속 키우기’를 누르면 이어서 자라요.'
        : '가운데 노란 테두리가 씨앗(완전한 펜로즈 무늬 한 조각)이에요. 붙이는 규칙을 고르고 ‘▶ 키우기’를 누르세요.';
    }

    playBtn.addEventListener('click', () => (ks.playing ? pause() : play()));
    resetBtn.addEventListener('click', () => { reset(); draw(); });
    modeBtns.forEach(b => b.addEventListener('click', () => {
      if (ks.mode === b.dataset.kmode) return;
      ks.mode = b.dataset.kmode;
      const was = ks.playing;
      reset();
      if (was) play(); else draw();
    }));
    speedBtns.forEach(b => b.addEventListener('click', () => { ks.speed = Number(b.dataset.kspeed); updateUI(); }));
    detBtn.addEventListener('click', () => { ks.detach = !ks.detach; updateUI(); });

    return { draw, hide: () => { if (ks.playing) pause(); } };
  })();

  /* ═════════════════ ④ 원자로 만들기 ═════════════════
     원자 한 종류 500개가 서로 끌고 밀며 움직인다(분자 동역학). 두 원자 사이 에너지는 레너드-존스-가우스 모양(우물 하나 또는 둘).
     Engel·Trebin(2007, PRL 98, 225505): 우물 거리 1.52, 깊이 1.8, 폭 σ² = 0.02 이면 10겹 준결정이 저절로 생긴다.
  */
  const Atoms = (function () {
    // 원자 세 종류. V(r) = 1/r¹² − 2/r⁶ − ε·exp(−(r−r₀)²/(2σ²)), σ² = 0.02 (Engel·Trebin 2007)
    const TYPES = {
      one: { eps: 0, r0: 1.52, T: 0.30, m: 6, lo: 0.8, hi: 1.35, bond: 1.25 },
      sq:  { eps: 1.1, r0: 1.40, T: 0.40, m: 4, lo: 0.8, hi: 1.2, bond: 1.2 },
      dec: { eps: 1.8, r0: 1.52, T: 0.47, m: 10, lo: 1.3, hi: 1.75, bond: 1.2 },
    };
    const N_AT = 500, DT = 0.01, GAMMA = 0.3, RC = 2.5, SKIN = 0.35, S2 = 0.02;

    function potential(type) {
      const { eps, r0 } = type;
      const U = r => Math.pow(r, -12) - 2 * Math.pow(r, -6) - eps * Math.exp(-(r - r0) * (r - r0) / (2 * S2));
      const dU = r => -12 * Math.pow(r, -13) + 12 * Math.pow(r, -7) + eps * (r - r0) / S2 * Math.exp(-(r - r0) * (r - r0) / (2 * S2));
      return { U, dU, shift: U(RC) };
    }

    // 분자 동역학: 뉴턴 운동 + 열에 의한 무작위 흔들림(랑주뱅), 압력이 0이 되게 상자 크기를 맞춘다. 상자는 주기 경계.
    function createSim(type, rnd) {
      const N = N_AT, RC2 = RC * RC, RL = RC + SKIN, RL2 = RL * RL;
      const { U, dU, shift } = potential(type);
      const R2MIN = 0.25, TN = 8192, dr2 = (RC2 - R2MIN) / TN;
      const tU = new Float64Array(TN + 2), tF = new Float64Array(TN + 2);
      for (let k = 0; k <= TN + 1; k++) { const r = Math.sqrt(R2MIN + k * dr2); tU[k] = U(r) - shift; tF[k] = -dU(r) / r; }
      const x = new Float64Array(N), y = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N);
      const fx = new Float64Array(N), fy = new Float64Array(N), x0 = new Float64Array(N), y0 = new Float64Array(N);
      let L = Math.sqrt(N / 0.78), nbr = new Int32Array(N * 24), start = new Int32Array(N + 1), epot = 0, vir = 0, steps = 0;
      const wrap = d => (d > L / 2 ? d - L : d < -L / 2 ? d + L : d);
      function buildList() {
        const nc = Math.max(3, Math.floor(L / RL)), cs = L / nc;
        const head = new Int32Array(nc * nc).fill(-1), next = new Int32Array(N), cell = new Int32Array(N);
        for (let i = 0; i < N; i++) {
          const cx = Math.min(nc - 1, Math.floor(x[i] / cs)), cy = Math.min(nc - 1, Math.floor(y[i] / cs));
          cell[i] = cy * nc + cx; next[i] = head[cell[i]]; head[cell[i]] = i;
        }
        let p = 0;
        for (let i = 0; i < N; i++) {
          start[i] = p;
          const cx = cell[i] % nc, cy = (cell[i] - cx) / nc;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const c = ((cy + dy + nc) % nc) * nc + (cx + dx + nc) % nc;
            for (let j = head[c]; j >= 0; j = next[j]) {
              if (j <= i) continue;
              const ddx = wrap(x[j] - x[i]), ddy = wrap(y[j] - y[i]);
              if (ddx * ddx + ddy * ddy < RL2) {
                if (p >= nbr.length) { const nn = new Int32Array(nbr.length * 2); nn.set(nbr); nbr = nn; }
                nbr[p++] = j;
              }
            }
          }
          x0[i] = x[i]; y0[i] = y[i];
        }
        start[N] = p;
      }
      function forces() {
        fx.fill(0); fy.fill(0);
        let e = 0, w = 0;
        const h = L / 2;
        for (let i = 0; i < N; i++) {
          const xi = x[i], yi = y[i];
          for (let q = start[i], qe = start[i + 1]; q < qe; q++) {
            const j = nbr[q];
            let ddx = x[j] - xi, ddy = y[j] - yi;
            if (ddx > h) ddx -= L; else if (ddx < -h) ddx += L;
            if (ddy > h) ddy -= L; else if (ddy < -h) ddy += L;
            const r2 = ddx * ddx + ddy * ddy;
            if (r2 >= RC2) continue;
            let u, f;
            if (r2 < R2MIN) { const r = Math.sqrt(r2); u = U(r) - shift; f = -dU(r) / r; }
            else { const t = (r2 - R2MIN) / dr2, k = t | 0, s = t - k; u = tU[k] + (tU[k + 1] - tU[k]) * s; f = tF[k] + (tF[k + 1] - tF[k]) * s; }
            e += u; w += f * r2;
            fx[i] -= f * ddx; fy[i] -= f * ddy; fx[j] += f * ddx; fy[j] += f * ddy;
          }
        }
        epot = e; vir = w;
      }
      let spare = null;
      function gauss() {
        if (spare !== null) { const g = spare; spare = null; return g; }
        let u, v, s;
        do { u = 2 * rnd() - 1; v = 2 * rnd() - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
        const k = Math.sqrt(-2 * Math.log(s) / s);
        spare = v * k; return u * k;
      }
      // 처음: 상자 안에 무작위로 흩어 놓는다(서로 0.85보다 가깝지 않게)
      for (let placed = 0, tries = 0; placed < N; ) {
        if (++tries > N * 20000) throw new Error('atoms init');
        const px = rnd() * L, py = rnd() * L;
        let ok = true;
        for (let j = 0; j < placed && ok; j++) { const dx = wrap(x[j] - px), dy = wrap(y[j] - py); if (dx * dx + dy * dy < 0.7225) ok = false; }
        if (ok) { x[placed] = px; y[placed] = py; placed++; }
      }
      buildList(); forces();
      function kinT() { let k = 0; for (let i = 0; i < N; i++) k += vx[i] * vx[i] + vy[i] * vy[i]; return k / (2 * N); }
      function step(T) {
        const h = DT / 2, c1 = Math.exp(-GAMMA * DT), c2 = Math.sqrt((1 - c1 * c1) * T);
        let maxd = 0;
        for (let i = 0; i < N; i++) {
          vx[i] += h * fx[i]; vy[i] += h * fy[i];
          x[i] += h * vx[i]; y[i] += h * vy[i];
          vx[i] = c1 * vx[i] + c2 * gauss(); vy[i] = c1 * vy[i] + c2 * gauss();
          x[i] += h * vx[i]; y[i] += h * vy[i];
          if (x[i] < 0) { x[i] += L; x0[i] += L; } else if (x[i] >= L) { x[i] -= L; x0[i] -= L; }
          if (y[i] < 0) { y[i] += L; y0[i] += L; } else if (y[i] >= L) { y[i] -= L; y0[i] -= L; }
          const d2 = (x[i] - x0[i]) * (x[i] - x0[i]) + (y[i] - y0[i]) * (y[i] - y0[i]);
          if (d2 > maxd) maxd = d2;
        }
        if (maxd > SKIN * SKIN / 4) buildList();
        forces();
        for (let i = 0; i < N; i++) { vx[i] += h * fx[i]; vy[i] += h * fy[i]; }
        steps++;
        // 압력을 0으로: 20걸음마다 상자를 조금 늘이거나 줄인다
        if (steps % 20 === 0) {
          const P = (N * kinT() + vir / 2) / (L * L), s = Math.min(1.002, Math.max(0.998, 1 + 0.002 * P));
          for (let i = 0; i < N; i++) { x[i] *= s; y[i] *= s; }
          L *= s; buildList(); forces();
        }
      }
      // 원자마다 m겹 방향 질서 ψ = 이웃 방향각 × m 의 평균. 둘레(1.8 안)와 다시 평균해 매끄럽게.
      const pre = new Float64Array(N), pim = new Float64Array(N), cnt = new Int32Array(N);
      const sre = new Float64Array(N), sim = new Float64Array(N), scn = new Int32Array(N);
      function order() {
        const { m, lo, hi } = type, sg = m % 2 ? -1 : 1, lo2 = lo * lo, hi2 = hi * hi, h = L / 2;
        pre.fill(0); pim.fill(0); cnt.fill(0);
        for (let i = 0; i < N; i++) for (let q = start[i]; q < start[i + 1]; q++) {
          const j = nbr[q];
          let ddx = x[j] - x[i], ddy = y[j] - y[i];
          if (ddx > h) ddx -= L; else if (ddx < -h) ddx += L;
          if (ddy > h) ddy -= L; else if (ddy < -h) ddy += L;
          const r2 = ddx * ddx + ddy * ddy;
          if (r2 < lo2 || r2 > hi2) continue;
          const a = m * Math.atan2(ddy, ddx), c = Math.cos(a), s = Math.sin(a);
          pre[i] += c; pim[i] += s; pre[j] += sg * c; pim[j] += sg * s; cnt[i]++; cnt[j]++;
        }
        let gr = 0, gi = 0;
        for (let i = 0; i < N; i++) { if (cnt[i]) { pre[i] /= cnt[i]; pim[i] /= cnt[i]; } gr += pre[i]; gi += pim[i]; }
        sre.set(pre); sim.set(pim); scn.fill(1);
        for (let i = 0; i < N; i++) for (let q = start[i]; q < start[i + 1]; q++) {
          const j = nbr[q], ddx = wrap(x[j] - x[i]), ddy = wrap(y[j] - y[i]);
          if (ddx * ddx + ddy * ddy > 3.24) continue;
          sre[i] += pre[j]; sim[i] += pim[j]; sre[j] += pre[i]; sim[j] += pim[i]; scn[i]++; scn[j]++;
        }
        for (let i = 0; i < N; i++) { sre[i] /= scn[i]; sim[i] /= scn[i]; }
        return Math.hypot(gr, gi) / N;
      }
      // 회절 무늬: S(k) = |Σ exp(i k·r)|² / N,  k = 2π(a, b)/L,  a, b = −M/2 … M/2−1
      function diffraction(M) {
        const out = new Float32Array(M * M), half = M / 2;
        const er = new Float64Array(N * (half + 1)), ei = new Float64Array(N * (half + 1));
        const fr = new Float64Array(N * M), fi = new Float64Array(N * M);
        const w = 2 * Math.PI / L;
        for (let i = 0; i < N; i++) {
          // y 방향: b = 0 … M/2
          const cy = Math.cos(w * y[i]), sy = Math.sin(w * y[i]);
          let c = 1, s = 0;
          for (let b = 0; b <= half; b++) { er[i * (half + 1) + b] = c; ei[i * (half + 1) + b] = s; const nc = c * cy - s * sy; s = c * sy + s * cy; c = nc; }
          // x 방향: a = −M/2 … M/2−1
          const cx = Math.cos(w * x[i]), sx = Math.sin(w * x[i]);
          c = Math.cos(-half * w * x[i]); s = Math.sin(-half * w * x[i]);
          for (let a = 0; a < M; a++) { fr[i * M + a] = c; fi[i * M + a] = s; const nc = c * cx - s * sx; s = c * sx + s * cx; c = nc; }
        }
        for (let b = 0; b <= half; b++) {
          for (let a = 0; a < M; a++) {
            let re = 0, im = 0;
            for (let i = 0; i < N; i++) {
              const p = fr[i * M + a], q = fi[i * M + a], u = er[i * (half + 1) + b], v = ei[i * (half + 1) + b];
              re += p * u - q * v; im += p * v + q * u;
            }
            const I = (re * re + im * im) / N;
            if (b < half) out[(half + b) * M + a] = I;
            out[(half - b) * M + (M - a) % M] = I;   // k와 −k는 세기가 같다
          }
        }
        out[half * M + half] = 0;
        return out;
      }
      return {
        N, x, y, type, steps: () => steps, get L() { return L; }, get epot() { return epot; },
        step, kinT, order, diffraction, sre, sim, nbr, start, wrap,
      };
    }

    const cv = $('#at-canvas'), potCv = $('#at-pot'), enCv = $('#at-energy');
    const typeBtns = $$('[data-atype]'), speedBtns = $$('[data-aspeed]');
    const playBtn = $('#at-play'), resetBtn = $('#at-reset'), tIn = $('#at-temp'), tOut = $('#at-temp-out');
    const readout = $('#at-readout'), statusEl = $('#at-status'), typeNote = $('#at-type-note');
    const DM = 80;   // 회절 무늬 격자 수
    const TYPE_NOTE = {
      one: '원자끼리 거리 1에서 가장 편해요(우물 하나). 아르곤 같은 원자를 흉내 낼 때 쓰는 에너지 모양이에요(레너드-존스).',
      sq: '거리 1과 1.40 두 곳에서 편해요(우물 둘). 1.40은 정사각형의 대각선 ÷ 변(√2 = 1.414…)에 가까워요.',
      dec: '거리 1과 1.52 두 곳에서 편해요(우물 둘). 1.52는 정사각형의 대각선 ÷ 변(1.414…)과 정오각형의 대각선 ÷ 변(황금비 1.618…) 사이예요.',
    };
    const SOLID = { one: '육각형 결정', sq: '정사각형 결정', dec: '10겹 준결정' };
    const SPOTS = { one: 6, sq: 4, dec: 10 };

    const as = { tname: 'dec', T: TYPES.dec.T, speed: 400, playing: false, sim: null, run: 0, raf: 0, ord: 0, ordS: 0, solid: false, hist: [], diff: null, diffAt: 0, diffDirty: true, lastOrderAt: -1 };
    let W = 0, H = 0;

    function reset() {
      as.playing = false; cancelAnimationFrame(as.raf); as.raf = 0;
      as.run++;
      const rnd = seeded((Date.now() ^ (as.run * 2654435761)) >>> 0);
      as.sim = createSim(TYPES[as.tname], rnd);
      as.ord = as.sim.order(); as.ordS = as.ord; as.solid = false; as.melted = false;
      as.hist = [];
      as.diff = null; as.diffDirty = true;
    }
    function loop() {
      const sim = as.sim, t0 = performance.now();
      let n = 0;
      while (n < as.speed && performance.now() - t0 < 12) {
        for (let k = 0; k < 4 && n < as.speed; k++, n++) {
          sim.step(as.T);
          if (sim.steps() % 200 === 0 && sim.steps() >= 2000) { as.hist.push({ s: sim.steps(), e: sim.epot / sim.N }); if (as.hist.length > 600) as.hist.splice(0, as.hist.length - 600); }
        }
      }
      if (n) as.diffDirty = true;
      draw();
      if (as.playing) as.raf = requestAnimationFrame(loop);
    }
    function play() {
      if (!as.sim) reset();
      as.playing = true;
      cancelAnimationFrame(as.raf);
      as.raf = requestAnimationFrame(loop);
      updateUI();
    }
    function pause() { as.playing = false; cancelAnimationFrame(as.raf); as.raf = 0; draw(); }

    const HUE_N = 36;
    function draw() {
      const f = fitCanvas(cv), ctx = f.ctx;
      W = f.w; H = f.h;
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, W, H);
      if (!as.sim) reset();
      const sim = as.sim, N = sim.N, L = sim.L, type = TYPES[as.tname];
      // 질서: 그릴 때마다(최소 3프레임에 한 번) 다시 잰다
      if (sim.steps() !== as.lastOrderAt) {
        as.ord = sim.order(); as.lastOrderAt = sim.steps();
        as.ordS += (as.ord - as.ordS) * 0.15;
        if (!as.solid && as.ordS > 0.47) { as.solid = true; as.melted = false; }
        else if (as.solid && as.ordS < 0.3) { as.solid = false; as.melted = true; }
      }
      // 배치: 넓으면 상자는 왼쪽, 회절 무늬는 오른쪽. 좁으면 회절 무늬를 오른쪽 아래에 겹쳐 놓는다
      const wide = W - H >= 150;
      const P = wide ? Math.round(clamp(Math.min(W - H - 40, H * 0.46), 110, 320)) : Math.round(clamp(Math.min(W, H) * 0.3, 100, 200));
      const B = wide ? Math.min(H - 24, W - P - 60) : Math.min(W, H) - 24, GAP = 40;
      const gx = wide ? Math.max(12, (W - B - GAP - P) / 2) : (W - B) / 2;
      const bx = gx, by = (H - B) / 2, s = B / L;
      ctx.save();
      ctx.beginPath(); ctx.rect(bx, by, B, B); ctx.clip();
      ctx.fillStyle = '#0e1530'; ctx.fillRect(bx, by, B, B);
      // 가까운 원자끼리 선
      const bond2 = type.bond * type.bond, bonds = new Path2D(), { nbr, start, x, y } = sim;
      for (let i = 0; i < N; i++) for (let q = start[i]; q < start[i + 1]; q++) {
        const j = nbr[q], dx = sim.wrap(x[j] - x[i]), dy = sim.wrap(y[j] - y[i]);
        if (dx * dx + dy * dy > bond2) continue;
        const X1 = bx + x[i] * s, Y1 = by + y[i] * s;
        bonds.moveTo(X1, Y1); bonds.lineTo(X1 + dx * s, Y1 + dy * s);
        if (Math.abs(x[i] + dx - x[j]) > 1e-6 || Math.abs(y[i] + dy - y[j]) > 1e-6) {   // 상자 끝을 넘는 선은 반대쪽에도
          const X2 = bx + x[j] * s, Y2 = by + y[j] * s; bonds.moveTo(X2, Y2); bonds.lineTo(X2 - dx * s, Y2 - dy * s);
        }
      }
      ctx.strokeStyle = 'rgba(205,215,240,.32)'; ctx.lineWidth = clamp(s * 0.07, 1, 2.2); ctx.stroke(bonds);
      // 원자: 색 = 둘레 무늬의 방향(같은 색 = 같은 방향), 회색 = 아직 무질서
      const r = clamp(s * 0.3, 2.2, 11), paths = Array.from({ length: HUE_N + 1 }, () => new Path2D());
      for (let i = 0; i < N; i++) {
        const re = sim.sre[i], im = sim.sim[i], mag = Math.hypot(re, im);
        const b = mag < 0.45 ? HUE_N : Math.floor(((Math.atan2(im, re) / TAU + 1) % 1) * HUE_N) % HUE_N;
        const oxs = [0], oys = [0], ax = x[i] * s, ay = y[i] * s;   // 상자 끝에 걸친 원자는 반대쪽에도
        if (ax < r) oxs.push(B); else if (ax > B - r) oxs.push(-B);
        if (ay < r) oys.push(B); else if (ay > B - r) oys.push(-B);
        for (const ox of oxs) for (const oy of oys) { const X = bx + ax + ox, Y = by + ay + oy; paths[b].moveTo(X + r, Y); paths[b].arc(X, Y, r, 0, TAU); }
      }
      ctx.fillStyle = '#6f7894'; ctx.fill(paths[HUE_N]);
      for (let b = 0; b < HUE_N; b++) { ctx.fillStyle = 'hsl(' + Math.round(b * 360 / HUE_N + 200) + ',80%,63%)'; ctx.fill(paths[b]); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.strokeRect(bx - 0.5, by - 0.5, B + 1, B + 1);
      // 회절 무늬
      const px = wide ? gx + B + GAP + 8 : W - P - 14, py = wide ? (H - P) / 2 + 10 : H - P - 14;
      drawDiffraction(ctx, px, py, P);
      updateUI();
    }

    const dcv = document.createElement('canvas'); dcv.width = dcv.height = DM;
    const dctx = dcv.getContext('2d'), dimg = dctx.createImageData(DM, DM);
    function drawDiffraction(ctx, px, py, P) {
      const now = performance.now();
      if (!as.diff || (as.diffDirty && now - as.diffAt > (as.playing ? 600 : 0))) {
        as.diff = as.sim.diffraction(DM); as.diffAt = now; as.diffDirty = false;
        const D = as.diff, top = Math.log1p(as.sim.N * 0.3), h = DM / 2;
        for (let b = 0; b < DM; b++) for (let a = 0; a < DM; a++) {
          const k = b * DM + a, inside = (a - h) * (a - h) + (b - h) * (b - h) <= h * h;
          const v = inside ? Math.min(1, Math.log1p(D[k]) / top) : 0, g = Math.pow(v, 1.3);
          const o = ((DM - 1 - b) * DM + a) * 4;   // 위쪽이 +k_y
          dimg.data[o] = 40 + 215 * g; dimg.data[o + 1] = 60 + 195 * g; dimg.data[o + 2] = 110 + 145 * g; dimg.data[o + 3] = inside ? 255 : 0;
        }
        dctx.putImageData(dimg, 0, 0);
      }
      ctx.fillStyle = SCREEN; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px - 8, py - 28, P + 16, P + 36, 10); else ctx.rect(px - 8, py - 28, P + 16, P + 36);
      ctx.fill(); ctx.stroke();
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.beginPath(); ctx.arc(px + P / 2, py + P / 2, P / 2, 0, TAU); ctx.clip();
      ctx.fillStyle = '#28406e'; ctx.fillRect(px, py, P, P);
      ctx.drawImage(dcv, px, py, P, P);
      // 밝은 점은 크기를 키워 또렷하게
      const D = as.diff, h = DM / 2, cell = P / DM, glow = new Path2D();
      for (let b = 0; b < DM; b++) for (let a = 0; a < DM; a++) {
        const I = D[b * DM + a];
        if (I < 20 || (a - h) * (a - h) + (b - h) * (b - h) > h * h) continue;
        const X = px + (a + 0.5) * cell, Y = py + (DM - 1 - b + 0.5) * cell, rr = clamp((Math.log(I) - 2) * cell * 0.5, 1.5, 6);
        glow.moveTo(X + rr, Y); glow.arc(X, Y, rr, 0, TAU);
      }
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill(glow);
      ctx.restore();
      label(ctx, '회절 무늬', px, py - 10, { size: 12, weight: 800, color: 'rgba(233,236,245,.85)' });
      if (as.solid) label(ctx, '밝은 점 ' + SPOTS[as.tname] + '개씩', px + P, py - 10, { size: 12, weight: 800, color: '#8ce99a', align: 'right' });
    }

    function drawPot() {
      const f = fitCanvas(potCv), ctx = f.ctx, w = f.w, h = f.h, type = TYPES[as.tname], { U, shift } = potential(type);
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, w, h);
      const r1 = 0.85, r2 = 2.6, ylo = -3.1, yhi = 1.2, ml = 30, mr = 10, mt = 22, mb = 22;
      const X = r => ml + (r - r1) / (r2 - r1) * (w - ml - mr), Y = v => mt + (yhi - v) / (yhi - ylo) * (h - mt - mb);
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ml, Y(0)); ctx.lineTo(w - mr, Y(0)); ctx.stroke();
      for (const r of [1, 1.5, 2, 2.5]) label(ctx, String(r), X(r), h - 6, { size: 11, color: 'rgba(233,236,245,.6)', align: 'center' });
      for (const v of [0, -1, -2]) label(ctx, String(v), ml - 6, Y(v) + 4, { size: 11, color: 'rgba(233,236,245,.6)', align: 'right' });
      ctx.save();
      ctx.beginPath(); ctx.rect(ml, mt - 6, w - ml - mr, h - mt - mb + 10); ctx.clip();
      ctx.beginPath();
      for (let px = ml; px <= w - mr; px++) {
        const r = r1 + (px - ml) / (w - ml - mr) * (r2 - r1), yy = Y(clamp(r < RC ? U(r) - shift : 0, ylo - 1, yhi + 1));
        if (px === ml) ctx.moveTo(px, yy); else ctx.lineTo(px, yy);
      }
      ctx.strokeStyle = '#ffa94d'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
      // 우물(움푹한 곳): 원자가 머물기 좋아하는 거리
      const wells = [];
      for (let r = 0.9; r < RC; r += 0.002) { const a = U(r - 0.002), b = U(r), c = U(r + 0.002); if (b < a && b < c) wells.push(r); }
      wells.forEach((r, k) => {
        const v = U(r) - shift;
        ctx.fillStyle = '#74c0fc'; ctx.beginPath(); ctx.arc(X(r), Y(v), 4, 0, TAU); ctx.fill();
        label(ctx, k ? '우물 ' + type.r0.toFixed(2) : '우물 1', X(r), Y(v) + 18, { size: 11, weight: 800, color: '#74c0fc', align: 'center' });
      });
      label(ctx, '두 원자 사이의 에너지', 8, 15, { size: 11, weight: 800, color: 'rgba(233,236,245,.8)' });
      label(ctx, '거리 →', w - mr, Y(0) - 6, { size: 11, color: 'rgba(233,236,245,.55)', align: 'right' });
    }

    function drawEnergy() {
      const f = fitCanvas(enCv), ctx = f.ctx, w = f.w, h = f.h, hs = as.hist;
      ctx.fillStyle = SCREEN; ctx.fillRect(0, 0, w, h);
      label(ctx, '원자 하나의 평균 에너지', 8, 16, { size: 11, weight: 800, color: 'rgba(233,236,245,.8)' });
      if (hs.length < 2) { label(ctx, '2천 걸음부터 그려요', 8, 40, { size: 11, color: 'rgba(233,236,245,.5)' }); return; }
      let lo = Infinity, hi = -Infinity;
      for (const p of hs) { lo = Math.min(lo, p.e); hi = Math.max(hi, p.e); }
      if (hi - lo < 0.3) { const c = (hi + lo) / 2; lo = c - 0.15; hi = c + 0.15; }
      const s0 = hs[0].s, s1 = Math.max(hs[hs.length - 1].s, s0 + 1), ml = 8, mr = 8, mt = 24, mb = 8;
      const X = s => ml + (s - s0) / (s1 - s0) * (w - ml - mr), Y = e => mt + (hi - e) / (hi - lo) * (h - mt - mb);
      ctx.beginPath();
      hs.forEach((p, i) => (i ? ctx.lineTo(X(p.s), Y(p.e)) : ctx.moveTo(X(p.s), Y(p.e))));
      ctx.strokeStyle = '#ffa94d'; ctx.lineWidth = 2; ctx.stroke();
      label(ctx, hs[hs.length - 1].e.toFixed(2), w - 8, 16, { size: 12, weight: 800, color: '#ffa94d', align: 'right' });
    }

    const fmtN = n => n.toLocaleString('ko-KR');
    function updateUI() {
      const sim = as.sim, st = sim.steps(), m = TYPES[as.tname].m;
      typeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.atype === as.tname)));
      speedBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.aspeed) === as.speed)));
      typeNote.textContent = TYPE_NOTE[as.tname];
      tOut.textContent = as.T.toFixed(2);
      if (Number(tIn.value) !== as.T) tIn.value = String(as.T);
      playBtn.textContent = as.playing ? '❚❚ 멈추기' : st ? '▶ 계속' : '▶ 시작';
      playBtn.setAttribute('aria-pressed', String(as.playing));
      readout.innerHTML = [
        '원자 <b>' + sim.N + '</b>개 · 계산한 걸음 <b>' + fmtN(st) + '</b>번',
        m + '겹 질서(방향이 한쪽으로 맞춰진 정도): <b>' + as.ordS.toFixed(2) + '</b> (0 무질서 ~ 1 완전)',
        '빽빽한 정도: 넓이 1에 원자 <b>' + (sim.N / (sim.L * sim.L)).toFixed(2) + '</b>개',
      ].join('<br>');
      statusEl.innerHTML = as.solid
        ? '<strong>' + SOLID[as.tname] + '이 생겼어요.</strong> ' + (as.tname === 'dec'
          ? '회절 무늬에 밝은 점 10개가 고리를 이뤄요. 원자들이 오각형과 큰 고리(가운데 원자 하나를 원자 10개쯤이 둘러싼 모양)로 모였지만, 무늬는 되풀이되지 않아요.'
          : '회절 무늬의 밝은 점이 ' + SPOTS[as.tname] + '개씩 고리를 이뤄요. 같은 모양이 끝없이 되풀이되는 보통 결정이에요.')
        : !st ? '원자 ' + sim.N + '개를 상자 안에 무작위로 흩어 놓았어요. 원자를 고르고 ‘▶ 시작’을 누르세요.'
        : as.melted ? '<strong>녹았어요.</strong> 원자들이 다시 무질서하게 움직여요. 온도를 낮추면 다시 굳을 수 있어요.'
        : as.ordS > 0.3 ? '같은 색(같은 방향)으로 맞춰진 덩어리가 생겨 자라고 있어요.'
        : as.playing ? '원자들이 열 때문에 무작위로 움직이며 서로 끌고 밀어요. 아직 무질서한 액체예요.'
        : '멈췄어요. ‘▶ 계속’을 누르면 이어서 움직여요.';
      drawEnergy();
    }

    playBtn.addEventListener('click', () => (as.playing ? pause() : play()));
    resetBtn.addEventListener('click', () => { const was = as.playing; reset(); if (was) play(); else draw(); });
    typeBtns.forEach(b => b.addEventListener('click', () => {
      if (as.tname === b.dataset.atype) return;
      as.tname = b.dataset.atype; as.T = TYPES[as.tname].T;
      const was = as.playing;
      reset(); drawPot();
      if (was) play(); else draw();
    }));
    speedBtns.forEach(b => b.addEventListener('click', () => { as.speed = Number(b.dataset.aspeed); updateUI(); }));
    tIn.addEventListener('input', () => { as.T = Number(tIn.value); tOut.textContent = as.T.toFixed(2); });

    return { draw: () => { draw(); drawPot(); }, hide: () => { if (as.playing) pause(); } };
  })();

  /* ═════════════════ 탭 ═════════════════ */
  const tabs = $$('[role="tab"]');
  function showTab(name, focus) {
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    $$('[data-panel]').forEach(p => (p.hidden = p.dataset.panel !== name));
    if (name !== 'line') Line.hide();
    if (name !== 'plane') Plane.hide();
    if (name !== 'grow') Grow.hide();
    if (name !== 'atoms') Atoms.hide();
    if (name === 'line') Line.draw(); else if (name === 'plane') Plane.draw(); else if (name === 'grow') Grow.draw(); else Atoms.draw();
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => showTab(t.dataset.tab));
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      showTab(next.dataset.tab, true);
    });
  });

  const current = () => { const h = location.hash.slice(1); return h === 'plane' || h === 'grow' || h === 'atoms' ? h : 'line'; };
  showTab(current());

  let resizeTimer = 0;
  function redrawAll() {
    if (current() === 'plane' || !$('#panel-plane').hidden) { Plane.requestDraw(); Plane.spark(); }
    if (!$('#panel-line').hidden) Line.draw();
    if (!$('#panel-grow').hidden) Grow.draw();
    if (!$('#panel-atoms').hidden) Atoms.draw();
  }
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 120); });
  document.addEventListener('fullscreenchange', () => setTimeout(redrawAll, 60));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);
})();
