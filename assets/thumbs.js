/*
  카드 썸네일 그림
  모든 그림은 어두운 '전시 화면'(SCREEN_BG) 위에 그려요.
  각 함수는 (ctx, w, h)를 받아요. w, h는 CSS 픽셀 크기예요.
*/
(function () {
  const SCREEN_BG = '#0b1020';
  const FONT = '"Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  const TAU = Math.PI * 2;

  /* ── 드브라위 다중 격자로 만드는 마름모 타일링 ──
     방향 e_j = (cos πj/N, sin πj/N), j = 0..N-1
     격자선: x·e_j + γ_j = 정수
     격자선 두 개가 만나는 점마다 마름모 하나가 생겨요. */
  function multigrid(N, gammas, R) {
    const e = [];
    for (let j = 0; j < N; j++) {
      const a = Math.PI * j / N;
      e.push([Math.cos(a), Math.sin(a)]);
    }
    const tiles = [];
    for (let j = 0; j < N; j++) {
      for (let k = j + 1; k < N; k++) {
        const det = e[j][0] * e[k][1] - e[k][0] * e[j][1];
        const d = k - j;
        const type = Math.min(d, N - d); // 마름모 모양(좁은 각의 크기) 구분
        for (let nj = -R; nj <= R; nj++) {
          for (let nk = -R; nk <= R; nk++) {
            const cj = nj - gammas[j];
            const ck = nk - gammas[k];
            const x = (cj * e[k][1] - ck * e[j][1]) / det;
            const y = (e[j][0] * ck - e[k][0] * cj) / det;
            let bx = 0, by = 0;
            for (let i = 0; i < N; i++) {
              let K;
              if (i === j) K = nj;
              else if (i === k) K = nk;
              else K = Math.ceil(x * e[i][0] + y * e[i][1] + gammas[i]);
              bx += K * e[i][0];
              by += K * e[i][1];
            }
            const ej = e[j], ek = e[k];
            tiles.push({
              p: [
                [bx, by],
                [bx + ej[0], by + ej[1]],
                [bx + ej[0] + ek[0], by + ej[1] + ek[1]],
                [bx + ek[0], by + ek[1]]
              ],
              cx: bx + (ej[0] + ek[0]) / 2,
              cy: by + (ej[1] + ek[1]) / 2,
              type, j, k
            });
          }
        }
      }
    }
    return tiles;
  }

  // 화면을 덮을 만큼의 격자선 개수
  function gridRange(N, halfDiagInTiles) {
    return Math.ceil(2 * halfDiagInTiles / N) + 2;
  }

  // 합이 0인 이동값(γ). 펜로즈 타일링이 되는 조건이에요.
  const PENROSE_GAMMAS = [0.2, -0.13, 0.31, -0.27, -0.11];

  function drawTiling(ctx, w, h, opts) {
    const N = opts.N || 5;
    const gammas = opts.gammas || PENROSE_GAMMAS;
    const edge = opts.edge || 14;
    const halfDiag = Math.hypot(w, h) / 2 / edge + 2;
    const tiles = multigrid(N, gammas, gridRange(N, halfDiag));
    const cx = w / 2, cy = h / 2;
    ctx.lineJoin = 'round';
    ctx.lineWidth = opts.lineWidth || 1.2;
    ctx.strokeStyle = SCREEN_BG;
    for (const t of tiles) {
      const sx = cx + t.cx * edge, sy = cy + t.cy * edge;
      if (sx < -edge * 2 || sx > w + edge * 2 || sy < -edge * 2 || sy > h + edge * 2) continue;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const px = cx + t.p[i][0] * edge, py = cy + t.p[i][1] * edge;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = opts.fill(t, N);
      ctx.fill();
      ctx.stroke();
    }
  }

  function vignette(ctx, w, h, strength) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) / 2);
    g.addColorStop(0, 'rgba(11,16,32,0)');
    g.addColorStop(1, 'rgba(11,16,32,' + strength + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function label(ctx, text, x, y, opts) {
    opts = opts || {};
    ctx.font = (opts.weight || 500) + ' ' + (opts.size || 10.5) + 'px ' + FONT;
    ctx.fillStyle = opts.color || 'rgba(233,236,245,.75)';
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    ctx.fillText(text, x, y);
  }

  // 파장(nm) → 화면 색
  function wavelengthColor(wl, alpha) {
    let r = 0, g = 0, b = 0;
    if (wl >= 380 && wl < 440) { r = -(wl - 440) / 60; b = 1; }
    else if (wl >= 440 && wl < 490) { g = (wl - 440) / 50; b = 1; }
    else if (wl >= 490 && wl < 510) { g = 1; b = -(wl - 510) / 20; }
    else if (wl >= 510 && wl < 580) { r = (wl - 510) / 70; g = 1; }
    else if (wl >= 580 && wl < 645) { r = 1; g = -(wl - 645) / 65; }
    else if (wl >= 645 && wl <= 780) { r = 1; }
    let f = 1;
    if (wl < 420) f = 0.3 + 0.7 * (wl - 380) / 40;
    else if (wl > 700) f = 0.3 + 0.7 * (780 - wl) / 80;
    const c = v => Math.round(255 * Math.pow(Math.max(0, v * f), 0.8));
    return 'rgba(' + c(r) + ',' + c(g) + ',' + c(b) + ',' + (alpha == null ? 1 : alpha) + ')';
  }

  function mix(a, b, t) {
    return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
  }

  // 아주 단순한 의사 난수(그릴 때마다 같은 모양이 나오게)
  function seeded(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const THUMBS = {
    /* 1-1 준결정: 펜로즈 타일링(N = 5) */
    quasicrystal(ctx, w, h) {
      drawTiling(ctx, w, h, {
        N: 5, edge: 15, lineWidth: 1.3,
        fill: t => t.type === 2 ? 'rgba(255,169,77,.92)' : 'rgba(255,216,168,.55)'
      });
      vignette(ctx, w, h, 0.55);
    },

    /* 1-2 수소 스펙트럼: E ∝ -1/n² 준위에서 n = 2로 떨어지는 빛(발머 계열) */
    spectrum(ctx, w, h) {
      const R_H = 1.09678e7;           // 수소의 뤼드베리 상수(1/m)
      const wlMin = 380, wlMax = 700;
      const left = 42, right = w - 14;
      const xOf = wl => left + (wl - wlMin) / (wlMax - wlMin) * (right - left);
      const top = 18, ladderBottom = h * 0.6;
      const yOf = E => top + (E / -0.25) * (ladderBottom - top); // E = -1/n²
      const barTop = h * 0.71, barBottom = h * 0.85;

      // 에너지 준위
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(233,236,245,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left - 6, top); ctx.lineTo(right, top); ctx.stroke();
      ctx.setLineDash([]);
      label(ctx, 'n=∞', left - 10, top + 3.5, { align: 'right', size: 9.5 });
      for (let n = 10; n >= 2; n--) {
        const y = yOf(-1 / (n * n));
        ctx.strokeStyle = n === 2 ? 'rgba(233,236,245,.7)' : 'rgba(233,236,245,.32)';
        ctx.beginPath(); ctx.moveTo(left - 6, y); ctx.lineTo(right, y); ctx.stroke();
        if (n <= 4) label(ctx, 'n=' + n, left - 10, y + 3.5, { align: 'right', size: 9.5 });
      }

      // 빛의 띠(흐린 무지개는 눈금 역할만 해요)
      for (let x = Math.floor(left); x <= right; x++) {
        const wl = wlMin + (x - left) / (right - left) * (wlMax - wlMin);
        ctx.fillStyle = wavelengthColor(wl, 0.16);
        ctx.fillRect(x, barTop, 1.2, barBottom - barTop);
      }

      // 준위 사이를 떨어지는 화살표와 선 스펙트럼
      const y2 = yOf(-0.25);
      for (let n = 3; n <= 6; n++) {
        const wl = 1e9 / (R_H * (0.25 - 1 / (n * n)));
        const x = xOf(wl);
        const yn = yOf(-1 / (n * n));
        const col = wavelengthColor(wl, 1);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x, yn); ctx.lineTo(x, y2 - 5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, y2); ctx.lineTo(x - 3.5, y2 - 7); ctx.lineTo(x + 3.5, y2 - 7); ctx.closePath(); ctx.fill();
        ctx.setLineDash([2, 3]); ctx.lineWidth = 1;
        ctx.strokeStyle = wavelengthColor(wl, 0.45);
        ctx.beginPath(); ctx.moveTo(x, y2 + 2); ctx.lineTo(x, barTop); ctx.stroke();
        ctx.setLineDash([]);
        ctx.save();
        ctx.shadowColor = col; ctx.shadowBlur = 10;
        ctx.fillStyle = col;
        ctx.fillRect(x - 1.5, barTop, 3, barBottom - barTop);
        ctx.restore();
        // 410과 434는 가까워서 숫자를 서로 바깥쪽으로 비켜 놓아요
        const align = n === 6 ? 'right' : n === 5 ? 'left' : 'center';
        const lx = n === 6 ? x + 4 : n === 5 ? x - 4 : x;
        label(ctx, String(Math.round(wl)), lx, barBottom + 13, { align: align, size: 9.5 });
      }
      label(ctx, 'nm', right, barBottom + 13, { align: 'right', size: 9.5, color: 'rgba(233,236,245,.45)' });
    },

    /* 1-3 해바라기 황금각: n번째 씨앗을 각도 n×137.5°, 반지름 √n에 */
    phyllotaxis(ctx, w, h) {
      const golden = Math.PI * (3 - Math.sqrt(5)); // 약 137.5°
      const count = 460;
      const R = Math.min(w, h) / 2 - 10;
      const c = R / Math.sqrt(count);
      const dot = c * 0.62;
      const inner = [255, 224, 102], outer = [140, 233, 154];
      for (let n = 1; n <= count; n++) {
        const r = c * Math.sqrt(n);
        const a = n * golden;
        const col = mix(inner, outer, n / count);
        ctx.fillStyle = 'rgb(' + col.join(',') + ')';
        ctx.beginPath();
        ctx.arc(w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a), dot, 0, TAU);
        ctx.fill();
      }
    },

    /* 1-4 금성의 오각 장미: 지구와 금성을 잇는 선을 8년 동안 */
    venus(ctx, w, h) {
      const TE = 365.256, TV = 224.701;  // 공전 주기(일)
      const aE = 1, aV = 0.7233;          // 궤도 반지름(AU)
      const S = Math.min(w, h) / 2 - 10;
      const cx = w / 2, cy = h / 2;
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,.12)';
      ctx.beginPath(); ctx.arc(cx, cy, S * aE, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, S * aV, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(177,151,252,.16)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let t = 0; t <= 8 * TE; t += 3) {
        const ae = TAU * t / TE, av = TAU * t / TV;
        ctx.moveTo(cx + S * aE * Math.cos(ae), cy - S * aE * Math.sin(ae));
        ctx.lineTo(cx + S * aV * Math.cos(av), cy - S * aV * Math.sin(av));
      }
      ctx.stroke();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, TAU); ctx.fill();
    },

    /* 1-5 커크우드 간극(모식도): 소행성 수를 태양과의 평균 거리별로 */
    kirkwood(ctx, w, h) {
      const aJ = 5.2026; // 목성 궤도 긴반지름(AU)
      // p:q 공명 = 소행성이 p바퀴 도는 동안 목성이 q바퀴. 케플러 제3법칙(a³ ∝ T²)으로 거리 계산
      const gapAt = (p, q) => aJ * Math.pow(q / p, 2 / 3);
      const gaps = [
        { a: gapAt(3, 1), name: '3:1', depth: 0.96, wd: 0.016 },
        { a: gapAt(5, 2), name: '5:2', depth: 0.92, wd: 0.013 },
        { a: gapAt(7, 3), name: '', depth: 0.65, wd: 0.009 },
        { a: gapAt(2, 1), name: '2:1', depth: 0.97, wd: 0.022 }
      ];
      const aMin = 2.0, aMax = 3.5, bins = 150;
      const left = 14, right = w - 14, base = h - 34, topY = 30;
      const xOf = a => left + (a - aMin) / (aMax - aMin) * (right - left);
      const sig = z => 1 / (1 + Math.exp(-z));
      const rnd = seeded(7);
      const vals = [];
      let max = 0;
      for (let i = 0; i < bins; i++) {
        const a = aMin + (i + 0.5) * (aMax - aMin) / bins;
        let f = sig((a - 2.13) / 0.025) * (1 - sig((a - 3.33) / 0.035));
        f *= 0.55 + 0.45 * Math.exp(-Math.pow((a - 2.38) / 0.22, 2)) + 0.25 * Math.exp(-Math.pow((a - 3.1) / 0.14, 2));
        for (const g of gaps) f *= 1 - g.depth * Math.exp(-Math.pow((a - g.a) / g.wd, 2));
        f *= 0.9 + 0.2 * rnd();
        vals.push(f);
        max = Math.max(max, f);
      }
      const bw = (right - left) / bins;
      ctx.fillStyle = 'rgba(177,151,252,.85)';
      vals.forEach((v, i) => {
        const bh = (v / max) * (base - topY);
        ctx.fillRect(left + i * bw, base - bh, Math.max(1, bw - 0.6), bh);
      });
      ctx.strokeStyle = 'rgba(233,236,245,.4)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left, base + 0.5); ctx.lineTo(right, base + 0.5); ctx.stroke();
      for (const g of gaps) {
        if (!g.name) continue;
        const x = xOf(g.a);
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = 'rgba(255,212,59,.65)';
        ctx.beginPath(); ctx.moveTo(x, topY - 6); ctx.lineTo(x, base); ctx.stroke();
        ctx.setLineDash([]);
        label(ctx, g.name, x, topY - 10, { align: 'center', size: 10.5, weight: 700, color: '#ffd43b' });
      }
      [2.0, 2.5, 3.0, 3.5].forEach(a => {
        label(ctx, a.toFixed(1), xOf(a), base + 14, { align: a === 2.0 ? 'left' : a === 3.5 ? 'right' : 'center', size: 9.5 });
      });
      label(ctx, '태양과의 평균 거리(AU)', w / 2, base + 27, { align: 'center', size: 9.5, color: 'rgba(233,236,245,.5)' });
    },

    /* 1-6 진자 파동(위에서 본 모습): 60초 동안 k번째 진자가 51 + k번 흔들려요 */
    pendulum(ctx, w, h) {
      const N = 15, T = 60, t0 = 7.5;
      const left = 26, right = w - 26;
      const A = h * 0.32, cy = h / 2;
      const gap = (right - left) / (N - 1);
      const xs = [], ys = [];
      for (let k = 0; k < N; k++) {
        const x = left + k * gap;
        ctx.strokeStyle = 'rgba(116,192,252,.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, cy - A - 6); ctx.lineTo(x, cy + A + 6); ctx.stroke();
        const f = (51 + k) / T;
        for (let i = 10; i >= 1; i--) {
          const y = cy + A * Math.cos(TAU * f * (t0 - i * 0.035));
          ctx.fillStyle = 'rgba(116,192,252,' + (0.05 + 0.02 * (10 - i)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill();
        }
        xs.push(x);
        ys.push(cy + A * Math.cos(TAU * f * t0));
      }
      ctx.strokeStyle = 'rgba(116,192,252,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      xs.forEach((x, i) => (i ? ctx.lineTo(x, ys[i]) : ctx.moveTo(x, ys[i])));
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = '#74c0fc'; ctx.shadowBlur = 8;
      ctx.fillStyle = '#a5d8ff';
      xs.forEach((x, i) => { ctx.beginPath(); ctx.arc(x, ys[i], 5, 0, TAU); ctx.fill(); });
      ctx.restore();
    }
  };

  /* 첫 화면의 큰 펜로즈 타일링(한 번만 그려 두고 돌려요) */
  function drawHeroTiling(ctx, size, edge) {
    ctx.fillStyle = SCREEN_BG;
    ctx.fillRect(0, 0, size, size);
    drawTiling(ctx, size, size, {
      N: 5, edge: edge, lineWidth: 1.6,
      fill: t => {
        const shade = ((t.j + t.k) % 5) * 3;
        return t.type === 2
          ? 'hsl(28, 92%, ' + (52 + shade) + '%)'
          : 'hsl(36, 85%, ' + (80 + shade * 0.6) + '%)';
      }
    });
  }

  window.SCREEN_BG = SCREEN_BG;
  window.THUMBS = THUMBS;
  window.drawHeroTiling = drawHeroTiling;
  window.vignette = vignette;
})();
