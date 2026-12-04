// Battle simulation. Host-authoritative, fixed 60 Hz step. Pure logic, no DOM.
// Rules follow the public G-Revolution guides: best of 3 rounds, RPM + blade life (breakage) + ring-out,
// two-stage rip, charge attacks, action timer, post-hit combos, walls, jump/dodge, Engine Gear, Bit-Beast.
(function (g) {
  const R = 300, BR = 28, DT = 1 / 60;
  const ATK_COST = [40, 90, 160], ATK_DMG = [60, 110, 170], DASH_SPD = [480, 520, 560];
  const ROUND_TIME = 60, LIFE_PER_DMG = 0.016;

  function mkBlader(b, i) {
    return { i, build: b, x: 0, y: 0, vx: 0, vy: 0, rpm: 0, maxRpm: 3000, orbit: 0,
      life: 100, gauge: 0,
      ripStage: 1, boost: 0, acc: 0, ripped: false, rip: 0,
      chargeT: 0, chargeKind: '', dash: null, wall: 0, wallT: 0, air: 0, dodge: 0,
      cd: 0, readyFlash: 0, combo: 0, engineUsed: false, engineLeft: 0, beastFx: null, stun: 0, flash: 0, out: false,
      last: { jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, combo: 0 }, aPrev: 0 };
  }
  function resetBlader(bl) {
    const ang = bl.i === 0 ? Math.PI : 0;
    Object.assign(bl, { x: Math.cos(ang) * R * 0.5, y: Math.sin(ang) * R * 0.5, vx: 0, vy: 0, orbit: ang,
      ripStage: 1, boost: 0, acc: 0, ripped: false, rip: 0, chargeT: 0, chargeKind: '', dash: null, wall: 0, wallT: 0,
      air: 0, dodge: 0, cd: 0, combo: 0, engineUsed: false, engineLeft: 0, beastFx: null, stun: 0, flash: 0, out: false,
      rpm: 0, aPrev: 0 });
  }
  function newMatch(b0, b1) {
    const m = { t: 0, round: 1, score: [0, 0], phase: 'rip', ripT: 0, ripMeter: [0, 0], over: false, winner: -1, reason: '',
      bl: [mkBlader(b0, 0), mkBlader(b1, 1)], ev: [], timeLeft: ROUND_TIME, countdown: 0, endT: 0, roundWinner: -1, roundMsg: '' };
    m.bl.forEach(resetBlader); return m;
  }
  function nextRound(m) {
    m.round++; m.phase = 'rip'; m.ripT = 0; m.ripMeter = [0, 0]; m.timeLeft = ROUND_TIME; m.roundWinner = -1; m.roundMsg = '';
    m.bl.forEach(resetBlader); m.ev.push({ k: 'round' });
  }
  const lvl = t => t >= 1.1 ? 3 : t >= 0.5 ? 2 : 1;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // early in a jump you are safe; late in a jump you are low enough to be hit (and can be knocked out)
  const untouchable = b => b.out || b.air > 0.3 || b.dodge > 0;

  function damage(m, from, to, base, lv, mult) {
    let dmg = base * (mult || 1) * (0.7 + 0.15 * from.build.atk) * (1 - 0.07 * (to.build.def - 1));
    let blocked = false;
    if (to.wall > 0) {
      if (to.wall > lv) { from.rpm -= base * 0.5; dmg = 0; blocked = true; m.ev.push({ k: 'reflect', i: from.i }); }
      else if (to.wall === lv) { from.rpm -= base * 0.25; dmg = 0; blocked = true; m.ev.push({ k: 'reflect', i: from.i }); }
      else dmg *= 0.5;
    }
    to.rpm -= dmg; to.life -= dmg * LIFE_PER_DMG;
    if (blocked) from.life -= base * 0.1 * LIFE_PER_DMG * 4;
    if (dmg > 0) { to.flash = 0.25; from.gauge = Math.min(3, from.gauge + 0.1); to.gauge = Math.min(3, to.gauge + 0.2); }
    return { dmg, blocked };
  }

  function step(m, inp, rng) {
    m.ev = [];
    if (m.over) return;
    if (m.phase === 'rip') return ripStep(m, inp);
    if (m.phase === 'go') { m.countdown -= DT; moveAll(m, inp, true); if (m.countdown <= 0) m.phase = 'fight'; return; }
    if (m.phase === 'roundend') { m.endT -= DT; moveAll(m, [blank, blank], true); if (m.endT <= 0) nextRound(m); return; }
    m.t += DT; m.timeLeft -= DT;
    moveAll(m, inp, false);
    const [A, B] = m.bl;
    if (dist(A, B) < BR * 2 && !untouchable(A) && !untouchable(B) && A.stun <= 0 && B.stun <= 0) collide(m);
    // match-ending breakage
    if (A.life <= 0 || B.life <= 0) {
      m.over = true; m.winner = A.life <= 0 ? 1 : 0; m.reason = 'Blade broke!'; m.ev.push({ k: 'end' }); return;
    }
    // round-ending conditions
    let rw = -1, why = '';
    if (A.out || B.out) { rw = A.out ? 1 : 0; why = 'Ring out!'; if (A.out && B.out) rw = A.rpm >= B.rpm ? 0 : 1; }
    else if (A.rpm <= 0 || B.rpm <= 0) { rw = A.rpm <= 0 ? 1 : 0; why = 'Spin out'; if (A.rpm <= 0 && B.rpm <= 0) rw = 0; }
    else if (m.timeLeft <= 0) { rw = A.rpm >= B.rpm ? 0 : 1; why = 'Time up'; }
    if (rw >= 0) {
      m.bl.forEach(b => { if (b.rpm < 0) b.rpm = 0; });
      m.score[rw]++; m.roundWinner = rw; m.roundMsg = why;
      if (m.score[rw] >= 2) { m.over = true; m.winner = rw; m.reason = why; m.ev.push({ k: 'end' }); }
      else { m.phase = 'roundend'; m.endT = 2.6; m.ev.push({ k: 'roundend', w: rw }); }
    }
  }
  const blank = { a: 0, b: 0, jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, combo: 0, ck: 0 };

  function ripStep(m, inp) {
    m.ripT += DT;
    for (let i = 0; i < 2; i++) {
      const bl = m.bl[i], I = inp[i];
      if (bl.ripped) { bl.last.rip = I.rip; continue; }
      if (bl.ripStage === 1) {
        // stage 1: mash to fill the rip cord
        const taps = I.rip - bl.last.rip; bl.last.rip = I.rip;
        bl.boost = Math.max(0, Math.min(1, bl.boost + taps * 0.1 - 0.18 * DT));
        m.ripMeter[i] = bl.boost;
        if (bl.boost >= 1 || m.ripT > 3.5) { bl.ripStage = 2; bl.stageT = 0; bl.holding = false; bl.peak = 0; }
      } else {
        // stage 2: hold to charge the pull, let go in the green zone at the right end
        bl.stageT += DT; bl.last.rip = I.rip;
        if (I.a) { bl.holding = true; bl.peak = Math.min(1.2, bl.peak + 0.85 * DT); m.ripMeter[i] = Math.min(1, bl.peak); }
        const released = bl.holding && !I.a;
        if (released || bl.peak >= 1.2 || bl.stageT > 3.5) {
          bl.acc = bl.peak > 1.05 ? 0.3 : bl.peak; bl.ripped = true;
          bl.rip = 0.4 * bl.boost + 0.6 * bl.acc; bl.perfect = bl.boost >= 0.95 && bl.acc >= 0.93;
          m.ripMeter[i] = bl.acc;
        }
      }
    }
    if (m.bl[0].ripped && m.bl[1].ripped) {
      m.bl.forEach(bl => { bl.rpm = bl.maxRpm = 2500 + 700 * bl.rip; if (bl.perfect) bl.gauge = Math.min(3, bl.gauge + 1); });
      m.phase = 'go'; m.countdown = 1.2; m.ev.push({ k: 'letrip' });
    }
  }

  function collide(m) {
    const [A, B] = m.bl;
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    let hit = false;
    if (A.dash && !A.dash.hit) { hit = true; A.dash.hit = true; strike(m, A, B, A.dash); }
    if (B.dash && !B.dash.hit) { hit = true; B.dash.hit = true; strike(m, B, A, B.dash); }
    if (!hit) {
      A.rpm -= 12; B.rpm -= 12; A.gauge = Math.min(3, A.gauge + 0.04); B.gauge = Math.min(3, B.gauge + 0.04);
      m.ev.push({ k: 'bump', x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 });
    }
    A.vx = -nx * 260; A.vy = -ny * 260; B.vx = nx * 260; B.vy = ny * 260;
    A.x -= nx * 3; A.y -= ny * 3; B.x += nx * 3; B.y += ny * 3;
  }
  function strike(m, from, to, dash) {
    const r = damage(m, from, to, ATK_DMG[dash.lv - 1], dash.lv, dash.mult);
    if (to.chargeKind === 'atk') { to.chargeT = 0; to.chargeKind = ''; }
    // late jump: hit while low and near the edge = knocked out of the dish
    const late = to.air > 0 && to.air <= 0.3;
    if (late && Math.hypot(to.x, to.y) > R * 0.6 && !r.blocked) { to.out = true; m.ev.push({ k: 'ringout', i: to.i }); }
    const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1;
    if (r.blocked) { from.cd = 0.4; from.stun = 0.3; from.combo = 0; }
    else { to.stun = 0.25; from.cd = 2.0; from.combo = 1.4; }
    m.ev.push({ k: 'hit', lv: dash.lv, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, dmg: Math.round(r.dmg), to: to.i, blocked: r.blocked, combo: !r.blocked && !dash.isCombo });
    from.dash = null;
    const kb = ((200 + dash.lv * 120) / (0.8 + 0.1 * to.build.def)) * (to.out ? 2.2 : 1);
    if (!r.blocked || true) { to.vx = dx / d * kb; to.vy = dy / d * kb; }
    from.vx = -dx / d * 180; from.vy = -dy / d * 180;
  }

  function startDash(m, bl, o, lv, opts) {
    opts = opts || {};
    bl.rpm -= ATK_COST[lv - 1] * (opts.mult ? 0.5 : 1);
    bl.dash = { lv, t: 0, hit: false, ph: (bl.x * 0.013 + bl.i) % 6.28, mult: opts.mult || 1, isCombo: !!opts.mult };
    if (lv === 3 && !opts.mult) {
      let wx = -o.x, wy = -o.y; const n = Math.hypot(wx, wy) || 1; bl.dash.wx = wx / n * R * 0.85; bl.dash.wy = wy / n * R * 0.85;
    }
    m.ev.push({ k: 'dash', i: bl.i, lv });
  }

  function moveAll(m, inp, frozen) {
    for (let i = 0; i < 2; i++) {
      const bl = m.bl[i], o = m.bl[1 - i], I = inp[i];
      const fighting = !frozen;
      bl.flash = Math.max(0, bl.flash - DT);
      if (fighting && !bl.out) {
        // natural decay; a nearly-stopped blade loses RPM much faster
        const low = bl.rpm < bl.maxRpm * 0.25 ? 2.4 : 1;
        bl.rpm -= 30 * (1.35 - 0.16 * bl.build.sta) * low * DT;
        if (bl.engineLeft > 0) { const take = Math.min(bl.engineLeft, 520 * DT); bl.engineLeft -= take; bl.rpm = Math.min(bl.maxRpm + 600, bl.rpm + take); }
        bl.stun = Math.max(0, bl.stun - DT);
        bl.air = Math.max(0, bl.air - DT); bl.dodge = Math.max(0, bl.dodge - DT);
        const cdBefore = bl.cd; bl.cd = Math.max(0, bl.cd - DT); if (cdBefore > 0 && bl.cd === 0) bl.readyFlash = 0.4;
        bl.readyFlash = Math.max(0, bl.readyFlash - DT);
        bl.combo = Math.max(0, bl.combo - DT);
        if (bl.wallT > 0) { bl.wallT -= DT; if (bl.wallT <= 0) bl.wall = 0; }
        // jump (delays your next action) and dodge (delays it less)
        if (I.jump > bl.last.jump && bl.air <= 0 && bl.stun <= 0 && !bl.dash) {
          if (Math.hypot(bl.x, bl.y) > R * 0.86) { bl.out = true; m.ev.push({ k: 'ringout', i, self: true }); }
          else { bl.air = 0.7; bl.cd = Math.max(bl.cd, 1.2); m.ev.push({ k: 'jump', i }); }
        }
        if (I.dodge > bl.last.dodge && bl.dodge <= 0 && bl.stun <= 0) { bl.dodge = 0.22; bl.cd = Math.max(bl.cd, 0.5); m.ev.push({ k: 'dodge', i }); }
        if (I.engine > bl.last.engine && !bl.engineUsed && bl.build.engine > 0) { bl.engineUsed = true; bl.engineLeft = bl.build.engine; m.ev.push({ k: 'engine', i }); }
        if (I.beast > bl.last.beast && bl.gauge >= 1 && !bl.beastFx && bl.stun <= 0) {
          const th = Math.min(3, Math.floor(bl.gauge)); bl.gauge -= th;
          bl.beastFx = { t: 0, th, applied: 0, total: [0, 200, 400, 600][th] }; m.ev.push({ k: 'beast', i, th });
        }
        // combo follow-up right after a connected hit (Up,Down,A high / Left,Right,A medium / Right,Left,A low)
        if (I.combo > bl.last.combo && bl.combo > 0 && !bl.dash && bl.stun <= 0) {
          const k = I.ck === 1 ? 3 : I.ck === 2 ? 2 : 1; bl.combo = 0;
          startDash(m, bl, o, k, { mult: 0.8 }); m.ev.push({ k: 'combo', i, lv: k });
        }
        bl.last.jump = I.jump; bl.last.dodge = I.dodge; bl.last.engine = I.engine; bl.last.beast = I.beast; bl.last.combo = I.combo;
        // charging (only when the action timer is ready)
        if (bl.stun <= 0 && !bl.dash) {
          const can = bl.cd <= 0;
          if (I.a && !I.b && (can || bl.chargeKind === 'atk')) { bl.chargeKind = 'atk'; bl.chargeT = Math.min(1.6, bl.chargeT + DT); }
          else if (I.b && !I.a && (can || bl.chargeKind === 'def')) { bl.chargeKind = 'def'; bl.chargeT = Math.min(1.6, bl.chargeT + DT); }
          else {
            if (bl.chargeKind === 'atk' && bl.chargeT > 0.12) { startDash(m, bl, o, lvl(bl.chargeT)); }
            else if (bl.chargeKind === 'def' && bl.chargeT > 0.12) { bl.wall = lvl(bl.chargeT); bl.wallT = 1.6 + bl.wall * 0.7; bl.cd = 1.0; m.ev.push({ k: 'wall', i, lv: bl.wall }); }
            bl.chargeKind = ''; bl.chargeT = 0;
          }
        } else if (bl.stun > 0) { bl.chargeKind = ''; bl.chargeT = 0; }
        if (bl.beastFx) {
          const f = bl.beastFx; f.t += DT;
          const want = Math.min(1, f.t / 1.5) * f.total, add = want - f.applied; f.applied = want;
          if (add > 0 && !o.out) {
            let dmg = add * (0.7 + 0.15 * bl.build.atk) * (1 - 0.05 * (o.build.def - 1));
            if (o.wall > 0) dmg *= 0.55;
            o.rpm -= dmg; o.life -= dmg * LIFE_PER_DMG * 0.7; if (dmg > 0) { o.flash = 0.1; o.gauge = Math.min(3, o.gauge + dmg * 0.0004); }
          }
          if (f.t >= 1.5) bl.beastFx = null;
        }
      }
      // movement
      if (bl.out) {
        const d = Math.hypot(bl.x, bl.y) || 1; if (Math.hypot(bl.vx, bl.vy) < 120) { bl.vx = bl.x / d * 200; bl.vy = bl.y / d * 200; }
        bl.vx *= 1.01; bl.vy *= 1.01;
      } else if (bl.dash) dashMove(m, bl, o);
      else {
        bl.orbit += (0.9 + 0.00018 * Math.max(0, bl.rpm)) * (i === 0 ? 1 : -1) * DT * (bl.stun > 0 ? 0.2 : 1) * (frozen ? 0.6 : 1);
        const tr = R * (i === 0 ? 0.5 : 0.42);
        bl.vx += (Math.cos(bl.orbit) * tr - bl.x) * 5 * DT; bl.vy += (Math.sin(bl.orbit) * tr - bl.y) * 5 * DT;
        bl.vx *= 0.93; bl.vy *= 0.93;
      }
      bl.x += bl.vx * DT; bl.y += bl.vy * DT;
      const d = Math.hypot(bl.x, bl.y);
      if (!bl.out && d > R - BR) {
        const nx = bl.x / d, ny = bl.y / d; bl.x = nx * (R - BR); bl.y = ny * (R - BR);
        const dot = bl.vx * nx + bl.vy * ny; if (dot > 0) { bl.vx -= 1.6 * dot * nx; bl.vy -= 1.6 * dot * ny; if (fighting) bl.rpm -= 5; }
        if (bl.dash) { if (bl.dash.lv < 3) bl.dash = null; }
        m.ev.push({ k: 'wallhit', i });
      }
    }
  }
  function dashMove(m, bl, o) {
    const dsh = bl.dash; dsh.t += DT;
    const spd = DASH_SPD[dsh.lv - 1];
    let tx = o.x, ty = o.y;
    if (dsh.lv === 3 && dsh.wx !== undefined && dsh.t < 0.38) { tx = dsh.wx; ty = dsh.wy; }
    let dx = tx - bl.x, dy = ty - bl.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    let sx = dx, sy = dy;
    if (dsh.lv === 2) { const z = Math.sin(dsh.t * 16 + dsh.ph) * 0.9; sx = dx - dy * z; sy = dy + dx * z; const n = Math.hypot(sx, sy); sx /= n; sy /= n; }
    const sp = dsh.lv === 3 && dsh.t >= 0.38 ? spd * 1.25 : spd;
    bl.vx = sx * sp; bl.vy = sy * sp;
    if (dsh.t > (dsh.lv === 3 ? 1.5 : 1.0)) { bl.dash = null; if (!dsh.hit) bl.cd = 0.4; } // missed attack: can try again right away
  }
  g.BeySim = { R, BR, DT, ROUND_TIME, newMatch, step, lvl };
})(typeof window !== 'undefined' ? window : globalThis);
