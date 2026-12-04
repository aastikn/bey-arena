// Simple CPU opponent producing the same input shape as a player.
(function (g) {
  function makeCpu(level) {
    const st = { a: 0, b: 0, jump: 0, dodge: 0, engine: 0, beast: 0, rip: 0, hold: 0, mode: '', cd: 1.2, ripAt: 0.8 + Math.random() * 1.2 };
    const skill = level || 0.5;
    return function (m, i) {
      const me = m.bl[i], o = m.bl[1 - i], dt = 1 / 60;
      if (m.phase === 'rip') { if (m.ripT > st.ripAt && !me.ripped && Math.abs(m.ripMeter[i] - (0.75 + 0.25 * skill)) < 0.12) st.rip++; return st; }
      if (m.phase !== 'fight') return st;
      st.cd -= dt;
      if (st.mode) { st.hold -= dt; if (st.hold <= 0) { st.a = 0; st.b = 0; st.mode = ''; st.cd = 1.4 - skill * 0.8 + Math.random() * 0.8; } }
      else if (st.cd <= 0) {
        const r = Math.random();
        if (r < 0.7) { st.mode = 'atk'; st.a = 1; st.hold = [0.3, 0.7, 1.2][Math.floor(Math.random() * 3)]; }
        else { st.mode = 'def'; st.b = 1; st.hold = 0.4 + Math.random() * 0.9; }
      }
      if (me.gauge >= 1 + (skill > 0.6 ? 1 : 0) && Math.random() < 0.02) st.beast++;
      if (!me.engineUsed && me.rpm < me.maxRpm * 0.6 && Math.random() < 0.02) st.engine++;
      if (o.dash && Math.hypot(o.x - me.x, o.y - me.y) < 130 && Math.random() < 0.05 * skill) { if (Math.random() < 0.5) st.jump++; else st.dodge++; }
      return st;
    };
  }
  g.BeyCpu = { makeCpu };
})(typeof window !== 'undefined' ? window : globalThis);
