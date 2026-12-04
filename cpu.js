// Simple CPU opponent producing the same input shape as a player.
(function (g) {
  function makeCpu(level) {
    const st = { a: 0, b: 0, jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, combo: 0, ck: 0, hold: 0, mode: '', cd: 1.2, tapT: 0, ripHold: 0 };
    const skill = level || 0.5;
    return function (m, i) {
      const me = m.bl[i], o = m.bl[1 - i], dt = 1 / 60;
      if (m.phase === 'rip') {
        if (me.ripStage === 1) { st.tapT -= dt; if (st.tapT <= 0) { st.rip++; st.tapT = 0.12 + (1 - skill) * 0.15 + Math.random() * 0.06; } st.a = 0; }
        else if (!me.ripped) { const target = 0.86 + 0.1 * skill - (1 - skill) * 0.25; st.a = (me.peak || 0) < target ? 1 : 0; if (!me.holding && st.a === 0) st.a = 1; }
        else st.a = 0;
        return st;
      }
      if (m.phase !== 'fight') { st.a = 0; st.b = 0; st.mode = ''; return st; }
      st.cd -= dt;
      if (st.mode) { st.hold -= dt; if (st.hold <= 0) { st.a = 0; st.b = 0; st.mode = ''; st.cd = 1.2 - skill * 0.7 + Math.random() * 0.7; } }
      else if (st.cd <= 0 && me.cd <= 0) {
        if (Math.random() < 0.72) { st.mode = 'atk'; st.a = 1; st.hold = [0.3, 0.7, 1.2][Math.floor(Math.random() * 3)]; }
        else { st.mode = 'def'; st.b = 1; st.hold = 0.4 + Math.random() * 0.9; }
      }
      if (me.combo > 0 && Math.random() < 0.02 * (0.3 + skill)) { st.combo++; st.ck = 1 + Math.floor(Math.random() * 3); }
      if (me.gauge >= 1 + (skill > 0.6 ? 1 : 0) && Math.random() < 0.02) st.beast++;
      if (me.build.engine > 0 && !me.engineUsed && me.rpm < me.maxRpm * 0.6 && Math.random() < 0.02) st.engine++;
      if (o.dash && Math.hypot(o.x - me.x, o.y - me.y) < 130 && Math.random() < 0.05 * skill) { if (Math.random() < 0.5) st.jump++; else st.dodge++; }
      return st;
    };
  }
  g.BeyCpu = { makeCpu };
})(typeof window !== 'undefined' ? window : globalThis);
