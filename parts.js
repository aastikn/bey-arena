// Parts list. Names follow the Beyblade G-Revolution (GBA) custom-part categories.
// a/d/s = contribution to Attack / Defense / Stamina. All numbers are this site's own balance values.
(function (g) {
  const P = {
    rings: [
      { id: 'bound',   name: 'Bound Attack Ring', a: 0.9, d: 0.5, s: 0.2 },
      { id: 'upper',   name: 'Upper Force Ring',  a: 1.0, d: 0.2, s: 0.4 },
      { id: 'tri',     name: 'Tri-Cutter',        a: 0.9, d: 0.3, s: 0.3 },
      { id: 'whale',   name: 'Whale Attacker',    a: 0.8, d: 0.7, s: 0.1 },
      { id: 'cross',   name: 'Cross Dragon',      a: 0.7, d: 0.4, s: 0.5 },
      { id: 'wingd',   name: 'Wing Defenser',     a: 0.3, d: 1.0, s: 0.3 },
      { id: 'rolld',   name: 'Roller Defenser',   a: 0.2, d: 0.8, s: 0.6 },
      { id: 'gripa',   name: 'Grip Attacker',     a: 1.0, d: 0.3, s: 0.2 }
    ],
    disks: [
      { id: 'w6bal',   name: '6 Balance',  a: 0.3, d: 0.3, s: 0.4 },
      { id: 'w6wide',  name: '6 Wide',     a: 0.2, d: 0.2, s: 0.6 },
      { id: 'w6heavy', name: '6 Heavy',    a: 0.3, d: 0.6, s: 0.2 },
      { id: 'w10heavy',name: '10 Heavy',   a: 0.2, d: 0.8, s: 0.1 },
      { id: 'w10bal',  name: '10 Balance', a: 0.3, d: 0.4, s: 0.4 },
      { id: 'w10wide', name: '10 Wide',    a: 0.1, d: 0.3, s: 0.7 }
    ],
    gears: [
      // engine = RPM burst when you use Engine Gear (A+B). Only Engine Gears have one; other spin gears give no boost (Engine Gear is optional).
      { id: 'normal',  name: 'Normal Engine Gear',      a: 0.2, d: 0.2, s: 0.3, engine: 300 },
      { id: 'left',    name: 'Left Engine Gear',        a: 0.4, d: 0.1, s: 0.3, engine: 380 },
      { id: 'neo',     name: 'Neo Engine Gear',         a: 0.3, d: 0.3, s: 0.2, engine: 450 },
      { id: 'semi',    name: 'Semi-Flat Gear',          a: 0.1, d: 0.2, s: 0.6, engine: 0 },
      { id: 'bear',    name: 'Bearing Gear',            a: 0.0, d: 0.2, s: 0.8, engine: 0 },
      { id: 'plain',   name: 'Plain Spin Gear',         a: 0.3, d: 0.3, s: 0.4, engine: 0 }
    ],
    bases: [
      { id: 'flat',    name: 'Flat Base',        a: 0.4, d: 0.1, s: 0.3 },
      { id: 'sgjump',  name: 'SG Jumping Base',  a: 0.3, d: 0.3, s: 0.2 },
      { id: 'grip',    name: 'Storm Grip',       a: 0.5, d: 0.3, s: 0.2 },
      { id: 'bearing', name: 'Bearing Base',     a: 0.1, d: 0.3, s: 0.6 },
      { id: 'auto',    name: 'Auto-Change Balancer', a: 0.3, d: 0.4, s: 0.4 },
      { id: 'engine',  name: 'Engine Base',      a: 0.2, d: 0.2, s: 0.5 }
    ],
    beasts: [
      { id: 'dragoon', name: 'Dragoon Storm',   color: '#3da5ff', a: 0.3, d: 0.1, s: 0.1 },
      { id: 'dranzer', name: 'Dranzer V',       color: '#ff5a3a', a: 0.3, d: 0.0, s: 0.2 },
      { id: 'driger',  name: 'Driger V',        color: '#f4f4f4', a: 0.2, d: 0.2, s: 0.1 },
      { id: 'draciel', name: 'Draciel V',       color: '#34c46a', a: 0.0, d: 0.4, s: 0.2 },
      { id: 'hayate',  name: 'Hayate Hidden Spirit', color: '#b678ff', a: 0.2, d: 0.2, s: 0.2 },
      { id: 'galman',  name: 'Galman',          color: '#ffc83a', a: 0.4, d: 0.0, s: 0.1 },
      { id: 'bistool', name: 'Bistool',         color: '#ff8fd0', a: 0.1, d: 0.1, s: 0.4 },
      { id: 'gekiryu', name: 'Gekiryu-Oh',      color: '#2fd6d0', a: 0.2, d: 0.3, s: 0.1 }
    ]
  };
  const cats = ['rings', 'disks', 'gears', 'bases', 'beasts'];
  const catLabel = { rings: 'Attack Ring', disks: 'Weight Disk', gears: 'Spin Gear', bases: 'Blade Base', beasts: 'Bit-Beast' };
  function find(cat, id) { return P[cat].find(p => p.id === id) || P[cat][0]; }
  function build(sel) {
    const parts = {}; let a = 1, d = 1, s = 1;
    cats.forEach(c => { const p = find(c, sel[c]); parts[c] = p; a += p.a; d += p.d; s += p.s; });
    const cl = v => Math.max(1, Math.min(4, v));
    return { sel, parts, atk: cl(a), def: cl(d), sta: cl(s), raw: { a, d, s },
      engine: parts.gears.engine, color: parts.beasts.color, beast: parts.beasts.name,
      label: parts.beasts.name.split(' ')[0] };
  }
  function randomSel() {
    const o = {}; cats.forEach(c => o[c] = P[c][Math.floor(Math.random() * P[c].length)].id); return o;
  }
  g.BeyParts = { P, cats, catLabel, find, build, randomSel };
})(typeof window !== 'undefined' ? window : globalThis);
