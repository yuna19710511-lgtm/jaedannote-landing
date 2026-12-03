/* AI 재단노트 랜딩 — 스크롤 재단 시뮬레이션
   스크롤 진행도(0→1)에 따라: 원장 등장 → 부품 배치 → 재단선(레이저) → 부품 분리·자투리 표시 → 책장으로 조립.
   좌표는 SVG viewBox(2800×1500) 기준, 원장은 (180,140)에서 2440×1220. */
(() => {
  const NS = 'http://www.w3.org/2000/svg', OX = 180, OY = 140;
  const svg = document.querySelector('.board'), sim = document.getElementById('sim');
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const lerp = (a, b, t) => a + (b - a) * t;

  // blueprint grid
  const grid = svg.querySelector('.grid-lines');
  for (let x = 0; x <= 2800; x += 100) el('path', { d: `M${x} 0 V1500` }, grid);
  for (let y = 0; y <= 1500; y += 100) el('path', { d: `M0 ${y} H2800` }, grid);

  // parts: [name, sheet x, y, w, h (원장 기준)], assembled front view of a bookshelf [x, y, w, h] (절대 좌표)
  const T = 26, AX = 840, AY = 218, AW = 1120, AH = 1064;
  const PARTS = [
    ['측판', 0, 0, 720, 560,      [AX, AY, T, AH]],
    ['측판', 724, 0, 720, 560,    [AX + AW - T, AY, T, AH]],
    ['상판', 1448, 0, 764, 560,   [AX + T, AY, AW - 2 * T, T]],
    ['하판', 0, 564, 764, 560,    [AX + T, AY + AH - T, AW - 2 * T, T]],
    ['선반', 768, 564, 764, 540,  [AX + T, AY + 355, AW - 2 * T, 24]],
    ['선반', 1536, 564, 764, 540, [AX + T, AY + 700, AW - 2 * T, 24]],
  ];
  const WASTE = [[2216, 0, 224, 560], [2304, 564, 136, 560], [0, 1128, 2440, 92]];
  const CUTS = [[0, 562, 2440, 562], [0, 1126, 2440, 1126], [722, 0, 722, 560], [1446, 0, 1446, 560], [2214, 0, 2214, 560],
                [766, 564, 766, 1124], [1534, 564, 1534, 1124], [2302, 564, 2302, 1124], [768, 1106, 2302, 1106]];

  const gParts = svg.querySelector('.parts'), gCuts = svg.querySelector('.cuts'), gWaste = svg.querySelector('.waste');
  const sheetG = svg.querySelector('.sheet-g'), dims = svg.querySelectorAll('.dim'), dimT = svg.querySelectorAll('.dim-t');
  const saw = svg.querySelector('.saw circle');
  const SCX = OX + 1220, SCY = OY + 610;
  const back = el('rect', { class: 'back', x: AX + T, y: AY + T, width: AW - 2 * T, height: AH - 2 * T }, gParts);
  const finTxt = el('text', { class: 'fin', x: AX + AW / 2, y: AY + AH + 90 }, svg); finTxt.textContent = '책장 완성 · 800 × 760 · 원장 1장';

  const parts = PARTS.map(([name, x, y, w, h, asm]) => {
    const g = el('g', { class: 'part' }, gParts), r = el('rect', { rx: 3 }, g);
    const t1 = el('text', {}, g), t2 = el('text', { class: 'sz' }, g);
    t1.textContent = name; t2.textContent = `${w} × ${h}`;
    const sx = OX + x, sy = OY + y, cx = sx + w / 2, cy = sy + h / 2, d = Math.hypot(cx - SCX, cy - SCY) || 1;
    return { g, r, t1, t2, s: [sx, sy, w, h], a: asm, dir: [(cx - SCX) / d, (cy - SCY) / d] };
  });
  const waste = WASTE.map(([x, y, w, h]) => { const g = el('g', {}, gWaste); el('rect', { x: OX + x, y: OY + y, width: w, height: h }, g);
    if (w > 130) { const t = el('text', { x: OX + x + w / 2, y: OY + y + h / 2 }, g); t.textContent = '자투리'; if (h > w) t.setAttribute('transform', `rotate(90 ${OX + x + w / 2} ${OY + y + h / 2})`); } return g; });
  const cuts = CUTS.map(([x1, y1, x2, y2]) => { const p = el('path', { d: `M${OX + x1} ${OY + y1} L${OX + x2} ${OY + y2}` }, gCuts); const L = Math.hypot(x2 - x1, y2 - y1);
    p.style.strokeDasharray = L; p.style.strokeDashoffset = L; return { p, L, x1: OX + x1, y1: OY + y1, x2: OX + x2, y2: OY + y2 }; });
  dims.forEach(d => { const L = d.getTotalLength(); d.style.strokeDasharray = L; d.dataset.l = L; });

  const steps = [...document.querySelectorAll('.steps li')], bar = document.querySelector('.progress i');
  const out = k => document.querySelector(`.readout [data-k="${k}"]`);
  const nParts = out('parts'), nCuts = out('cuts');
  const STEP_AT = [0, .14, .38, .60, .72];

  function render(p) {
    if (document.documentElement.classList.contains('has3d')) return;   // 3D가 켜지면 scene.js가 맡음
    // 1) sheet + dimension lines
    const a = ease(seg(p, 0, .1));
    sheetG.style.opacity = lerp(0, 1, a) * lerp(1, .12, seg(p, .6, .7)) * lerp(1, 0, seg(p, .72, .8));
    sheetG.style.transform = `translateY(${lerp(60, 0, a)}px)`;
    dims.forEach(d => d.style.strokeDashoffset = d.dataset.l * (1 - seg(p, .04, .14)));
    dimT.forEach(t => t.style.opacity = seg(p, .1, .14));

    // 2) parts drop onto the sheet one by one
    let placed = 0;
    parts.forEach((pt, i) => {
      const inT = ease(seg(p, .15 + i * .035, .19 + i * .035)); if (inT >= 1) placed++;
      const sep = ease(seg(p, .6, .7)) * 60;                                    // 4) move apart
      const asmT = ease(seg(p, .7 + i * .02, .8 + i * .02));                // 5) assemble
      let [x, y, w, h] = pt.s; x += pt.dir[0] * sep; y += pt.dir[1] * sep - (1 - inT) * 90;
      const [ax, ay, aw, ah] = pt.a;
      x = lerp(x, ax, asmT); y = lerp(y, ay, asmT); w = lerp(w, aw, asmT); h = lerp(h, ah, asmT);
      pt.r.setAttribute('x', x); pt.r.setAttribute('y', y); pt.r.setAttribute('width', w); pt.r.setAttribute('height', h);
      pt.g.style.opacity = inT;
      const lab = 1 - seg(asmT, 0, .25);
      pt.t1.setAttribute('x', x + w / 2); pt.t1.setAttribute('y', y + h / 2 - (innerWidth < 860 ? 40 : 22)); pt.t1.style.opacity = lab;
      pt.t2.setAttribute('x', x + w / 2); pt.t2.setAttribute('y', y + h / 2 + (innerWidth < 860 ? 46 : 26)); pt.t2.style.opacity = lab;
      pt.g.classList.toggle('lit', p > .58 && p < .7);
    });
    nParts.textContent = placed;

    // 3) laser cuts, one after another
    let done = 0; saw.style.opacity = 0;
    const cs = seg(p, .39, .58) * cuts.length;
    cuts.forEach((c, i) => { const t = clamp(cs - i); c.p.style.strokeDashoffset = c.L * (1 - t); if (t >= 1) done++;
      if (t > 0 && t < 1) { saw.style.opacity = 1; saw.setAttribute('cx', lerp(c.x1, c.x2, t)); saw.setAttribute('cy', lerp(c.y1, c.y2, t)); } });
    gCuts.style.opacity = 1 - seg(p, .62, .7);
    nCuts.textContent = done;

    // 4) waste marked, then fades for assembly
    gWaste.style.opacity = seg(p, .6, .66) * (1 - seg(p, .72, .78));

    // 6) finished bookshelf: back panel + size label
    const fin = seg(p, .9, .97); back.style.opacity = fin * .9; finTxt.style.opacity = fin;

    // captions + progress bar
    let s = 0; STEP_AT.forEach((at, i) => { if (p >= at) s = i; });
    steps.forEach((li, i) => li.classList.toggle('on', i === s));
    bar.style.width = (p * 100).toFixed(1) + '%';
  }

  let ticking = false;
  const update = () => { ticking = false; const r = sim.getBoundingClientRect(); render(clamp(-r.top / (r.height - innerHeight))); };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
})();
