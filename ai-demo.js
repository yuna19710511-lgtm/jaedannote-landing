/* AI 재단노트 랜딩 — 핵심 기능 시연 (12/3)
   ① 사진 한 장: 현장에서 손으로 쓴 종이 도면 → AI 스캔 → 글씨마다 인식 상자 → 부품표가 한 줄씩 채워짐.
      애매한 숫자는 노란색(앱의 "도면과 비교해 주세요" 표시와 같은 방식).
   ② 말 한마디: 마이크·음성 파형 → 말이 받아 적히며 부품이 하나씩 들어감 → "2번 수량 8개로" 말로 고치기.
   화면에 보일 때만 돌고, 끝나면 잠시 쉬었다가 처음부터 다시. 동작 줄이기 설정이면 완성된 모습만 보여줌. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; };

  // 화면에 보이는 동안만 loop(run)을 반복. run(alive)는 alive()가 false면 멈춰야 함
  function whenVisible(node, run) {
    let token = 0, on = false;
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !on) { on = true; const my = ++token; (async () => { while (my === token) { await run(() => my === token); await sleep(2600); } })(); }
      else if (!e.isIntersecting && on) { on = false; token++; }
    }, { threshold: .35 }).observe(node);
  }

  /* ================= ① 사진 한 장 ================= */
  const photo = document.querySelector('.demo-photo');
  if (photo) {
    const svg = photo.querySelector('.paper'), tbody = photo.querySelector('tbody'), state = photo.querySelector('.res-state'), scan = photo.querySelector('.scanbar');
    // 연필로 그은 듯한 흔들리는 선
    const wob = (x1, y1, x2, y2, j = 2.2) => { const mx = (x1 + x2) / 2 + (Math.random() - .5) * j * 2, my = (y1 + y2) / 2 + (Math.random() - .5) * j * 2;
      return `M${x1 + (Math.random() - .5) * j} ${y1 + (Math.random() - .5) * j} Q${mx} ${my} ${x2 + (Math.random() - .5) * j} ${y2 + (Math.random() - .5) * j}`; };
    const pen = { fill: 'none', stroke: '#33302b', 'stroke-width': 2.6, 'stroke-linecap': 'round', opacity: .88 };
    const g = el('g', { transform: 'rotate(-1.2 300 320)' }, svg);
    // 책장 앞모습 스케치
    const X = 70, Y = 96, W = 230, H = 210;
    [[X, Y, X + W, Y], [X, Y + H, X + W, Y + H], [X, Y, X, Y + H], [X + W, Y, X + W, Y + H], [X + 8, Y + 70, X + W - 8, Y + 70], [X + 8, Y + 140, X + W - 8, Y + 140]]
      .forEach(([a, b, c, d]) => el('path', { d: wob(a, b, c, d), ...pen }, g));
    el('path', { d: wob(X, Y - 22, X + W, Y - 22, 1.2), ...pen, 'stroke-width': 1.6 }, g);
    el('path', { d: wob(X - 22, Y, X - 22, Y + H, 1.2), ...pen, 'stroke-width': 1.6 }, g);
    const hand = (x, y, t, size = 34, rot = 0, extra = {}) => { const e = el('text', { x, y, 'font-size': size, transform: `rotate(${rot} ${x} ${y})`, class: 'hw', ...extra }, g); e.textContent = t; return e; };
    hand(X + W / 2 - 22, Y - 30, '800', 30, -2);
    hand(X - 30, Y + H / 2 + 26, '720', 30, -88);
    hand(X + W + 34, Y + 40, '깊이 560', 28, 4);
    hand(X + W + 40, Y + 150, '선반 2', 30, -3);
    // 부품 목록 (AI가 읽는 줄)
    const LINES = [
      { t: '* 전부 18T', y: 384, size: 36, rot: -1.5 },
      { t: '측판  720 x 560  - 2장', y: 446, size: 38, rot: -.8 },
      { t: '상·하판 764 x 560 - 2', y: 506, size: 38, rot: .6 },
      { t: '선반  764 x 54O  - 2', y: 566, size: 38, rot: -1 },
    ];
    const lineEls = LINES.map(l => hand(46, l.y, l.t, l.size, l.rot));
    el('path', { d: wob(40, 600, 300, 604, 1.4), ...pen, 'stroke-width': 1.4, opacity: .5 }, g);   // 밑줄
    const ROWS = [['측판', 18, 720, 560, 2], ['상·하판', 18, 764, 560, 2], ['선반', 18, 764, 540, 2, true]];

    let boxes = [];
    const makeBoxes = () => { boxes.forEach(b => b.remove()); boxes = lineEls.map((t, i) => { const b = t.getBBox();
      const r = el('rect', { x: b.x - 8, y: b.y - 4, width: b.width + 16, height: b.height + 8, rx: 8, class: 'ocr' + (i === 3 ? ' warn' : '') }, g);
      const tag = el('text', { x: b.x + b.width + 4, y: b.y - 8, class: 'ocr-tag' + (i === 3 ? ' warn' : ''), 'text-anchor': 'end' }, g);
      tag.textContent = i === 0 ? '두께 18T' : i === 3 ? '540? 확인' : `부품 ${i}`; return [r, tag]; }).flat(); };

    const row = (r, i) => `<tr class="${r[5] ? 'warn' : ''}"><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`;
    const finalState = () => { tbody.innerHTML = ROWS.map(row).join(''); [...tbody.rows].forEach(tr => tr.classList.add('in')); boxes.forEach(b => b.classList.add('on')); state.textContent = '부품 3종 · 6개 인식'; state.className = 'res-state done'; };

    document.fonts.ready.then(() => {
      makeBoxes();
      if (reduce) { finalState(); return; }
      whenVisible(photo, async alive => {
        tbody.innerHTML = ''; boxes.forEach(b => b.classList.remove('on')); state.textContent = '사진 분석 중…'; state.className = 'res-state';
        scan.classList.remove('go'); void scan.offsetWidth; scan.classList.add('go');
        await sleep(1700); if (!alive()) return;
        boxes[0].classList.add('on'); boxes[1].classList.add('on'); await sleep(500);
        for (let i = 0; i < ROWS.length; i++) { if (!alive()) return;
          boxes[(i + 1) * 2].classList.add('on'); boxes[(i + 1) * 2 + 1].classList.add('on');
          await sleep(350); tbody.insertAdjacentHTML('beforeend', row(ROWS[i])); const tr = tbody.lastElementChild; void tr.offsetWidth; tr.classList.add('in');
          await sleep(650); }
        state.textContent = '부품 3종 · 6개 인식'; state.className = 'res-state done';
        await sleep(3800);
      });
    });
  }

  /* ================= ② 말 한마디 ================= */
  const voice = document.querySelector('.demo-voice');
  if (voice) {
    const speech = voice.querySelector('.speech'), list = voice.querySelector('.vlist'), mic = voice.querySelector('.mic'), state = voice.querySelector('.res-state');
    const wave = voice.querySelector('.wave'); for (let i = 0; i < 28; i++) wave.appendChild(document.createElement('i'));
    const SAY = [
      { t: '18T, 720에 560 두 장,', row: ['720', '560', 2] },
      { t: ' 764에 560 두 장,', row: ['764', '560', 2] },
      { t: ' 선반 764에 540 두 장', row: ['764', '540', 2] },
    ];
    const item = (r, i) => `<li><b>${i + 1}</b><span>18T</span><span>${r[0]} × ${r[1]}</span><span class="q">${r[2]}개</span></li>`;
    const finalState = () => { speech.innerHTML = '<span class="said">“2번 수량 8개로”</span>'; list.innerHTML = SAY.map((s, i) => item(i === 1 ? [s.row[0], s.row[1], 8] : s.row, i)).join('');
      [...list.children].forEach(li => li.classList.add('in')); list.children[1].classList.add('fixed'); speech.insertAdjacentHTML('afterbegin', '<small class="fix-tag">말로 고치기</small>'); state.textContent = '부품 3종 · 12개'; state.className = 'res-state done'; };
    if (reduce) finalState();
    else whenVisible(voice, async alive => {
      list.innerHTML = ''; speech.innerHTML = ''; state.textContent = '듣는 중…'; state.className = 'res-state';
      mic.classList.add('live');
      const cur = document.createElement('span'); cur.className = 'said'; speech.appendChild(cur);
      speech.insertAdjacentHTML('afterbegin', '<span class="q1">“</span>');
      for (let s = 0; s < SAY.length; s++) {
        for (const ch of SAY[s].t) { if (!alive()) return; cur.textContent += ch; await sleep(ch === ' ' ? 40 : 75); }
        list.insertAdjacentHTML('beforeend', item(SAY[s].row, s)); const li = list.lastElementChild; void li.offsetWidth; li.classList.add('in');
        await sleep(260);
      }
      cur.textContent += '”'; mic.classList.remove('live'); state.textContent = '부품 3종 · 6개'; state.className = 'res-state done';
      await sleep(1500); if (!alive()) return;
      // 말로 고치기
      speech.innerHTML = '<small class="fix-tag">말로 고치기</small>'; const c2 = document.createElement('span'); c2.className = 'said'; speech.appendChild(c2);
      mic.classList.add('live'); state.textContent = '듣는 중…'; state.className = 'res-state';
      for (const ch of '“2번 수량 8개로”') { if (!alive()) return; c2.textContent += ch; await sleep(85); }
      mic.classList.remove('live'); await sleep(300);
      const li2 = list.children[1]; if (li2) { li2.classList.add('fixed'); li2.querySelector('.q').textContent = '8개'; }
      state.textContent = '부품 3종 · 12개'; state.className = 'res-state done';
      await sleep(3800); if (li2) li2.classList.remove('fixed');
    });
  }
})();
