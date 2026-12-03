/* AI 재단노트 랜딩 — 3D 장면 (Three.js)
   화면 전체 뒤에 고정된 캔버스 하나로 첫 화면과 재단 시뮬레이션을 이어서 보여준다.
   - 첫 화면: 원목 합판 한 장이 공중에 떠서 마우스를 따라 기울고, 레이저가 표면을 훑으며 불꽃이 튄다.
   - 스크롤(#sim 진행도 P 0→1): 합판이 눕고 치수 표시 → 부품 배치선 → 레이저 재단 9회 → 부품 분리·자투리 떨어짐
     → 부품이 날아가 3D 책장으로 조립 → 카메라가 돌며 완성.
   12/3 v2 "더 화려하게": 블룸(빛 번짐), AI 코어 구슬 + 데이터 입자 흐름, AI 스캔 막, 홀로그램 상자,
   AI 분석 패널(HTML .hud), 완성 시 모서리 빛 + 바닥 빛 고리.
   WebGL이 안 되면 html.has3d가 붙지 않고 sim.js의 평면(SVG) 버전이 그대로 쓰인다.
   three / three/addons 주소는 index.html의 importmap. */
(async () => {
  let THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass;
  try {
    THREE = await import('three');
    ({ EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js'));
    ({ RenderPass } = await import('three/addons/postprocessing/RenderPass.js'));
    ({ UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js'));
    ({ OutputPass } = await import('three/addons/postprocessing/OutputPass.js'));
  } catch (e) { return; }
  const canvas = document.getElementById('gl');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }
  if (!renderer.getContext()) return;
  document.documentElement.classList.add('has3d');

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 860 ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  { // 배경: 가운데가 살짝 밝은 남색 + 보랏빛 기운
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#0a1220'; g.fillRect(0, 0, 512, 512);
    let r = g.createRadialGradient(330, 220, 0, 330, 220, 360); r.addColorStop(0, 'rgba(40,80,140,.55)'); r.addColorStop(1, 'rgba(10,18,32,0)'); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    r = g.createRadialGradient(120, 430, 0, 120, 430, 300); r.addColorStop(0, 'rgba(90,50,150,.28)'); r.addColorStop(1, 'rgba(10,18,32,0)'); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
  }
  scene.fog = new THREE.Fog(0x0a1220, 6, 14);
  const FOV = 32, camera = new THREE.PerspectiveCamera(FOV, 1, .05, 60);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x1a1208, .75));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.1);
  key.position.set(2.2, 4.2, 2.6); key.castShadow = true;
  key.shadow.mapSize.set(innerWidth < 860 ? 1024 : 2048, innerWidth < 860 ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: .5, far: 12 });
  key.shadow.bias = -.0004; key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, .55); rim.position.set(-3, 1.5, -2.5); scene.add(rim);

  /* ---------- textures (그려서 만든 나뭇결·합판 단면) ---------- */
  function woodTex() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 1024, 512); grd.addColorStop(0, '#e6c899'); grd.addColorStop(.5, '#dcb986'); grd.addColorStop(1, '#d2ab74');
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 170; i++) {
      const y0 = Math.random() * 512, a = 2 + Math.random() * 9, f = .003 + Math.random() * .008, ph = Math.random() * 6;
      g.strokeStyle = `rgba(${110 + Math.random() * 40 | 0},${70 + Math.random() * 30 | 0},35,${.04 + Math.random() * .12})`;
      g.lineWidth = .5 + Math.random() * 2.4; g.beginPath();
      for (let x = 0; x <= 1024; x += 12) { const y = y0 + Math.sin(x * f + ph) * a + Math.sin(x * f * 3.3 + ph) * a * .3; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  }
  function plyTex() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
    const n = 9, h = 256 / n;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#c99d62' : '#ead2a6'; g.fillRect(0, i * h, 64, h); g.fillStyle = 'rgba(70,45,20,.55)'; g.fillRect(0, i * h, 64, 1.5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function glowTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,160,80,.6)') {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, inner); r.addColorStop(.25, mid); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }
  function textSprite(text, { size = 56, color = '#ffffff', bg = 'rgba(10,18,32,.72)', w = 512 } = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = 128; const g = c.getContext('2d');
    g.font = `700 ${size}px "Pretendard Variable", Pretendard, sans-serif`;
    const tw = Math.min(w - 8, g.measureText(text).width + 56);
    if (bg) { g.fillStyle = bg; const x = (w - tw) / 2; g.beginPath(); g.roundRect(x, 20, tw, 88, 44); g.fill(); }
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 66);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }));
    s.userData.aspect = w / 128; s.renderOrder = 10; return s;
  }

  const wood = woodTex(), ply = plyTex();
  const faceMat = new THREE.MeshStandardMaterial({ map: wood, roughness: .6, metalness: 0 });
  const edgeMat = new THREE.MeshStandardMaterial({ map: ply, roughness: .8 });
  const MATS = [edgeMat, edgeMat, faceMat, faceMat, edgeMat, edgeMat];
  const wasteFace = new THREE.MeshStandardMaterial({ map: wood, roughness: .7, transparent: true });
  const wasteEdge = new THREE.MeshStandardMaterial({ map: ply, roughness: .8, transparent: true });
  const WMATS = [wasteEdge, wasteEdge, wasteFace, wasteFace, wasteEdge, wasteEdge];
  const edgeMatGlow = new THREE.LineBasicMaterial({ transparent: true, opacity: 0 }); edgeMatGlow.color.setRGB(.35, 1.25, 1.5);   // 완성 때 부품 모서리 빛

  /* ---------- data (mm, 원장 왼쪽 위 기준) ---------- */
  const T = .018, SW = 2.44, SH = 1.22;
  const PARTS = [
    ['측판', 0, 0, 720, 560], ['측판', 724, 0, 720, 560], ['상판', 1448, 0, 764, 560],
    ['하판', 0, 564, 764, 560], ['선반', 768, 564, 764, 540], ['선반', 1536, 564, 764, 540],
  ];
  // 책장 조립 위치 (바닥 y=-T/2 기준): [x, y, z, 옆판처럼 세우기]
  const B = -T / 2;
  const ASM = [
    [-.391, B + .36, 0, true], [.391, B + .36, 0, true], [0, B + .711, 0, false],
    [0, B + .009, 0, false], [0, B + .25, .01, false], [0, B + .48, .01, false],
  ];
  const WASTE = [[2216, 0, 224, 560], [2304, 564, 136, 560], [0, 1128, 2440, 92]];
  const CUTS = [[0, 562, 2440, 562], [0, 1126, 2440, 1126], [722, 0, 722, 560], [1446, 0, 1446, 560], [2214, 0, 2214, 560],
                [766, 564, 766, 1124], [1534, 564, 1534, 1124], [2302, 564, 2302, 1124], [768, 1106, 2302, 1106]];
  const lx = mm => mm / 1000 - SW / 2, lz = mm => mm / 1000 - SH / 2;   // 원장 mm → 판 로컬 좌표

  /* ---------- board (원장 + 배치선 + 재단선 + 글자) ---------- */
  const board = new THREE.Group(); scene.add(board);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(SW, T, SH), MATS); sheet.castShadow = sheet.receiveShadow = true; board.add(sheet);
  const TOP = T / 2 + .0012;

  const outlineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0 }); outlineMat.color.setRGB(.45, 1.8, 2.2);
  const outlines = PARTS.map(([, x, y, w, h]) => {
    const g = new THREE.Group();
    const pts = [V(lx(x), TOP, lz(y)), V(lx(x + w), TOP, lz(y)), V(lx(x + w), TOP, lz(y + h)), V(lx(x), TOP, lz(y + h))];
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), outlineMat.clone()); g.add(line);
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(w / 1000, h / 1000), new THREE.MeshBasicMaterial({ color: 0x5ee1ff, transparent: true, opacity: 0, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2; fill.position.set(lx(x + w / 2), TOP - .0004, lz(y + h / 2)); g.add(fill);
    board.add(g); return { line, fill };
  });
  const labels = PARTS.map(([name, x, y, w, h]) => { const s = textSprite(`${name} ${w}×${h}`, { size: 50, color: '#16243a', bg: 'rgba(255,255,255,.82)' });
    s.position.set(lx(x + w / 2), .05, lz(y + h / 2)); board.add(s); return s; });

  const grooveMat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); grooveMat.color.setRGB(3.2, 1.35, .4);
  const cuts = CUTS.map(([x1, y1, x2, y2]) => {
    const piv = new THREE.Object3D(); piv.position.set(lx(x1), TOP + .0006, lz(y1));
    const horiz = y1 === y2; piv.rotation.y = horiz ? 0 : -Math.PI / 2;
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(.5, 0, 0);
    const m = new THREE.Mesh(geo, grooveMat); m.rotation.x = -Math.PI / 2; m.scale.set(.0001, .011, 1); piv.add(m);
    const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.scale.set(.0001, .04, 1); piv.add(glow);
    board.add(piv);
    const L = Math.hypot(x2 - x1, y2 - y1) / 1000;
    return { m, glow, L, a: V(lx(x1), TOP, lz(y1)), b: V(lx(x2), TOP, lz(y2)) };
  });

  const dimMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0 }); dimMat.color.setRGB(.4, 1.7, 2.1);
  const dz = -SH / 2 - .1, dx = SW / 2 + .1;
  board.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    V(-SW / 2, TOP, dz), V(SW / 2, TOP, dz), V(-SW / 2, TOP, dz - .04), V(-SW / 2, TOP, dz + .04), V(SW / 2, TOP, dz - .04), V(SW / 2, TOP, dz + .04),
    V(dx, TOP, -SH / 2), V(dx, TOP, SH / 2), V(dx - .04, TOP, -SH / 2), V(dx + .04, TOP, -SH / 2), V(dx - .04, TOP, SH / 2), V(dx + .04, TOP, SH / 2),
  ]), dimMat));
  const dimW = textSprite('2440', { color: '#5ee1ff', bg: 'rgba(10,18,32,.85)' }); dimW.position.set(0, .03, dz); board.add(dimW);
  const dimH = textSprite('1220', { color: '#5ee1ff', bg: 'rgba(10,18,32,.85)' }); dimH.position.set(dx, .03, 0); board.add(dimH);

  /* ---------- parts & waste (원장을 자른 뒤 따로 움직이는 조각) ---------- */
  const parts = PARTS.map(([, x, y, w, h], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w / 1000, T, h / 1000), MATS); m.castShadow = m.receiveShadow = true; m.visible = false; scene.add(m);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), edgeMatGlow));
    const local = V(lx(x + w / 2), 0, lz(y + h / 2));
    const [ax, ay, az, stand] = ASM[i];
    const q = new THREE.Quaternion(); if (stand) q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    return { m, local, asmPos: V(ax, ay, az), asmQ: q, out: V(local.x, 0, local.z).normalize() };
  });
  const waste = WASTE.map(([x, y, w, h]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w / 1000, T, h / 1000), WMATS); m.visible = false; m.castShadow = true; scene.add(m);
    return { m, local: V(lx(x + w / 2), 0, lz(y + h / 2)) }; });
  const done = textSprite('책장 완성 · 800 × 720 × 560', { color: '#5ee1ff', bg: 'rgba(10,18,32,.8)', w: 900, size: 54 });
  done.position.set(0, .8, .34); done.material.opacity = 0; scene.add(done);

  /* ground (그림자만 받는 바닥) */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -T / 2 - .001; ground.receiveShadow = true; scene.add(ground);
  const gridH = new THREE.GridHelper(8, 32, 0x2a4a70, 0x1a2e48); gridH.position.y = -T / 2 - .002; gridH.material.transparent = true; gridH.material.opacity = 0; scene.add(gridH);

  /* ---------- laser head + sparks ---------- */
  const laser = new THREE.Group(); scene.add(laser);
  { const m = new THREE.MeshBasicMaterial(); m.color.setRGB(4, 3, 2.2); laser.add(new THREE.Mesh(new THREE.SphereGeometry(.011, 16, 12), m)); }
  const lGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); lGlow.scale.set(.22, .22, 1); laser.add(lGlow);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.0025, .0025, .7, 8, 1, true), new THREE.MeshBasicMaterial({ transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false })); beam.material.color.setRGB(3, 1.5, .6);
  beam.position.y = .35; laser.add(beam);
  const lLight = new THREE.PointLight(0xff8a3d, 0, 1.2, 1.6); laser.add(lLight);

  const SN = 600, sPos = new Float32Array(SN * 3), sCol = new Float32Array(SN * 3), sVel = new Float32Array(SN * 3), sLife = new Float32Array(SN);
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const sparks = new THREE.Points(sGeo, new THREE.PointsMaterial({ size: .022, map: glowTex('rgba(255,255,255,1)', 'rgba(255,200,120,.8)'), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.material.color.setRGB(2.6, 2.6, 2.6); sparks.frustumCulled = false; scene.add(sparks);
  let sNext = 0;
  function spawn(p, n) { for (let k = 0; k < n; k++) { const i = sNext; sNext = (sNext + 1) % SN;
    sPos[i * 3] = p.x; sPos[i * 3 + 1] = p.y; sPos[i * 3 + 2] = p.z;
    const a = Math.random() * Math.PI * 2, s = .4 + Math.random() * 1.1;
    sVel[i * 3] = Math.cos(a) * s * .6; sVel[i * 3 + 1] = .5 + Math.random() * 1.2; sVel[i * 3 + 2] = Math.sin(a) * s * .6; sLife[i] = .35 + Math.random() * .45; } }
  function stepSparks(dt, floorY) { for (let i = 0; i < SN; i++) { if (sLife[i] <= 0) { sCol[i * 3] = sCol[i * 3 + 1] = sCol[i * 3 + 2] = 0; continue; }
    sLife[i] -= dt; sVel[i * 3 + 1] -= 3.2 * dt;
    sPos[i * 3] += sVel[i * 3] * dt; sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt; sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
    if (sPos[i * 3 + 1] < floorY) { sPos[i * 3 + 1] = floorY; sVel[i * 3 + 1] *= -.35; sVel[i * 3] *= .6; sVel[i * 3 + 2] *= .6; }
    const l = clamp(sLife[i] / .6); sCol[i * 3] = l; sCol[i * 3 + 1] = l * .62; sCol[i * 3 + 2] = l * .28; }
    sGeo.attributes.position.needsUpdate = sGeo.attributes.color.needsUpdate = true; }

  /* ---------- AI core (빛나는 구슬) ---------- */
  const core = new THREE.Group(); scene.add(core);
  const cyan = (k = 1) => new THREE.Color().setRGB(.45 * k, 2.1 * k, 2.6 * k);
  const coreIn = new THREE.Mesh(new THREE.SphereGeometry(.045, 24, 16), new THREE.MeshBasicMaterial({ color: cyan(1.3) })); core.add(coreIn);
  const coreWire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(.105, 1)), new THREE.LineBasicMaterial({ color: cyan(.9), transparent: true, opacity: .85 })); core.add(coreWire);
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(.16, .0025, 8, 96), new THREE.MeshBasicMaterial({ color: cyan(1), transparent: true, opacity: .8 })); core.add(coreRing);
  const coreRing2 = coreRing.clone(); coreRing2.scale.setScalar(1.3); core.add(coreRing2);
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,255,255,1)', 'rgba(94,225,255,.55)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .9 }));
  coreGlow.scale.set(.42, .42, 1); core.add(coreGlow);
  const coreLight = new THREE.PointLight(0x5ee1ff, .3, 1.4, 2); core.add(coreLight);

  /* ---------- data stream: 코어에서 판으로 흘러가는 입자 ---------- */
  const FN = innerWidth < 860 ? 220 : 420, fPos = new Float32Array(FN * 3), fCol = new Float32Array(FN * 3);
  const fGeo = new THREE.BufferGeometry(); fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3)); fGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
  const flow = new THREE.Points(fGeo, new THREE.PointsMaterial({ size: .02, map: glowTex('rgba(255,255,255,1)', 'rgba(94,225,255,.7)'), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  flow.material.color.setRGB(2.2, 2.2, 2.2); flow.frustumCulled = false; scene.add(flow);
  const fData = Array.from({ length: FN }, (_, i) => { const pi = i % PARTS.length, [, x, y, w, h] = PARTS[pi];
    return { ph: Math.random(), sp: .35 + Math.random() * .45,
      hero: V((Math.random() - .5) * SW * .9, TOP, (Math.random() - .5) * SH * .9),
      sim: V(lx(x + w * (.15 + Math.random() * .7)), TOP, lz(y + h * (.15 + Math.random() * .7))) }; });

  /* ---------- AI scan: 판을 훑는 빛의 막 ---------- */
  const scanTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d');
    const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.85, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = r; g.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(c); })();
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(SH + .12, .32), new THREE.MeshBasicMaterial({ map: scanTex, color: cyan(.55), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  scan.rotation.y = Math.PI / 2; scan.position.y = .16; board.add(scan);
  const scanLine = new THREE.Mesh(new THREE.PlaneGeometry(.012, SH + .12), new THREE.MeshBasicMaterial({ color: cyan(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  scanLine.rotation.x = -Math.PI / 2; scanLine.position.y = TOP + .001; board.add(scanLine);

  /* ---------- hologram boxes: 부품 자리에서 솟는 홀로그램 ---------- */
  const holos = PARTS.map(([, x, y, w, h]) => { const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w / 1000, .14, h / 1000)), new THREE.LineBasicMaterial({ color: cyan(1.2), transparent: true, opacity: 0 }));
    m.position.set(lx(x + w / 2), TOP + .07, lz(y + h / 2)); board.add(m); return m; });

  /* ---------- completion: 부품 모서리 빛 + 바닥 빛 고리 ---------- */
  const rings = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(.5, .506, 96), new THREE.MeshBasicMaterial({ color: cyan(1.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = -T / 2 + .004; scene.add(m); return m; });

  /* ---------- floating dust (깊이감) ---------- */
  const DN = innerWidth < 860 ? 350 : 800, dPos = new Float32Array(DN * 3), dSeed = new Float32Array(DN);
  for (let i = 0; i < DN; i++) { dPos[i * 3] = (Math.random() - .5) * 10; dPos[i * 3 + 1] = (Math.random() - .3) * 5; dPos[i * 3 + 2] = (Math.random() - .5) * 8; dSeed[i] = Math.random() * 100; }
  const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: .02, color: 0x9fdcff, map: glowTex('rgba(255,255,255,1)', 'rgba(160,220,255,.5)'), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(dust);

  /* ---------- bloom ---------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .6, .4, 1.05); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------- layout / camera fitting ---------- */
  let W = 1, H = 1, wide = true, portrait = false;
  function resize() {
    W = innerWidth; H = innerHeight; wide = W > 860; portrait = W / H < .8;
    renderer.setSize(W, H, false); composer.setPixelRatio(Math.min(devicePixelRatio, wide ? 1.5 : 1.25)); composer.setSize(W, H); camera.aspect = W / H;
    // 글이 있는 쪽을 피해서 장면을 오른쪽(PC) / 아래쪽(모바일)으로 민다
    if (wide) camera.setViewOffset(W, H, -W * .17, 0, W, H); else camera.setViewOffset(W, H, 0, -H * .14, W, H);
    camera.updateProjectionMatrix();
    const ls = wide ? 1 : 1.2;
    labels.forEach(s => s.scale.set(.115 * ls * s.userData.aspect, .115 * ls, 1));
    [dimW, dimH].forEach(s => s.scale.set(.085 * ls * s.userData.aspect, .085 * ls, 1));
    done.scale.set(.085 * done.userData.aspect * (wide ? 1 : 1.3), .085 * (wide ? 1 : 1.3), 1);
  }
  const tanH = Math.tan(FOV / 2 * Math.PI / 180);
  function fit(base, needW, needH) { const effW = camera.aspect * (wide ? .64 : .96), effH = wide ? .9 : .62;
    return Math.max(base, needW / (2 * tanH * effW), needH / (2 * tanH * effH)); }

  /* ---------- input ---------- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => { mouse.tx = e.clientX / W * 2 - 1; mouse.ty = e.clientY / H * 2 - 1; }, { passive: true });

  /* ---------- HTML 연결 ---------- */
  const sim = document.getElementById('sim'), steps = [...document.querySelectorAll('.steps li')], bar = document.querySelector('.progress i');
  const nParts = document.querySelector('.readout [data-k="parts"]'), nCuts = document.querySelector('.readout [data-k="cuts"]');
  const STEP_AT = [0, .12, .32, .53, .62];
  const hud = document.querySelector('.hud'), hudLines = [...document.querySelectorAll('.hud-log li')], hudPct = document.querySelector('.hud-pct'), hudBar = document.querySelector('.hud-bar b'), hudState = document.querySelector('.hud-state');

  /* ---------- frame ---------- */
  const tmpQ = new THREE.Quaternion(), heroQ = new THREE.Quaternion(), flatQ = new THREE.Quaternion(), camPos = V(0, 0, 0), camTgt = V(0, 0, 0);
  let last = performance.now(), time = 0;
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; time += reduce ? 0 : dt;
    const r = sim.getBoundingClientRect();
    const P = clamp(-r.top / (r.height - H));
    const Hh = clamp((H - r.top) / H);                   // 첫 화면 → 시뮬레이션 전환: 시뮬레이션 구간이 아래에서 올라오는 동안
    const intro = clamp(scrollY / H);                    // 첫 화면을 얼마나 지나갔나
    const k = P > 0 ? 1 : ease(Hh);
    canvas.style.opacity = 1 - seg(-r.bottom + H, 0, H * .6);
    if (r.bottom < -H * .2 || (intro >= 1 && r.top > H)) { requestAnimationFrame(frame); return; }   // 다른 부분이 화면을 다 덮을 땐 쉬기
    mouse.x += (mouse.tx - mouse.x) * .06; mouse.y += (mouse.ty - mouse.y) * .06;

    /* board pose: hero(떠 있는 판) → sim(바닥에 눕힘). 세로 화면에서는 판을 세로로 돌려서 크게 */
    heroQ.setFromEuler(new THREE.Euler(1.12 + mouse.y * .18, -.42 + mouse.x * .35 + Math.sin(time * .4) * .05, .1));
    flatQ.setFromEuler(new THREE.Euler(0, portrait ? Math.PI / 2 : 0, 0));
    board.quaternion.slerpQuaternions(heroQ, flatQ, k);
    board.position.set(lerp(wide ? .22 : 0, 0, k), lerp(.15 + Math.sin(time * 1.1) * .035, 0, k), 0);
    board.scale.setScalar(lerp(wide ? .72 : .62, 1, k));
    board.updateMatrixWorld();

    /* camera: hero → 위에서 내려다봄(재단) → 비스듬히(조립) → 한 바퀴 돌며 완성 */
    const cutW = portrait ? SH + .5 : SW + .55, cutH = portrait ? SW + .35 : SH + .55;
    const heroD = fit(4.3, wide ? 2.6 : 2.0, 1.9), cutD = fit(3.4, cutW, cutH * (portrait ? 1.02 : .78)), asmD = fit(3.4, 1.7, 1.45);
    const a2 = ease(seg(P, .58, .8)), orb = seg(P, .78, 1) * .9 + (P >= 1 ? 0 : 0);
    const dHero = V(mouse.x * .15, .1 - mouse.y * .06, 1).normalize().multiplyScalar(heroD);
    const dCut = V(0, 1.45, .78 + P * .15).normalize().multiplyScalar(cutD);
    const ang = .78 - orb; const dAsm = V(Math.sin(ang) * 1.25, .72, Math.cos(ang) * 1.25).normalize().multiplyScalar(asmD);
    camPos.copy(dHero).lerp(dCut, k).lerp(dAsm, a2);
    camTgt.set(0, lerp(0, .34, a2), 0);
    camera.position.copy(camTgt).add(camPos); camera.lookAt(camTgt);

    /* dims, layout lines, labels */
    const dimO = seg(P, .03, .11) * (1 - seg(P, .48, .54));
    dimMat.opacity = dimO; dimW.material.opacity = dimH.material.opacity = dimO;
    let placed = 0;
    outlines.forEach((o, i) => { const t = seg(P, .12 + i * .028, .16 + i * .028); if (t >= 1) placed++;
      const fade = 1 - seg(P, .5, .55); o.line.material.opacity = t * fade; o.fill.material.opacity = t * .1 * fade;
      labels[i].material.opacity = t * (1 - seg(P, .52, .56)); });
    nParts.textContent = placed;

    /* laser cuts */
    const cs = seg(P, .32, .5) * cuts.length; let doneCuts = 0, laserOn = 0; const head = V(0, 0, 0);
    cuts.forEach((c, i) => { const t = clamp(cs - i); if (t >= 1) doneCuts++;
      const len = Math.max(.0001, c.L * t); c.m.scale.x = len; c.glow.scale.x = len;
      if (t > 0 && t < 1) { laserOn = 1; head.lerpVectors(c.a, c.b, t); } });
    grooveMat.opacity = 1 - seg(P, .54, .6); cuts.forEach(c => c.glow.material.opacity = .35 * grooveMat.opacity);
    nCuts.textContent = doneCuts;

    // hero: 레이저가 판 위를 천천히 훑는다
    let heroLaser = P === 0 ? (1 - seg(Hh, .35, .8)) : 0;
    if (heroLaser > 0) { head.set(Math.sin(time * .7) * 1.0, TOP, Math.sin(time * 1.3) * .45); }
    const lOn = Math.max(laserOn, heroLaser);
    laser.visible = lOn > .01;
    if (laser.visible) { const wp = board.localToWorld(head.clone()); laser.position.copy(wp); lLight.intensity = 2.2 * lOn; laser.scale.setScalar(lerp(.7, 1, lOn));
      if (!reduce) spawn(wp, laserOn ? 5 : 2); }
    stepSparks(dt, -T / 2);

    /* separate → assemble */
    const cut = P >= .53;
    sheet.visible = !cut; outlines.forEach(o => o.line.visible = o.fill.visible = !cut);
    const sep = ease(seg(P, .53, .6));
    parts.forEach((pt, i) => { pt.m.visible = cut; if (!cut) return;
      const start = board.localToWorld(pt.local.clone());
      const out = pt.out.clone().applyQuaternion(board.quaternion);
      const sp = start.add(V(0, .11 * sep, 0)).add(out.multiplyScalar(.08 * sep));
      const a = ease(seg(P, .6 + i * .035, .75 + i * .035));
      pt.m.position.lerpVectors(sp, pt.asmPos, a); pt.m.position.y += Math.sin(a * Math.PI) * .32;
      tmpQ.slerpQuaternions(board.quaternion, pt.asmQ, a); pt.m.quaternion.copy(tmpQ);
    });
    const wf = ease(seg(P, .55, .64));
    waste.forEach(w => { w.m.visible = cut && wf < 1; if (!w.m.visible) return;
      const p = board.localToWorld(w.local.clone()); w.m.position.copy(p).add(V(0, -.35 * wf, 0)); w.m.quaternion.copy(board.quaternion); });
    wasteFace.color.setScalar(lerp(1, .35, seg(P, .53, .57))); wasteEdge.color.copy(wasteFace.color); wasteFace.opacity = wasteEdge.opacity = 1 - wf;
    done.material.opacity = seg(P, .9, .97);

    ground.material.opacity = .38 * k; gridH.material.opacity = .35 * k * (1 - a2 * .4);

    /* AI core: 첫 화면에선 판 위쪽 모서리에, 재단 땐 판 뒤 위에, 조립 땐 책장 위에 */
    const cw = board.localToWorld(V(-.95, .5, -.3));
    cw.lerp(portrait ? V(0, .5, -1.45) : V(0, .78, -.32), k).lerp(V(0, 1.0, -.2), a2);   // 재단 땐 판 뒤쪽 위(세로 화면은 판 위쪽 끝 너머), 조립 땐 책장 위
    core.position.copy(cw); core.position.y += Math.sin(time * 1.6) * .025;
    const busy = Math.max(1 - Hh, seg(P, .06, .12) * (1 - seg(P, .3, .36)), seg(P, .88, .95));
    coreWire.rotation.set(time * .5, time * .7, 0); coreRing.rotation.set(Math.PI / 2 + Math.sin(time) * .3, time * 1.2, 0); coreRing2.rotation.set(time * .8, Math.PI / 3, time * .4);
    const pulse = 1 + Math.sin(time * 4) * .06 * busy; core.scale.setScalar((wide ? 1 : 1.15) * pulse * lerp(.9, 1, k) * lerp(1, .7, a2));
    coreGlow.material.opacity = .35 + .35 * busy; coreLight.intensity = (.15 + .35 * busy) * (1 - a2);

    /* data stream: 첫 화면(아무 데나) → 분석 단계(부품 자리로) */
    const fOn = P === 0 ? (1 - seg(Hh, .3, .8)) * .7 : seg(P, .05, .1) * (1 - seg(P, .3, .36));
    const fTo = new THREE.Vector3(), mid = new THREE.Vector3();
    for (let i = 0; i < FN; i++) { const d = fData[i]; const t = (time * d.sp + d.ph) % 1;
      fTo.copy(P > 0 ? d.sim : d.hero); board.localToWorld(fTo);
      mid.copy(core.position).lerp(fTo, .5); mid.y += .35;
      const u = 1 - t; const x = u * u * core.position.x + 2 * u * t * mid.x + t * t * fTo.x, y = u * u * core.position.y + 2 * u * t * mid.y + t * t * fTo.y, z = u * u * core.position.z + 2 * u * t * mid.z + t * t * fTo.z;
      fPos[i * 3] = x; fPos[i * 3 + 1] = y; fPos[i * 3 + 2] = z;
      const a = fOn * Math.sin(Math.PI * t); fCol[i * 3] = a * .5; fCol[i * 3 + 1] = a; fCol[i * 3 + 2] = a; }
    fGeo.attributes.position.needsUpdate = fGeo.attributes.color.needsUpdate = true;

    /* AI scan: 첫 화면에선 몇 초마다, 분석 단계에선 스크롤 따라 한 번 */
    let sx, so;
    if (P === 0) { const c = (time * .32) % 1.6; sx = lerp(-SW / 2, SW / 2, clamp(c)); so = (c < 1 ? Math.sin(Math.PI * c) : 0) * (1 - seg(Hh, .3, .8)); }
    else { const c = seg(P, .06, .2); sx = lerp(-SW / 2, SW / 2, c); so = Math.sin(Math.PI * c); }
    scan.position.x = scanLine.position.x = sx; scan.material.opacity = .55 * so; scanLine.material.opacity = so;

    /* hologram boxes rise as each part is recognised, then fade before cutting */
    holos.forEach((h, i) => { const t = seg(P, .12 + i * .028, .17 + i * .028); h.scale.y = Math.max(.001, ease(t)); h.position.y = TOP + .07 * ease(t);
      h.material.opacity = t * (1 - seg(P, .27, .33)) * .9; });

    /* completion glow */
    const fin = seg(P, .9, .97); edgeMatGlow.opacity = fin * .8;
    rings.forEach((m, i) => { const c = ((time * .45 + i / 3) % 1); m.scale.setScalar(.8 + c * 1.5); m.material.opacity = fin * (1 - c) * .4; });

    /* HUD */
    if (hud) { hud.style.opacity = k; let lastOn = -1;
      hudLines.forEach((li, i) => { const on = P >= +li.dataset.at; li.classList.toggle('on', on); if (on) lastOn = i; });
      hudLines.forEach((li, i) => li.classList.toggle('cur', i === lastOn));
      const pct = Math.round(P * 100); hudPct.textContent = pct + '%'; hudBar.style.width = pct + '%';
      hudState.textContent = P >= .93 ? '완료' : P > 0 ? '분석 중' : '대기'; hud.classList.toggle('done', P >= .93); }

    /* dust drift */
    for (let i = 0; i < DN; i++) dPos[i * 3 + 1] += Math.sin(time * .3 + dSeed[i]) * .0006;
    dGeo.attributes.position.needsUpdate = true; dust.rotation.y = time * .015;

    /* captions + progress */
    let s = 0; STEP_AT.forEach((at, i) => { if (P >= at) s = i; });
    steps.forEach((li, i) => li.classList.toggle('on', i === s));
    bar.style.width = (P * 100).toFixed(1) + '%';

    composer.render();
    requestAnimationFrame(frame);
  }
  addEventListener('resize', resize); resize();
  requestAnimationFrame(frame);
})();
