(function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const BP = window.BeyParts, S = window.BeySim;
  const KEY = 'bey-arena-build-v1';
  let sel; try { sel = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!sel || !BP.cats.every(c => sel[c])) sel = { rings: 'bound', disks: 'w6bal', gears: 'normal', bases: 'grip', beasts: 'dragoon' };

  // ---------- tabs ----------
  $$('nav button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  function showTab(t) {
    $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('.tab').forEach(s => s.classList.toggle('show', s.id === 'tab-' + t));
  }
  // ---------- builder ----------
  const star = v => Math.round(v * 10) / 10;
  function drawBuilder() {
    const el = $('#builder'); el.innerHTML = '';
    BP.cats.forEach(c => {
      const l = document.createElement('label'); l.textContent = BP.catLabel[c];
      const s = document.createElement('select');
      BP.P[c].forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; if (sel[c] === p.id) o.selected = true; s.appendChild(o); });
      s.onchange = () => { sel[c] = s.value; localStorage.setItem(KEY, JSON.stringify(sel)); drawStats(); };
      l.appendChild(s); el.appendChild(l);
    });
    drawStats();
  }
  function drawStats() {
    const b = BP.build(sel);
    $('#stats').innerHTML = [['Attack', b.atk, '#ff6a4d'], ['Defense', b.def, '#3d8bff'], ['Stamina', b.sta, '#34c46a']].map(([n, v, c]) =>
      `<div class="st"><span>${n}</span><div class="b"><i style="width:${v / 4 * 100}%;background:${c}"></i></div><span>${star(v).toFixed(1)}/4</span></div>`).join('') +
      `<div class="st"><span>Engine Gear</span><div class="b"><i style="width:${b.engine / 450 * 100}%;background:#ffb020"></i></div><span>${b.engine ? '+' + b.engine : 'none'}</span></div>`;
  }
  $('#randomize').onclick = () => { sel = BP.randomSel(); localStorage.setItem(KEY, JSON.stringify(sel)); drawBuilder(); };
  $('#goPlay').onclick = () => showTab('play');
  drawBuilder();
  // parts list
  $('#partsList').innerHTML = BP.cats.map(c => `<h3>${BP.catLabel[c]}s</h3><table><tr><th>Name</th><th>ATK</th><th>DEF</th><th>STA</th>${c === 'gears' ? '<th>Engine</th>' : ''}</tr>` +
    BP.P[c].map(p => `<tr><td>${p.name}</td><td>${p.a}</td><td>${p.d}</td><td>${p.s}</td>${c === 'gears' ? `<td>${p.engine ? '+' + p.engine : '-'}</td>` : ''}</tr>`).join('') + '</table>').join('');

  // ---------- match state ----------
  let mode = 'idle'; // cpu | host | guest
  let m = null, builds = [null, null], me = 0, cpu = null, conn = null, peer = null, raf = 0, last = 0, acc = 0;
  let evAcc = [], sendT = 0, fx = [], spin = [0, 0], shake = 0;
  const myIn = { a: 0, b: 0, jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, combo: 0, ck: 0 };
  let lastSent = '';
  const blankIn = () => ({ a: 0, b: 0, jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, combo: 0, ck: 0 });
  let remoteIn = blankIn();

  const cv = $('#cv'), ctx = cv.getContext('2d');
  function setNet(t) { $('#netMsg').textContent = t || ''; }
  function showGame(on) { $('#menu').hidden = on; $('#game').hidden = !on; }

  function startLocal(level) {
    stopAll(); mode = 'cpu'; me = 0;
    builds = [BP.build(sel), BP.build(BP.randomSel())];
    cpu = BeyCpu.makeCpu(level);
    newMatch(); showGame(true); loop();
  }
  function newMatch() {
    m = S.newMatch(builds[0], builds[1]); Object.assign(myIn, blankIn()); remoteIn = blankIn(); fx = []; evAcc = [];
    $('#again').hidden = true; setBanner('');
  }
  function stopAll() {
    cancelAnimationFrame(raf); raf = 0; if (conn) { try { conn.close(); } catch (e) {} } if (peer) { try { peer.destroy(); } catch (e) {} }
    conn = null; peer = null; mode = 'idle'; m = null;
  }
  $('#leave').onclick = () => { stopAll(); showGame(false); setNet(''); };
  $('#vsEasy').onclick = () => startLocal(0.2);
  $('#vsHard').onclick = () => startLocal(0.9);
  $('#again').onclick = () => {
    if (mode === 'cpu') { builds[1] = BP.build(BP.randomSel()); cpu = BeyCpu.makeCpu(cpu ? 0.5 : 0.5); newMatch(); }
    else if (mode === 'host') { startHostMatch(); }
    else if (mode === 'guest' && conn) { conn.send({ t: 'again' }); $('#again').hidden = true; setBanner('Waiting for host...'); }
  };

  // ---------- networking (WebRTC via PeerJS, no game server) ----------
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = () => Array.from({ length: 5 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');
  const pid = c => 'beyarena-v1-' + c.toLowerCase();
  $('#hostBtn').onclick = () => {
    if (typeof Peer === 'undefined') return setNet('Online play could not load. Check your connection.');
    stopAll(); const c = code(); setNet('Creating room...');
    peer = new Peer(pid(c));
    peer.on('open', () => setNet('Room code: ' + c + '  (waiting for a friend to join)'));
    peer.on('error', e => setNet('Network error: ' + (e.type || e)));
    peer.on('connection', cn => {
      if (conn) { cn.close(); return; }
      conn = cn;
      cn.on('data', onHostData);
      cn.on('close', () => { if (mode === 'host') { setBanner('Opponent left'); $('#again').hidden = true; } conn = null; });
    });
    mode = 'host-wait';
  };
  $('#joinBtn').onclick = () => {
    const c = $('#joinCode').value.trim().toUpperCase(); if (c.length < 4) return setNet('Enter the room code.');
    if (typeof Peer === 'undefined') return setNet('Online play could not load. Check your connection.');
    stopAll(); setNet('Connecting...');
    peer = new Peer();
    peer.on('error', e => setNet(e.type === 'peer-unavailable' ? 'No room with that code.' : 'Network error: ' + (e.type || e)));
    peer.on('open', () => {
      conn = peer.connect(pid(c), { reliable: false, serialization: 'json' });
      const to = setTimeout(() => { if (mode !== 'guest') setNet('Could not connect. Check the code, or try a different network.'); }, 15000);
      conn.on('open', () => { clearTimeout(to); mode = 'guest'; me = 1; conn.send({ t: 'hello', sel }); setNet('Connected, waiting for host...'); });
      conn.on('data', onGuestData);
      conn.on('close', () => { if (mode === 'guest') { setBanner('Host left'); cancelAnimationFrame(raf); } });
    });
  };
  let guestSel = null;
  function onHostData(d) {
    if (d.t === 'hello') { guestSel = d.sel; startHostMatch(); }
    else if (d.t === 'in') remoteIn = d.i;
    else if (d.t === 'again') startHostMatch();
  }
  function startHostMatch() {
    mode = 'host'; me = 0; builds = [BP.build(sel), BP.build(guestSel)];
    newMatch(); showGame(true);
    conn.send({ t: 'start', host: sel, guest: guestSel });
    if (!raf) loop();
  }
  function onGuestData(d) {
    if (d.t === 'start') {
      builds = [BP.build(d.host), BP.build(d.guest)]; mode = 'guest'; me = 1;
      if (!m) { m = S.newMatch(builds[0], builds[1]); } newGuest(); showGame(true); setNet('');
      if (!raf) loop();
    } else if (d.t === 's') {
      const s = d.m; s.bl.forEach((b, i) => b.build = builds[i]); m = s;
      (d.ev || []).forEach(e => handleEv(e));
    }
  }
  function newGuest() { m = S.newMatch(builds[0], builds[1]); fx = []; $('#again').hidden = true; setBanner(''); Object.assign(myIn, blankIn()); }

  // ---------- input ----------
  const press = k => { myIn[k]++; push(); };
  const hold = (k, v) => { myIn[k] = v ? 1 : 0; push(); };
  function push() { if (mode === 'guest' && conn && conn.open) { const s = JSON.stringify(myIn); if (s !== lastSent) { lastSent = s; conn.send({ t: 'in', i: myIn }); } } }
  function bindBtn(id, down, up) {
    const el = $(id);
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('down'); down(); });
    const u = e => { el.classList.remove('down'); if (up) up(); };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('lostpointercapture', u);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  const ripOrAtk = () => { if (m && m.phase === 'rip') { myIn.a = 1; press('rip'); } else hold('a', 1); };
  bindBtn('#bAtk', ripOrAtk, () => hold('a', 0));
  bindBtn('#bDef', () => { if (m && m.phase === 'rip') press('rip'); else hold('b', 1); }, () => hold('b', 0));
  bindBtn('#bJump', () => { if (m && m.phase === 'rip') press('rip'); else press('jump'); });
  bindBtn('#bDodge', () => press('dodge')); bindBtn('#bEng', () => { if (builds[me] && builds[me].engine > 0) press('engine'); }); bindBtn('#bBeast', () => press('beast'));
  const combo = k => { myIn.ck = k; press('combo'); };
  bindBtn('#cHi', () => combo(1)); bindBtn('#cMid', () => combo(2)); bindBtn('#cLo', () => combo(3));
  cv.addEventListener('pointerdown', () => { if (m && m.phase === 'rip') press('rip'); });
  let seq = [];
  addEventListener('keydown', e => {
    if (e.repeat || $('#game').hidden || /INPUT|SELECT/.test(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); if (m && m.phase === 'rip') press('rip'); else press('jump'); }
    else if (k.startsWith('arrow')) { const d = k.slice(5); const now = performance.now(); seq = seq.filter(x => now - x.t < 900).concat({ d, t: now }).slice(-2); e.preventDefault(); }
    else if (k === '1') combo(1); else if (k === '2') combo(2); else if (k === '3') combo(3);
    else if (k === 'j') { const s = seq.map(x => x.d).join(','); const ck = s === 'up,down' ? 1 : s === 'left,right' ? 2 : s === 'right,left' ? 3 : 0; if (ck && m && m.bl[me].combo > 0) { seq = []; combo(ck); } else ripOrAtk(); }
    else if (k === 'k') { if (m && m.phase === 'rip') press('rip'); else hold('b', 1); }
    else if (k === 'c' || k === 'shift') press('dodge'); else if (k === 'e') { if (builds[me] && builds[me].engine > 0) press('engine'); } else if (k === 'q') press('beast');
  });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === 'j') hold('a', 0); else if (k === 'k') hold('b', 0); });

  // ---------- loop ----------
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    ts = ts || performance.now(); const dt = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
    if (m && (mode === 'cpu' || mode === 'host')) {
      acc += dt;
      while (acc >= S.DT) {
        acc -= S.DT;
        const other = mode === 'cpu' ? cpu(m, 1) : remoteIn;
        S.step(m, [myIn, other]);
        m.ev.forEach(e => { handleEv(e); if (mode === 'host') evAcc.push(e); });
      }
      if (mode === 'host' && conn && conn.open) { sendT += dt; if (sendT > 0.033) { sendT = 0; conn.send({ t: 's', m: strip(m), ev: evAcc }); evAcc = []; } }
    } else if (m && mode === 'guest') { push(); }
    if (m) { render(dt); hud(); }
  }
  setInterval(() => { if (mode === 'guest' && conn && conn.open) conn.send({ t: 'in', i: myIn }); }, 150);
  function strip(mm) { return JSON.parse(JSON.stringify(mm, (k, v) => k === 'build' ? undefined : v)); }

  function handleEv(e) {
    if (e.k === 'hit') { fx.push({ x: e.x, y: e.y, t: 0, lv: e.lv, kind: 'hit', txt: e.dmg }); shake = 0.15 * e.lv; beep(180 + e.lv * 90, 0.08); }
    else if (e.k === 'bump') { fx.push({ x: e.x, y: e.y, t: 0, lv: 0, kind: 'spark' }); beep(140, 0.04); }
    else if (e.k === 'beast') { fx.push({ i: e.i, t: 0, th: e.th, kind: 'beast' }); beep(400, 0.3); }
    else if (e.k === 'engine') beep(300, 0.2);
    else if (e.k === 'combo') { fx.push({ x: m.bl[e.i].x, y: m.bl[e.i].y - 40, t: 0, kind: 'txt', txt: 'COMBO!' }); beep(500, 0.1); }
    else if (e.k === 'ringout') { fx.push({ x: m.bl[e.i].x, y: m.bl[e.i].y - 40, t: 0, kind: 'txt', txt: 'KNOCKED OUT!' }); beep(120, 0.4); }
    else if (e.k === 'roundend') beep(260, 0.4); else if (e.k === 'letrip') beep(520, 0.25);
    else if (e.k === 'reflect') beep(90, 0.1);
    else if (e.k === 'end') { setTimeout(showEnd, 50); }
  }
  function showEnd() {
    if (!m || !m.over) return;
    const win = m.winner === me; setBanner((win ? 'YOU WIN' : 'YOU LOSE') + '\n' + m.reason);
    if (mode !== 'guest' || (conn && conn.open)) $('#again').hidden = false;
  }
  function setBanner(t, col) { const b = $('#banner'); b.textContent = t; b.style.color = col || '#fff'; }
  let ac; function beep(f, d) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.type = 'square'; g.gain.value = 0.04; g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch (e) {} }

  function hud() {
    for (let i = 0; i < 2; i++) {
      const b = m.bl[i], el = $('#hp' + i), bb = builds[i];
      el.querySelector('.nm').textContent = (i === me ? 'You' : (mode === 'cpu' ? 'CPU' : 'Rival')) + ' - ' + bb.label;
      el.querySelector('i').style.width = Math.max(0, b.rpm / (b.maxRpm + 600) * 100) + '%';
      el.querySelector('.num').textContent = Math.max(0, Math.round(b.rpm)) + ' RPM';
      el.querySelectorAll('u').forEach((u, k) => u.classList.toggle('on', b.gauge >= k + 1));
      const lf = el.querySelector('.life i'); if (lf) { lf.style.width = Math.max(0, b.life) + '%'; lf.style.background = b.life > 66 ? '#ffd23a' : b.life > 33 ? '#4aa3ff' : '#ff4d4d'; }
    }
    $('#timer').innerHTML = Math.max(0, Math.ceil(m.timeLeft)) + '<small>R' + m.round + ' ' + m.score[0] + '-' + m.score[1] + '</small>';
    const cb = m.bl[me].combo > 0 && m.phase === 'fight'; $('#combo').hidden = !cb;
    $('#bEng').hidden = !(builds[me].engine > 0);
    $('#bEng').classList.toggle('off', m.bl[me].engineUsed);
    $('#bBeast').classList.toggle('off', m.bl[me].gauge < 1);
    if (!m.over) {
      if (m.phase === 'rip') { const b = m.bl[me]; setBanner(b.ripped ? 'Waiting...' : b.ripStage === 1 ? 'LET IT RIP!\nMash ATTACK to pull the cord' : 'Now HOLD ATTACK,\nlet go in the green'); }
      else if (m.phase === 'roundend') setBanner((m.roundWinner === me ? 'ROUND WON' : 'ROUND LOST') + '\n' + m.roundMsg);
      else if (m.phase === 'go') setBanner('LET IT RIP!', '#ffd23a');
      else setBanner('');
    }
  }

  // ---------- render ----------
  function render(dt) {
    const W = cv.width, R = S.R, sc = W / (2 * (R + 12)); const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W);
    c.translate(W / 2, W / 2); c.scale(sc, sc);
    if (shake > 0) { shake -= dt; c.translate((Math.random() - .5) * 8, (Math.random() - .5) * 8); }
    // dish
    let g = c.createRadialGradient(0, 0, 10, 0, 0, R + 10);
    g.addColorStop(0, '#2b3350'); g.addColorStop(0.75, '#1a2036'); g.addColorStop(1, '#0d111c');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, R + 10, 0, 7); c.fill();
    c.lineWidth = 8; c.strokeStyle = '#5b6694'; c.beginPath(); c.arc(0, 0, R + 4, 0, 7); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.06)';
    for (let r = 60; r < R; r += 60) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
    // rip meter
    if (m.phase === 'rip' && !m.bl[me].ripped) {
      const b = m.bl[me], v = m.ripMeter[me];
      c.fillStyle = '#222a3b'; c.fillRect(-120, 150, 240, 16);
      if (b.ripStage === 1) { c.fillStyle = '#ff8a3a'; c.fillRect(-120, 150, 240 * v, 16); }
      else { c.fillStyle = 'rgba(52,196,106,.55)'; c.fillRect(-120 + 240 * 0.86, 150, 240 * 0.14, 16); c.fillStyle = '#ffd23a'; c.fillRect(-120, 150, 240 * v, 16); }
    }
    // blades
    for (let i = 0; i < 2; i++) {
      const b = m.bl[i]; spin[i] += (Math.max(0, b.rpm) / 3200) * 40 * dt * (i ? -1 : 1);
      drawBlade(c, b, builds[i], spin[i], i === me);
    }
    // fx
    fx = fx.filter(f => (f.t += dt) < (f.kind === 'beast' ? 1.5 : f.kind === 'txt' ? 1 : 0.5));
    fx.forEach(f => {
      if (f.kind === 'txt') { c.fillStyle = '#ffd23a'; c.font = 'bold 26px system-ui'; c.textAlign = 'center'; c.fillText(f.txt, f.x, f.y - f.t * 50); } else if (f.kind === 'hit' || f.kind === 'spark') {
        c.strokeStyle = f.lv === 3 ? '#ff4d4d' : f.lv === 2 ? '#3dff7a' : '#6ab8ff'; c.lineWidth = 3;
        for (let k = 0; k < 8; k++) { const a = k * .785 + 0.3, r1 = 12 + f.t * 120, r2 = r1 + 14; c.beginPath(); c.moveTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1); c.lineTo(f.x + Math.cos(a) * r2, f.y + Math.sin(a) * r2); c.stroke(); }
        if (f.txt) { c.fillStyle = '#fff'; c.font = 'bold 20px system-ui'; c.textAlign = 'center'; c.fillText('-' + f.txt, f.x, f.y - 30 - f.t * 40); }
      } else if (f.kind === 'beast') {
        const b = m.bl[f.i], col = builds[f.i].color; c.save(); c.globalAlpha = 1 - f.t / 1.5; c.strokeStyle = col; c.lineWidth = 5;
        for (let k = 0; k < 12 * f.th; k++) { const a = k / (12 * f.th) * 6.283 + f.t * 3, r1 = 30 + f.t * 200; c.beginPath(); c.moveTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1); c.lineTo(b.x + Math.cos(a) * (r1 + 40), b.y + Math.sin(a) * (r1 + 40)); c.stroke(); }
        c.restore();
      }
    });
  }
  function drawBlade(c, b, bd, ang, mine) {
    const r = S.BR, air = b.air > 0 ? 1 : 0;
    c.save();
    // shadow
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(b.x + air * 6, b.y + air * 10, r * 1.05, r * 0.9, 0, 0, 7); c.fill();
    c.translate(b.x, b.y - air * 22); const s = 1 + air * 0.25; c.scale(s, s);
    if (b.dodge > 0) c.globalAlpha = 0.45;
    // wall
    if (b.wall > 0) { c.strokeStyle = ['', '#6ab8ff', '#3dff7a', '#ff4d4d'][b.wall]; c.lineWidth = 4; c.globalAlpha *= 0.4 + 0.6 * Math.min(1, b.wallT); c.beginPath(); c.arc(0, 0, r + 14, 0, 7); c.stroke(); c.globalAlpha = b.dodge > 0 ? .45 : 1; }
    // charge ring
    if (b.chargeKind) { const lv = S.lvl(b.chargeT); const col = b.chargeKind === 'atk' ? ['', '#6ab8ff', '#3dff7a', '#ff4d4d'][lv] : ['', '#3d8bff', '#6a8bff', '#9b6bff'][lv];
      c.strokeStyle = col; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r + 9, -1.57, -1.57 + Math.min(1, b.chargeT / 1.1) * 6.283); c.stroke(); }
    if (mine && b.cd > 0) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r + 20, -1.57, -1.57 + Math.min(1, b.cd / 2) * 6.283); c.stroke(); }
    if (b.readyFlash > 0) { c.strokeStyle = '#fff'; c.lineWidth = 4; c.globalAlpha = b.readyFlash * 2; c.beginPath(); c.arc(0, 0, r + 8 + (0.4 - b.readyFlash) * 40, 0, 7); c.stroke(); c.globalAlpha = 1; }
    c.rotate(ang);
    // body
    c.fillStyle = '#20263a'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    c.fillStyle = bd.color; for (let k = 0; k < 4; k++) { c.rotate(1.5708); c.beginPath(); c.moveTo(r * 0.35, -4); c.lineTo(r * 1.0, -9); c.lineTo(r * 1.0, 9); c.lineTo(r * 0.35, 4); c.closePath(); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(0, 0, r * 0.62, 0, 7); c.fill();
    c.fillStyle = bd.color; c.beginPath(); c.arc(0, 0, r * 0.32, 0, 7); c.fill();
    c.lineWidth = 2; c.strokeStyle = mine ? '#fff' : '#000'; c.globalAlpha *= 0.8; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
    if (b.flash > 0) { c.globalAlpha = b.flash * 3; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); }
    c.restore();
    if (mine) { c.fillStyle = '#fff'; c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.fillText('YOU', b.x, b.y - r - 16 - air * 22); }
  }
  // build info bar if canvas resizes: fixed internal resolution
  cv.width = 640; cv.height = 640;
  if (location.hash.startsWith('#join=')) { $('#joinCode').value = location.hash.slice(6).slice(0, 5); }
  if (location.hash.startsWith('#demo')) { $('#vsHard').click(); const N = +location.hash.slice(5) || 600; for (let k = 0; k < N; k++) { if (m.phase === 'rip') { const b = m.bl[0]; if (b.ripStage === 1) { if (k % 6 === 0) myIn.rip++; } else myIn.a = (b.peak || 0) < 0.93 ? 1 : 0; } if (m.phase === 'roundend') { myIn.a = 0; } if (m.phase === 'fight') { const q = k % 120; myIn.a = q > 20 && q < 80 ? 1 : 0; myIn.b = q > 90 && q < 110 ? 1 : 0; if (k % 300 === 0) myIn.beast++; } S.step(m, [myIn, cpu(m, 1)]); m.ev.forEach(handleEv); } acc = 0; }
})();
