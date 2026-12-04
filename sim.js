// Battle simulation. Host-authoritative, fixed 60 Hz step. Pure logic, no DOM.
(function (g) {
  const R = 300, BR = 28, DT = 1 / 60;
  const ATK_COST = [40, 90, 160], ATK_DMG = [60, 110, 170], DASH_SPD = [480, 520, 560];
  const MATCH_TIME = 90;

  function mkBlader(b, i) {
    const ang = i === 0 ? Math.PI : 0;
    return { i, build: b, x: Math.cos(ang) * R * 0.5, y: Math.sin(ang) * R * 0.5, vx: 0, vy: 0,
      rpm: 0, maxRpm: 3000, orbit: ang, orbitDir: i === 0 ? 1 : 1, ripped: false, rip: 0,
      chargeT: 0, chargeKind: '', dash: null, wall: 0, wallT: 0, air: 0, dodge: 0, dodgeCd: 0, jumpCd: 0,
      gauge: 0, engineUsed: false, engineLeft: 0, beastFx: null, stun: 0, flash: 0,
      last: { jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0 }, hitFx: 0 };
  }
  function newMatch(b0, b1) {
    return { t: 0, phase: 'rip', ripT: 0, ripMeter: [0, 0], over: false, winner: -1, reason: '',
      bl: [mkBlader(b0, 0), mkBlader(b1, 1)], ev: [], timeLeft: MATCH_TIME, countdown: 0 };
  }
  const lvl = t => t >= 1.1 ? 3 : t >= 0.5 ? 2 : 1;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const untouchable = b => b.air > 0 || b.dodge > 0;

  function applyDamage(m, from, to, base, kind, lv) {
    // returns damage actually dealt to 'to'
    let dmg = base * (0.7 + 0.15 * from.build.atk) * (1 - 0.07 * (to.build.def - 1));
    if (to.wall > 0) {
      if (to.wall >= lv) { // wall beats equal or weaker attack, reflects some damage
        const back = base * 0.35;
        from.rpm -= back; m.ev.push({ k: 'reflect', i: from.i });
        dmg = 0;
      } else dmg *= 0.5;
    }
    to.rpm -= dmg;
    if (dmg > 0) { to.flash = 0.25; from.gauge = Math.min(3, from.gauge + 0.22); to.gauge = Math.min(3, to.gauge + 0.12); }
    return dmg;
  }

  function step(m, inp, rng) {
    rng = rng || Math.random;
    m.ev = [];
    if (m.over) return;
    if (m.phase === 'rip') {
      m.ripT += DT;
      for (let i = 0; i < 2; i++) {
        const bl = m.bl[i];
        if (!bl.ripped) {
          // meter sweeps 0..1..0 ; sweet spot is the right end
          m.ripMeter[i] = 0.5 - 0.5 * Math.cos(m.ripT * 3.2 + i * 0.7);
          if (inp[i].rip > bl.last.rip) { bl.ripped = true; bl.rip = m.ripMeter[i]; }
        }
        bl.last.rip = inp[i].rip;
        if (!bl.ripped && m.ripT > 6) { bl.ripped = true; bl.rip = 0.4; }
      }
      if (m.bl[0].ripped && m.bl[1].ripped) {
        m.bl.forEach(bl => { bl.rpm = bl.maxRpm = 2500 + 700 * bl.rip; if (bl.rip >= 0.93) bl.gauge = 1; });
        m.phase = 'go'; m.countdown = 1.2; m.ev.push({ k: 'letrip' });
      }
      return;
    }
    if (m.phase === 'go') { m.countdown -= DT; moveAll(m, inp, true); if (m.countdown <= 0) m.phase = 'fight'; return; }
    m.t += DT; m.timeLeft -= DT;
    moveAll(m, inp, false);
    const [A, B] = m.bl;
    // collisions
    if (dist(A, B) < BR * 2 && !untouchable(A) && !untouchable(B) && A.stun <= 0 && B.stun <= 0) collide(m);
    // end conditions
    for (const bl of m.bl) if (bl.rpm <= 0) { bl.rpm = 0; }
    if (A.rpm <= 0 || B.rpm <= 0 || m.timeLeft <= 0) {
      m.over = true;
      if (A.rpm <= 0 && B.rpm <= 0) m.winner = A.rpm >= B.rpm ? 0 : 1;
      else if (A.rpm <= 0) m.winner = 1; else if (B.rpm <= 0) m.winner = 0;
      else m.winner = A.rpm >= B.rpm ? 0 : 1;
      m.reason = (A.rpm <= 0 || B.rpm <= 0) ? 'Spin out' : 'Time up';
      m.ev.push({ k: 'end' });
    }
  }

  function collide(m) {
    const [A, B] = m.bl;
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const ad = A.dash, bd = B.dash;
    let hit = false;
    if (ad && !ad.hit) { hit = true; ad.hit = true; strike(m, A, B, ad); }
    if (bd && !bd.hit) { hit = true; bd.hit = true; strike(m, B, A, bd); }
    if (!hit) { // plain bump
      A.rpm -= 12; B.rpm -= 12;
      A.gauge = Math.min(3, A.gauge + 0.04); B.gauge = Math.min(3, B.gauge + 0.04);
      m.ev.push({ k: 'bump', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
    }
    const push = 260;
    A.vx = -nx * push; A.vy = -ny * push; B.vx = nx * push; B.vy = ny * push;
    A.x -= nx * 3; A.y -= ny * 3; B.x += nx * 3; B.y += ny * 3;
  }
  function strike(m, from, to, dash) {
    const dmg = applyDamage(m, from, to, ATK_DMG[dash.lv - 1], 'dash', dash.lv);
    // interrupt target's charge
    if (to.chargeKind === 'atk') { to.chargeT = 0; to.chargeKind = ''; }
    to.stun = 0.25;
    m.ev.push({ k: 'hit', lv: dash.lv, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, dmg: Math.round(dmg), to: to.i });
    from.dash = null;
    const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1;
    const kb = (200 + dash.lv * 120) / (0.8 + 0.1 * to.build.def);
    to.vx = dx / d * kb; to.vy = dy / d * kb;
    from.vx = -dx / d * 180; from.vy = -dy / d * 180;
  }

  function moveAll(m, inp, frozen) {
    for (let i = 0; i < 2; i++) {
      const bl = m.bl[i], o = m.bl[1 - i], I = inp[i];
      const fighting = !frozen;
      bl.flash = Math.max(0, bl.flash - DT);
      if (fighting) {
        // natural decay
        bl.rpm -= 30 * (1.35 - 0.16 * bl.build.sta) * DT;
        if (bl.engineLeft > 0) { const take = Math.min(bl.engineLeft, 520 * DT); bl.engineLeft -= take; bl.rpm = Math.min(bl.maxRpm + 600, bl.rpm + take); }
        bl.stun = Math.max(0, bl.stun - DT);
        bl.air = Math.max(0, bl.air - DT); bl.dodge = Math.max(0, bl.dodge - DT);
        bl.dodgeCd = Math.max(0, bl.dodgeCd - DT); bl.jumpCd = Math.max(0, bl.jumpCd - DT);
        if (bl.wallT > 0) { bl.wallT -= DT; if (bl.wallT <= 0) bl.wall = 0; }
        // presses
        if (I.jump > bl.last.jump && bl.jumpCd <= 0 && bl.stun <= 0) { bl.air = 0.7; bl.jumpCd = 1.6; m.ev.push({ k: 'jump', i }); }
        if (I.dodge > bl.last.dodge && bl.dodgeCd <= 0 && bl.stun <= 0) { bl.dodge = 0.22; bl.dodgeCd = 0.9; m.ev.push({ k: 'dodge', i }); }
        if (I.engine > bl.last.engine && !bl.engineUsed && bl.rpm > 0) { bl.engineUsed = true; bl.engineLeft = bl.build.engine; m.ev.push({ k: 'engine', i }); }
        if (I.beast > bl.last.beast && bl.gauge >= 1 && !bl.beastFx && bl.stun <= 0) {
          const th = Math.min(3, Math.floor(bl.gauge)); bl.gauge -= th;
          bl.beastFx = { t: 0, th, applied: 0, total: [0, 200, 400, 600][th] };
          m.ev.push({ k: 'beast', i, th });
        }
        bl.last.jump = I.jump; bl.last.dodge = I.dodge; bl.last.engine = I.engine; bl.last.beast = I.beast;
        // charging
        if (bl.stun <= 0 && !bl.dash) {
          if (I.a && !I.b) { bl.chargeKind = 'atk'; bl.chargeT = Math.min(1.6, bl.chargeT + DT); }
          else if (I.b && !I.a) {
            bl.chargeKind = 'def'; bl.chargeT = Math.min(1.6, bl.chargeT + DT);
            // wall is up while holding with level proportional to charge, lingers after release
          } else {
            if (bl.chargeKind === 'atk' && bl.chargeT > 0.12) {
              const lv = lvl(bl.chargeT); bl.rpm -= ATK_COST[lv - 1];
              bl.dash = { lv, t: 0, hit: false, phase: lv === 3 ? 0 : 1, ph: rngPhase(i, bl) };
              if (lv === 3) { bl.dash.wx = -o.x * 1.2; bl.dash.wy = -o.y * 1.2; const n = Math.hypot(bl.dash.wx, bl.dash.wy) || 1; bl.dash.wx = bl.dash.wx / n * R * 0.85; bl.dash.wy = bl.dash.wy / n * R * 0.85; }
              m.ev.push({ k: 'dash', i, lv });
            } else if (bl.chargeKind === 'def' && bl.chargeT > 0.12) {
              bl.wall = lvl(bl.chargeT); bl.wallT = 1.6 + bl.wall * 0.7; m.ev.push({ k: 'wall', i, lv: bl.wall });
            }
            bl.chargeKind = ''; bl.chargeT = 0;
          }
        } else if (bl.stun > 0) { bl.chargeKind = ''; bl.chargeT = 0; }
        // beast barrage
        if (bl.beastFx) {
          const f = bl.beastFx; f.t += DT;
          const want = Math.min(1, f.t / 1.5) * f.total, add = want - f.applied; f.applied = want;
          if (add > 0 && !(o.air > 0 && false)) {
            let dmg = add * (0.7 + 0.15 * bl.build.atk) * (1 - 0.05 * (o.build.def - 1));
            if (o.wall > 0) dmg *= 0.55;
            o.rpm -= dmg; if (dmg > 0) o.flash = 0.1;
          }
          if (f.t >= 1.5) bl.beastFx = null;
        }
      }
      // movement
      if (bl.dash) dashMove(m, bl, o);
      else {
        // idle orbit around the dish at ~0.5R, slightly pulled by stadium slope
        bl.orbit += (0.9 + 0.00018 * Math.max(0, bl.rpm)) * (i === 0 ? 1 : -1) * DT * (bl.stun > 0 ? 0.2 : 1) * (frozen ? 0.6 : 1);
        const tr = R * (i === 0 ? 0.5 : 0.42);
        const tx = Math.cos(bl.orbit) * tr, ty = Math.sin(bl.orbit) * tr;
        const k = 5;
        bl.vx += (tx - bl.x) * k * DT; bl.vy += (ty - bl.y) * k * DT;
        bl.vx *= 0.93; bl.vy *= 0.93;
      }
      bl.x += bl.vx * DT; bl.y += bl.vy * DT;
      const d = Math.hypot(bl.x, bl.y);
      if (d > R - BR) { // wall bounce
        const nx = bl.x / d, ny = bl.y / d; bl.x = nx * (R - BR); bl.y = ny * (R - BR);
        const dot = bl.vx * nx + bl.vy * ny; if (dot > 0) { bl.vx -= 1.6 * dot * nx; bl.vy -= 1.6 * dot * ny; if (fighting) bl.rpm -= 5; }
        m.ev.push({ k: 'wallhit', i });
      }
    }
  }
  function rngPhase(i, bl) { return (bl.x * 0.013 + i) % 6.28; }
  function dashMove(m, bl, o) {
    const dsh = bl.dash; dsh.t += DT;
    const spd = DASH_SPD[dsh.lv - 1];
    let tx = o.x, ty = o.y;
    if (dsh.lv === 3 && dsh.t < 0.38) { tx = dsh.wx; ty = dsh.wy; }
    let dx = tx - bl.x, dy = ty - bl.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    let sx = dx, sy = dy;
    if (dsh.lv === 2) { const z = Math.sin(dsh.t * 16 + dsh.ph) * 0.9; sx = dx - dy * z; sy = dy + dx * z; const n = Math.hypot(sx, sy); sx /= n; sy /= n; }
    const sp = dsh.lv === 3 && dsh.t >= 0.38 ? spd * 1.25 : spd;
    bl.vx = sx * sp; bl.vy = sy * sp;
    if (dsh.t > (dsh.lv === 3 ? 1.5 : 1.0)) bl.dash = null;
  }
  g.BeySim = { R, BR, DT, MATCH_TIME, newMatch, step, lvl };
})(typeof window !== 'undefined' ? window : globalThis);
