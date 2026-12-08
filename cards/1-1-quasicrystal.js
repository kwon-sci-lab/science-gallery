/*
  1-1 준결정 시뮬레이터
  ① 한 줄 결정: 정사각 격자를 기울어진 띠로 잘라 직선 위로 떨어뜨린다(자르고 투영하기).
  ② 평면 결정: 드브라위 다중 격자. 방향 180°·j/N 인 평행선 묶음 N개, 교점마다 마름모 하나.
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
    const STEPS = 300;              // 아래 띠에 보이는 칸 수
    const MAX_P = STEPS / 4;        // 4번 이상 되풀이돼야 '되풀이'로 본다

    const presets = [
      { label: '1/2', v: 1 / 2 },
      { label: '2/3', v: 2 / 3 },
      { label: '3/5', v: 3 / 5 },
      { label: '5/8', v: 5 / 8 },
      { label: '8/13', v: 8 / 13 },
      { label: '0.618… (황금비)', short: '0.618…', v: 1 / PHI },
      { label: '0.414… (√2−1)', short: '0.414…', v: Math.SQRT2 - 1 }
    ];

    const st = { m: 0.5, preset: presets[0], arrow: false, count: false };

    presets.forEach(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p.label;
      b.addEventListener('click', () => {
        st.m = p.v; st.preset = p;
        slider.value = p.v.toFixed(3);
        draw();
      });
      p.el = b;
      presetBox.appendChild(b);
    });

    slider.addEventListener('input', () => {
      st.m = parseFloat(slider.value);
      st.preset = null;
      draw();
    });

    arrowBtn.addEventListener('click', () => { st.arrow = !st.arrow; draw(); });
    countBtn.addEventListener('click', () => { st.count = !st.count; draw(); });

    // 띠 안의 격자점을 따라 한 칸씩 걷는다(가로 = L, 세로 = S)
    function build(m) {
      const th = Math.atan(m), s = Math.sin(th), c = Math.cos(th), w = s + c;
      const C = -0.37 * w;                 // 띠의 아래 경계(값은 경계에 격자점이 딱 걸리지 않게 고른 것)
      let x = 0, y = Math.ceil(C / c);
      const pts = [[x, y]], steps = [];
      for (let i = 0; i < STEPS; i++) {
        const t = -s * x + c * y;
        if (t >= C + s) { x++; steps.push(0); } else { y++; steps.push(1); }
        pts.push([x, y]);
      }
      return { th, s, c, w, C, pts, steps };
    }

    function smallestPeriod(a, maxP) {
      for (let P = 1; P <= maxP; P++) {
        let ok = true;
        for (let i = 0; i + P < a.length; i++) if (a[i] !== a[i + P]) { ok = false; break; }
        if (ok) return P;
      }
      return 0;
    }

    function drawLattice(d, P) {
      const { ctx, w: W, h: H } = fitCanvas(cv);
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, W, H);
      // 좁은 화면에서는 칸을 덜 보여 주더라도 점이 너무 작아지지 않게
      const u = Math.max(Math.min(W / 21.5, H / 12.6), Math.min(20, W / 12));
      const ox = u * 0.9, oy = H - u * 0.9;
      const X = (W - ox) / u, Y = oy / u;
      const S = (x, y) => [ox + x * u, oy - y * u];
      const vis = (x, y) => x <= X + 0.3 && y <= Y + 0.3 && x >= -0.5 && y >= -0.5;

      // 격자점
      ctx.fillStyle = 'rgba(233,236,245,.2)';
      const r0 = Math.max(1.3, u * 0.05);
      for (let i = 0; i <= Math.floor(X); i++) {
        for (let j = 0; j <= Math.floor(Y); j++) {
          const [px, py] = S(i, j);
          ctx.beginPath(); ctx.arc(px, py, r0, 0, TAU); ctx.fill();
        }
      }

      // 띠: -s·x + c·y 가 [C, C+w) 인 곳
      const yAt = (x, k) => (k + d.s * x) / d.c;
      const xa = -1, xb = X + 1;
      ctx.beginPath();
      ctx.moveTo(...S(xa, yAt(xa, d.C)));
      ctx.lineTo(...S(xb, yAt(xb, d.C)));
      ctx.lineTo(...S(xb, yAt(xb, d.C + d.w)));
      ctx.lineTo(...S(xa, yAt(xa, d.C + d.w)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,212,59,.08)';
      ctx.fill();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(255,212,59,.4)';
      ctx.lineWidth = 1;
      for (const k of [d.C, d.C + d.w]) {
        ctx.beginPath(); ctx.moveTo(...S(xa, yAt(xa, k))); ctx.lineTo(...S(xb, yAt(xb, k))); ctx.stroke();
      }
      ctx.setLineDash([]);

      // 원자를 떨어뜨릴 직선(띠 가운데)
      const kc = d.C + d.w / 2;
      ctx.strokeStyle = 'rgba(233,236,245,.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(...S(xa, yAt(xa, kc))); ctx.lineTo(...S(xb, yAt(xb, kc))); ctx.stroke();

      const foot = ([x, y]) => {
        const t = -d.s * x + d.c * y - kc;
        return [x + t * d.s, y - t * d.c];
      };

      // 보이는 점까지만
      let last = 0;
      while (last < d.pts.length - 1 && vis(...d.pts[last + 1])) last++;

      // 떨어뜨리는 선
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = 'rgba(233,236,245,.35)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= last; i++) {
        const p = d.pts[i], f = foot(p);
        ctx.beginPath(); ctx.moveTo(...S(...p)); ctx.lineTo(...S(...f)); ctx.stroke();
      }
      ctx.setLineDash([]);

      // 직선 위 원자 사이 간격(색)
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(4, u * 0.16);
      for (let i = 0; i < last; i++) {
        ctx.strokeStyle = d.steps[i] === 0 ? COL_L : COL_S;
        ctx.beginPath(); ctx.moveTo(...S(...foot(d.pts[i]))); ctx.lineTo(...S(...foot(d.pts[i + 1]))); ctx.stroke();
      }

      // 계단(격자 위의 길)
      ctx.lineWidth = Math.max(2, u * 0.08);
      ctx.lineCap = 'round';
      for (let i = 0; i < last; i++) {
        ctx.strokeStyle = d.steps[i] === 0 ? 'rgba(255,169,77,.75)' : 'rgba(116,192,252,.75)';
        ctx.beginPath(); ctx.moveTo(...S(...d.pts[i])); ctx.lineTo(...S(...d.pts[i + 1])); ctx.stroke();
      }

      // 띠 안의 격자점과 직선 위 원자
      for (let i = 0; i <= last; i++) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(...S(...d.pts[i]), Math.max(3, u * 0.12), 0, TAU); ctx.fill();
        ctx.fillStyle = '#e9ecf5';
        ctx.beginPath(); ctx.arc(...S(...foot(d.pts[i])), Math.max(2.5, u * 0.09), 0, TAU); ctx.fill();
      }

      // 똑같아지는 화살표
      if (st.arrow && P) {
        const a = d.pts[0], b = d.pts[P];
        const nx = b[0] - a[0], ny = b[1] - a[1];
        if (vis(...b)) {
          arrow(ctx, S(...a), S(...b), '#ffd43b', Math.max(2.5, u * 0.09));
          const [mx, my] = S((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          pill(ctx, '가로 ' + nx + ', 세로 ' + ny, mx + 14, my + 26);
        } else {
          label(ctx, '화살표(가로 ' + nx + ', 세로 ' + ny + ')가 화면보다 길어요', 12, 22, { color: '#ffd43b', weight: 700, size: 13 });
        }
      } else if (st.arrow) {
        label(ctx, '처음과 똑같아지는 화살표를 찾지 못했어요', 12, 22, { color: '#ffd43b', weight: 700, size: 13 });
      }

      label(ctx, '정사각형 격자', W - 10, 20, { align: 'right', size: 12, color: 'rgba(233,236,245,.5)' });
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

    function drawChain(d, P) {
      const { ctx, w: W, h: H } = fitCanvas(cv2);
      ctx.fillStyle = SCREEN;
      ctx.fillRect(0, 0, W, H);
      const pad = 14;

      // 윗줄: 원자 줄(앞부분 크게)
      const U = clamp(W / 16, 22, 54);
      const y1 = 44;
      let x = pad + 6, i = 0;
      const atoms = [x];
      while (i < d.steps.length) {
        const len = (d.steps[i] === 0 ? d.c : d.s) * U;
        if (x + len > W - pad - 6) break;
        x += len; i++;
        atoms.push(x);
      }
      // 되풀이 덩어리마다 번갈아 바탕을 깐다
      if (P) {
        for (let b = 0; b * P < atoms.length - 1; b += 2) {
          const xa = atoms[b * P], xb = atoms[Math.min((b + 1) * P, atoms.length - 1)];
          ctx.fillStyle = 'rgba(255,212,59,.13)';
          ctx.fillRect(xa, y1 - 18, xb - xa, 46);
        }
        if (P < atoms.length) {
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
      for (let k = 0; k < atoms.length - 1; k++) {
        const col = d.steps[k] === 0 ? COL_L : COL_S;
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(atoms[k], y1); ctx.lineTo(atoms[k + 1], y1); ctx.stroke();
        label(ctx, d.steps[k] === 0 ? 'L' : 'S', (atoms[k] + atoms[k + 1]) / 2, y1 + 22, { align: 'center', size: 11.5, weight: 800, color: col });
      }
      for (const ax of atoms) {
        const g = ctx.createRadialGradient(ax - 2, y1 - 2, 1, ax, y1, 7);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#8d97b5');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(ax, y1, 6, 0, TAU); ctx.fill();
      }

      // 아랫줄: 300칸 띠
      const by = H - 58, bh = 28;
      const bw = (W - 2 * pad) / STEPS;
      if (P) {
        for (let b = 0; b * P < STEPS; b++) {
          if (b % 2) continue;
          ctx.fillStyle = 'rgba(255,212,59,.13)';
          ctx.fillRect(pad + b * P * bw, by - 4, Math.min(P, STEPS - b * P) * bw, bh + 8);
        }
      }
      for (let k = 0; k < STEPS; k++) {
        ctx.fillStyle = d.steps[k] === 0 ? COL_L : COL_S;
        ctx.fillRect(pad + k * bw, by, Math.max(0.8, bw - 0.25), bh);
      }
      label(ctx, '처음부터 ' + STEPS + '칸', pad, H - 12, { size: 11.5, color: 'rgba(233,236,245,.55)' });
      label(ctx, 'L 긴 간격', W - pad - 70, H - 12, { size: 11.5, weight: 800, color: COL_L, align: 'right' });
      label(ctx, 'S 짧은 간격', W - pad, H - 12, { size: 11.5, weight: 800, color: COL_S, align: 'right' });
    }

    function draw() {
      const d = build(st.m);
      const P = smallestPeriod(d.steps, MAX_P);
      const nL = d.steps.filter(v => v === 0).length, nS = STEPS - nL;

      out.textContent = st.preset ? (st.preset.short || st.preset.label) : st.m.toFixed(3);
      presets.forEach(p => p.el.setAttribute('aria-pressed', String(st.preset === p)));
      arrowBtn.setAttribute('aria-pressed', String(st.arrow));
      countBtn.setAttribute('aria-pressed', String(st.count));

      if (P) {
        let a = 0;
        for (let i = 0; i < P; i++) if (d.steps[i] === 0) a++;
        status.innerHTML = '<strong>' + P + '칸마다</strong> 똑같은 줄이 되풀이돼요. (긴 간격 ' + a + '개 + 짧은 간격 ' + (P - a) + '개)';
      } else {
        status.innerHTML = '처음 ' + STEPS + '칸 안에서는 <strong>되풀이되는 덩어리를 찾지 못했어요.</strong>';
      }

      readout.hidden = !st.count;
      if (st.count) {
        readout.innerHTML = '처음 ' + STEPS + '칸 안에서<br>긴 간격 L <b>' + nL + '</b>개 · 짧은 간격 S <b>' + nS + '</b>개<br>L ÷ S = <b>' + (nL / nS).toFixed(3) + '</b>';
      }

      drawLattice(d, P);
      drawChain(d, P);
    }

    return { draw };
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

    const S0 = 26;
    const st = {
      N: 5, t: 0, vx: 0, vy: 0, s: S0,
      color: 'shape', mode: 'tiles', tool: null,
      ox: 0, oy: 0, ocx: 0, ocy: 0, ovMsg: '',
      countR: 12, rot: 0, disorder: false, playing: false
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

    // 중심 (cx, cy), 반지름 R 안의 마름모들
    function genTiles(N, gam, cx, cy, R) {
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
              for (let i = 0; i < N; i++) {
                const K = i === j ? nj : i === k ? nk : Math.ceil(x * e[i][0] + y * e[i][1] + gam[i]);
                bx += K * e[i][0]; by += K * e[i][1];
              }
              const tx = bx + hx, ty = by + hy;
              const ex = tx - cx, ey = ty - cy;
              if (ex * ex + ey * ey > R2) continue;
              out.push({ bx, by, j, k, type, cx: tx, cy: ty });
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

    /* ── 화면 좌표 ── */
    let W = 0, H = 0;
    const X = x => W / 2 + (x - st.vx) * st.s;
    const Y = y => H / 2 + (y - st.vy) * st.s;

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
      drawTiles(ctx);
      if (st.tool === 'overlay') drawOverlay(ctx);
      if (st.tool === 'count') drawCountVeil(ctx);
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
      if (st.mode === 'diffraction') {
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
      refresh();
    });
    phSlider.addEventListener('input', () => {
      if (st.playing) stopPlay();
      st.t = Number(phSlider.value);
      refreshToolStateForT();
      refresh();
    });
    phPlay.addEventListener('click', () => (st.playing ? stopPlay() : startPlay()));
    phZero.addEventListener('click', () => { if (st.playing) stopPlay(); st.t = 0; refreshToolStateForT(); refresh(); });

    modeBtns.forEach(b => b.addEventListener('click', () => { st.mode = b.dataset.mode; refresh(); }));
    colorBtns.forEach(b => b.addEventListener('click', () => { st.color = b.dataset.color; refresh(); }));
    rot.addEventListener('input', () => { st.rot = Number(rot.value); refresh(); });
    disorderBtn.addEventListener('click', () => { st.disorder = !st.disorder; refresh(); });

    toolBtns.forEach(b => b.addEventListener('click', () => {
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
        st.s = clamp(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, 10, 90);
        requestDraw();
      } else if (drag) {
        const dx = (e.clientX - drag.x) / st.s, dy = (e.clientY - drag.y) / st.s;
        if (st.tool === 'overlay') {
          [st.ox, st.oy] = snapOffset(drag.ox + dx, drag.oy + dy);
          st.ovMsg = '';
          updateUI();
        } else {
          st.vx = drag.vx - dx; st.vy = drag.vy - dy;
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
      const wx = st.vx + (mx - W / 2) / st.s, wy = st.vy + (my - H / 2) / st.s;
      st.s = clamp(st.s * Math.exp(-e.deltaY * 0.0015), 10, 90);
      if (st.tool !== 'overlay') { st.vx = wx - (mx - W / 2) / st.s; st.vy = wy - (my - H / 2) / st.s; }
      if (st.tool) updateUI();
      requestDraw();
    }, { passive: false });

    $('#zoom-in').addEventListener('click', () => { st.s = clamp(st.s * 1.25, 10, 90); requestDraw(); });
    $('#zoom-out').addEventListener('click', () => { st.s = clamp(st.s / 1.25, 10, 90); requestDraw(); });
    $('#zoom-reset').addEventListener('click', () => {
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
    function onHide() { if (st.playing) stopPlay(); }

    return { draw: onShow, hide: onHide, requestDraw, spark: () => { if (!cntReadout.hidden) updateCount(); } };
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
    if (name === 'line') { Plane.hide(); Line.draw(); } else Plane.draw();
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

  const current = () => (location.hash === '#plane' ? 'plane' : 'line');
  showTab(current());

  let resizeTimer = 0;
  function redrawAll() {
    if (current() === 'plane' || !$('#panel-plane').hidden) { Plane.requestDraw(); Plane.spark(); }
    if (!$('#panel-line').hidden) Line.draw();
  }
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(redrawAll, 120); });
  document.addEventListener('fullscreenchange', () => setTimeout(redrawAll, 60));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);
})();
