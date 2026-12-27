/* Folktree. Copyright (C) 2026 chirpy7775. Licensed under the GNU General Public License v3.0, see LICENSE. */
/* Lays out the whole family at once. There is no root person: everyone is on the chart exactly once.
   Partners form a block, blocks are placed by generation. The order of blocks is found by search
   (fewer crossings, shorter lines), positions are then exact (least squares without overlaps). */
'use strict';
const Layout = (() => {

  const PAIR = 3, SIB = 14, GAP = 30;        // gaps: partners, siblings, everyone else

  function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // order of partners in a block: a chain, the one with several marriages in the middle
  function chain(start, mates) {
    const seen = new Set([start]), all = [start];
    for (let i = 0; i < all.length; i++) for (const m of mates.get(all[i]) || []) if (!seen.has(m)) { seen.add(m); all.push(m); }
    if (all.length < 3) return all;
    const deg = i => mates.get(i).length, used = new Set();
    const walk = (i, side) => {
      used.add(i);
      const next = mates.get(i).filter(m => !used.has(m)), parts = [];
      next.forEach(m => { if (!used.has(m)) parts.push(walk(m, true)); });
      if (side) return [i, ...parts.flat()];
      return parts.length > 1 ? [...parts[0].reverse(), i, ...parts.slice(1).flat()] : [i, ...parts.flat()];
    };
    return walk(all.reduce((a, b) => deg(b) > deg(a) ? b : a), false);
  }

  function run(M, opt) {
    const horiz = opt.dir === 'h', col = opt.dir === 'c', cs = horiz ? opt.h : opt.w, ms = horiz ? opt.w : opt.h;
    const t0 = performance.now(), limit = opt.ms || 1600;

    // ---------- blocks of partners ----------
    const mates = new Map(), blockOf = new Map(), blocks = [];
    const add = (a, b) => { if (!mates.has(a)) mates.set(a, []); if (!mates.get(a).includes(b)) mates.get(a).push(b); };
    for (const p of M.people.values()) for (const fid of p.fams) { const f = M.fams.get(fid); if (f.par.length === 2) { add(f.par[0], f.par[1]); add(f.par[1], f.par[0]); } }
    const mk = (ppl, group) => {
      const b = { ppl, group, size: ppl.length ? ppl.length * cs + (ppl.length - 1) * PAIR : 6, off: new Map(), up: [], dn: [], g: 0, x: 0, flip: false, n: blocks.length };
      place1(b); blocks.push(b); return b;
    };
    function place1(b) { if (col) return stack(b); b.ppl.forEach((i, k) => b.off.set(i, -b.size / 2 + k * (cs + PAIR) + cs / 2)); }
    // the stacked layout: people of a block stand under each other, lines to the middle of a stack run along its sides
    function stack(b) {
      const n = b.ppl.length, row = k => k * (opt.h + b.vg); b.vg = b.group ? 9 : PAIR;
      b.h = n ? n * opt.h + (n - 1) * b.vg : 0; b.inp = new Map(); b.outp = new Map(); b.side = 0;
      if (!n) { b.size = 6; b.cx = 0; return; }
      let left = 0, right = 0, low = 0;
      b.ppl.forEach((i, k) => {
        if (!M.people.get(i).famc.some(x => { const f = M.fams.get(x); return f.par.length || f.ch.length > 1; })) return;
        b.inp.set(i, b.group ? { lane: 0, y: row(k) + opt.h / 2 } : k ? { lane: left++, y: row(k) + opt.h / 2 } : { y: 0 });
      });
      if (b.group) left = 1;
      for (const x of new Set(b.ppl.flatMap(i => M.people.get(i).fams))) {
        const f = M.fams.get(x), ks = f.par.map(i => b.ppl.indexOf(i)); if (!f.ch.length) continue;
        const pair = ks.length === 2 && Math.abs(ks[0] - ks[1]) === 1;
        const k = pair ? Math.max(...ks) : ks.length === 2 && mates.get(f.par[1]).length < mates.get(f.par[0]).length ? ks[1] : ks[0];
        b.outp.set(x, k === n - 1 ? { x: 16 * low++, y: b.h } : { lane: right++, y: pair ? row(k) - b.vg / 2 : row(k) + opt.h / 2 });
      }
      const pad = q => q ? 9 + 5 * q : 0; b.side = left + right;
      b.size = pad(left) + cs + pad(right); b.cx = (pad(left) - pad(right)) / 2;
      for (const q of b.inp.values()) q.x = q.lane == null ? b.cx : b.cx - cs / 2 - 10 - 5 * q.lane;
      for (const q of b.outp.values()) q.x = q.lane == null ? b.cx + q.x : b.cx + cs / 2 + 10 + 5 * q.lane;
    }
    const flip = b => { b.ppl.reverse(); b.flip = !b.flip; place1(b); };
    if (col) for (const f of M.fams.values()) {                    // siblings with no partner and no children share a stack, four at most
      const kids = [...new Set(f.ch)].filter(c => { const p = M.people.get(c); return !mates.has(c) && !blockOf.has(c) && p.famc.length === 1 && !p.fams.some(x => M.fams.get(x).ch.length); });
      const step = Math.ceil(kids.length / Math.ceil(kids.length / 4));
      for (let i = 0; i < kids.length; i += step) { const part = kids.slice(i, i + step); if (part.length > 1) { const b = mk(part, true); part.forEach(c => blockOf.set(c, b)); } }
    }
    for (const p of M.people.values()) if (!blockOf.has(p.id)) {
      const f = p.fams.map(x => M.fams.get(x)).find(x => x.par.length === 2);
      const b = mk(chain(f ? f.par[0] : p.id, mates));
      b.ppl.forEach(i => blockOf.set(i, b));
    }

    // ---------- families: where the line to the children starts ----------
    const edges = [], loose = [], port = new Map();
    for (const f of M.fams.values()) {
      if (!f.ch.length || (!f.par.length && f.ch.length < 2)) continue;
      let b, at;
      if (!f.par.length) { b = mk([]); b.unknown = f.id; at = () => 0; }       // parents unknown, but the children are siblings
      else {
        b = blockOf.get(f.par[0]);
        const [i, j] = f.par;
        at = col ? () => b.outp.get(f.id).x : () => {
          if (j == null) return b.off.get(i);
          const d = Math.abs(b.off.get(i) - b.off.get(j));
          if (d < cs + PAIR + 1) return (b.off.get(i) + b.off.get(j)) / 2;
          return b.off.get(mates.get(i).length < mates.get(j).length ? i : j);
        };
      }
      port.set(f.id, at);
      for (const c of f.ch) { const e = { f: f.id, child: c, a: b, b: blockOf.get(c), at }; (e.a === e.b ? loose : edges).push(e); }
    }

    // ---------- generations ----------
    const out = new Map(blocks.map(b => [b, []])), inn = new Map(blocks.map(b => [b, []]));
    {   // edges that close a loop (an error in the data) take no part in the layout
      const g = new Map(blocks.map(b => [b, []])); edges.forEach(e => g.get(e.a).push(e));
      const st = new Map(), bad = new Set();
      for (const s of blocks) if (!st.has(s)) {
        const stack = [[s, 0]]; st.set(s, 1);
        while (stack.length) {
          const top = stack[stack.length - 1], e = g.get(top[0])[top[1]++];
          if (!e) { st.set(top[0], 2); stack.pop(); } else if (!st.has(e.b)) { st.set(e.b, 1); stack.push([e.b, 0]); } else if (st.get(e.b) === 1) bad.add(e);
        }
      }
      for (const e of edges) if (bad.has(e)) loose.push(e); else { out.get(e.a).push(e); inn.get(e.b).push(e); }
    }
    const comps = [], comp = new Map();
    for (const s of blocks) if (!comp.has(s)) {
      const list = [s]; comp.set(s, comps.length); s.g = 0;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        for (const e of out.get(b)) if (!comp.has(e.b)) { comp.set(e.b, comps.length); e.b.g = b.g + 1; list.push(e.b); }
        for (const e of inn.get(b)) if (!comp.has(e.a)) { comp.set(e.a, comps.length); e.a.g = b.g - 1; list.push(e.a); }
      }
      // children are always below their parents, roots are pulled down to their children
      const deg = new Map(list.map(b => [b, inn.get(b).length])), topo = list.filter(b => !deg.get(b));
      for (let i = 0; i < topo.length; i++) for (const e of out.get(topo[i])) { e.b.g = Math.max(e.b.g, topo[i].g + 1); const d = deg.get(e.b) - 1; deg.set(e.b, d); if (!d) topo.push(e.b); }
      for (const b of topo.slice().reverse()) if (!inn.get(b).length && out.get(b).length) b.g = Math.min(...out.get(b).map(e => e.b.g)) - 1;
      const lo = list.reduce((m, b) => Math.min(m, b.g), Infinity); list.forEach(b => b.g -= lo);
      comps.push(list);
    }

    const res = { pos: new Map(), gen: new Map(), lines: [], knots: [], w: 0, h: 0, loose: [] };
    const done = comps.map(list => one(list, limit * list.length / blocks.length));

    // ---------- one connected part ----------
    function one(list, budget) {
      const started = performance.now(), T = () => performance.now() - started > budget;
      const G = list.reduce((m, b) => Math.max(m, b.g), 0) + 1, layers = Array.from({ length: G }, () => []);
      const all = list.slice(), chains = [];
      for (const b of list) for (const e of out.get(b)) {         // long links pass through empty slots in the generations between
        const links = []; let a = b, at = e.at;
        for (let g = b.g + 1; g < e.b.g; g++) {
          const d = { ppl: [], size: 2, off: new Map(), up: [], dn: [], g, x: 0, dummy: true, n: 1e6 + all.length };
          links.push({ a, at, b: d, bt: () => 0, f: e.f, k: 4 }); all.push(d); a = d; at = () => 0;
        }
        links.push({ a, at, b: e.b, bt: col ? () => e.b.inp.get(e.child).x : () => e.b.off.get(e.child), f: e.f, k: a === b ? 1 / Math.sqrt(M.fams.get(e.f).ch.length) : 4 });
        links.forEach(l => { l.a.dn.push(l); l.b.up.push(l); });
        chains.push({ f: e.f, child: e.child, links });
      }
      if (all.length === 1) { all[0].x = all[0].size / 2; return finish(all, [[all[0]]], chains); }
      const sibs = new Map(all.map(b => [b, new Set(b.up.map(l => l.f))]));
      const gap = (a, b) => { if (a.dummy || b.dummy) return 14; for (const f of sibs.get(a)) if (sibs.get(b).has(f)) return SIB; return GAP; };
      const pack = () => layers.forEach(L => { let x = 0; L.forEach((b, i) => { if (i) x += gap(L[i - 1], b); b.x = x + b.size / 2; x += b.size; }); const m = x / 2; L.forEach(b => b.x -= m); });

      // exact positions within a layer for a given order: least sum of w(x-d)^2 with no overlaps
      function solve(L) {
        const n = L.length, st = []; let shift = 0; const sh = new Array(n);
        for (let i = 0; i < n; i++) {
          const b = L[i];
          if (i) shift += L[i - 1].size / 2 + gap(L[i - 1], b) + b.size / 2;
          sh[i] = shift;
          let w = 1e-4, s = b.x * 1e-4;
          for (const l of b.up) { w += l.k; s += l.k * (l.a.x + l.at() - l.bt()); }
          for (const l of b.dn) { w += l.k; s += l.k * (l.b.x + l.bt() - l.at()); }
          let c = { w, s: s - w * shift, i, n: 1 };
          while (st.length && st[st.length - 1].s / st[st.length - 1].w > c.s / c.w) { const p = st.pop(); c = { w: p.w + c.w, s: p.s + c.s, i: p.i, n: p.n + c.n }; }
          st.push(c);
        }
        for (const c of st) for (let j = c.i; j < c.i + c.n; j++) L[j].x = c.s / c.w + sh[j];
      }
      const relax = n => { for (let k = 0; k < n; k++) { for (let g = 0; g < G; g++) solve(layers[g]); for (let g = G - 2; g > 0; g--) solve(layers[g]); } };

      function crossings(g) {                                      // between generations g and g+1
        const E = [];
        layers[g].forEach((b, i) => b.dn.forEach(l => E.push([i * 1e4 + l.at(), l.b.i * 1e4 + l.bt()])));
        E.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        let c = 0;
        if (E.length < 400) { for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) if (E[i][0] < E[j][0] && E[i][1] > E[j][1]) c++; }
        else {
          const v = [...new Set(E.map(e => e[1]))].sort((a, b) => a - b), at = new Map(v.map((x, i) => [x, i + 1])), t = new Array(v.length + 2).fill(0); let n = 0;
          for (const e of E) { let i = at.get(e[1]), s = 0; for (let j = i; j; j -= j & -j) s += t[j]; c += n - s; for (; i < t.length; i += i & -i) t[i]++; n++; }
        }
        return c;
      }
      const index = L => L.forEach((b, i) => b.i = i);
      const cross = () => { let c = 0; for (let g = 0; g < G - 1; g++) c += crossings(g); return c; };
      const fams = [...new Set(chains.map(c => c.f))].map(f => M.fams.get(f).ch.map(c => blockOf.get(c)));
      const cost = () => {
        let len = 0, lo = Infinity, hi = -Infinity, ord = 0;
        for (const b of all) { for (const l of b.dn) len += Math.abs(b.x + l.at() - l.b.x - l.bt()) * (l.k > 1 ? 1.5 : 1); lo = Math.min(lo, b.x - b.size / 2); hi = Math.max(hi, b.x + b.size / 2); if (b.flip) ord += 14; if (col && b.side && !b.group) ord += 24 * b.side; }
        for (const c of fams) for (let i = 1; i < c.length; i++) if (c[i].g === c[i - 1].g && c[i].x < c[i - 1].x) ord += 26;   // older ones first
        return len + cross() * 170 + ord + (hi - lo) * .6;
      };

      const R = rng(7), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
      function start(k) {                                          // walk the tree so that close branches end up side by side
        layers.forEach(L => L.length = 0);
        const seen = new Set(), stack = [k ? all[R() * all.length | 0] : all[0]];
        while (stack.length) {
          const b = stack.pop(); if (seen.has(b)) continue;
          seen.add(b); layers[b.g].push(b);
          const up = b.up.map(l => l.a), dn = b.dn.map(l => l.b);
          stack.push(...(k ? (R() < .5 ? [...shuffle(up), ...shuffle(dn)] : [...shuffle(dn), ...shuffle(up)]) : [...up, ...dn.reverse()]));
        }
        layers.forEach(index);
      }
      function sweep(down) {
        for (let q = 1; q < G; q++) {
          const g = down ? q : G - 1 - q, L = layers[g];
          for (const b of L) { const e = down ? b.up : b.dn; b.key = e.length ? e.reduce((s, l) => s + (down ? l.a.x + l.at() - l.bt() : l.b.x + l.bt() - l.at()), 0) / e.length : b.x; }
          L.sort((a, b) => a.key - b.key); index(L);
          let x = -Infinity; L.forEach((b, i) => { b.x = Math.max(b.key, i ? x + gap(L[i - 1], b) + b.size / 2 : -Infinity); x = b.x + b.size / 2; });
        }
      }
      function untangle() {                                        // neighbours swap places, couples flip
        for (let pass = 0; pass < 6; pass++) {
          let better = false;
          for (let g = 0; g < G; g++) {
            const L = layers[g], c = () => (g ? crossings(g - 1) : 0) + (g < G - 1 ? crossings(g) : 0);
            let now = c();
            for (let i = 0; i < L.length && now; i++) {
              if (L[i].ppl.length > 1 && !L[i].group) { flip(L[i]); const v = c(); if (v < now) { now = v; better = true; } else flip(L[i]); }
              if (i + 1 < L.length) { [L[i], L[i + 1]] = [L[i + 1], L[i]]; L[i].i = i; L[i + 1].i = i + 1; const v = c(); if (v < now) { now = v; better = true; } else { [L[i], L[i + 1]] = [L[i + 1], L[i]]; L[i].i = i; L[i + 1].i = i + 1; } }
            }
            if (T()) return;
          }
          if (!better) return;
        }
      }
      const save = () => ({ o: layers.map(L => L.slice()), x: all.map(b => b.x), f: all.map(b => !!b.flip) });
      const load = s => { s.o.forEach((L, g) => { layers[g] = L.slice(); index(layers[g]); }); all.forEach((b, i) => { b.x = s.x[i]; if (!!b.flip !== s.f[i]) flip(b); }); };

      const n = all.length, tries = n < 160 ? 60 : n < 600 ? 12 : 3;
      let best = null, bc = Infinity;
      for (let k = 0; k < tries && (k < 1 || performance.now() - started < budget * .55); k++) {
        start(k); pack();
        for (let q = 0; q < 6; q++) sweep(q % 2 === 0);
        if (n < 900) untangle();
        relax(n < 600 ? 14 : 5);
        const c = cost(); if (c < bc) { bc = c; best = save(); }
      }
      load(best);
      if (n < 500) for (let pass = 0; pass < 8 && !T(); pass++) {  // refinement: every block tries other places in its generation
        let better = false;
        for (const b of all) {
          if (T()) break;
          const L = layers[b.g], from = b.i, reach = n < 160 ? L.length : 3;
          const attempt = act => { const s = save(); act(); index(layers[b.g]); relax(6); const c = cost(); if (c < bc - .5) { bc = c; best = save(); better = true; return true; } load(s); return false; };
          if (b.ppl.length > 1 && !b.group) attempt(() => flip(b));
          for (let to = Math.max(0, from - reach); to <= Math.min(L.length - 1, from + reach); to++) if (to !== b.i) attempt(() => { const Q = layers[b.g]; Q.splice(b.i, 1); Q.splice(to, 0, b); });
        }
        if (!better) break;
      }
      load(best); relax(n < 600 ? 300 : 60);
      return finish(all, layers, chains);
    }

    // ---------- lines: each family has its own track between generations ----------
    function finish(all, layers, chains) {
      const G = layers.length, nets = Array.from({ length: G }, () => new Map());
      for (const c of chains) for (const l of c.links) {
        const m = nets[l.a.g], k = l.a.dummy ? l.a : l.f;
        if (!m.has(k)) m.set(k, { s: l.a.x + l.at(), t: [], tr: 0 });
        l.net = m.get(k); l.net.t.push(l.b.x + l.bt());
        if (col && !l.a.dummy && l.a.outp.get(l.f)?.lane == null) l.net.free = true;
      }
      const M0 = [0], H = layers.map(L => col ? Math.max(...L.map(b => b.h || 0)) : ms);     // height of each generation
      for (let g = 0; g < G - 1; g++) {
        const N = [...nets[g].values()];
        for (const q of N) if (q.free && q.t.every(x => Math.abs(x - q.t[0]) < .1) && Math.abs(q.t[0] - q.s) < 18) q.s = q.t[0];      // an almost straight line becomes straight
        for (const q of N) { if (q.t.length === 1 && Math.abs(q.t[0] - q.s) < 1.5) q.t[0] = q.s; q.lo = Math.min(q.s, ...q.t); q.hi = Math.max(q.s, ...q.t); }
        const B = N.filter(q => q.hi - q.lo > .1).sort((a, b) => a.lo - b.lo);
        const hit = (a, b) => a.lo < b.hi + 8 && b.lo < a.hi + 8, inside = (x, q) => x > q.lo - 1 && x < q.hi + 1;
        const over = (a, b) => a.t.filter(x => inside(x, b)).length + (inside(b.s, a) ? 1 : 0);          // a is closer to the parents
        for (let pass = 0; pass < B.length && pass < 60; pass++) { let ch = false; for (let i = 0; i + 1 < B.length; i++) for (let j = i + 1; j < Math.min(B.length, i + 12); j++) if (hit(B[i], B[j])) { if (over(B[j], B[i]) < over(B[i], B[j])) { const [q] = B.splice(j, 1); B.splice(i, 0, q); ch = true; } break; } if (!ch) break; }
        let T = 0;
        B.forEach((q, i) => { q.tr = 0; for (let j = 0; j < i; j++) if (hit(q, B[j])) q.tr = Math.max(q.tr, B[j].tr + 1); T = Math.max(T, q.tr); });
        nets[g].T = T;
        M0.push(M0[g] + H[g] + 40 + T * 9);
      }
      const lo = Math.min(...all.map(b => b.x - b.size / 2)), hi = Math.max(...all.map(b => b.x + b.size / 2));
      return { all, chains, M0, H, lo, c: hi - lo, m: M0[G - 1] + H[G - 1], count: all.reduce((s, b) => s + b.ppl.length, 0) };
    }

    // ---------- parts that are not connected stand next to each other ----------
    done.sort((a, b) => b.count - a.count);
    const area = done.reduce((s, d) => s + (d.c + 60) * (d.m + 60), 0), wide = Math.max(done[0].c, Math.sqrt(area * (horiz ? .62 : 1.6)));
    let c0 = 0, m0 = 0, row = 0;
    for (const d of done) {
      if (c0 && c0 + d.c > wide) { c0 = 0; m0 += row + 70; row = 0; }
      const X = c => c - d.lo + c0, Y = m => m + m0, xy = (c, m) => horiz ? [Y(m), X(c)] : [X(c), Y(m)];
      for (const b of d.all) {
        const top = d.M0[b.g], ms = d.H[b.g];
        if (col) {
          const y = i => top + b.ppl.indexOf(i) * (opt.h + b.vg), x0 = b.x + b.cx - cs / 2;
          for (const i of b.ppl) { const [px, py] = xy(x0, y(i)); res.pos.set(i, { x: px, y: py }); res.gen.set(i, b.g); }
          for (const i of b.ppl) for (const j of mates.get(i) || []) if (i < j && Math.abs(y(i) - y(j)) > opt.h + PAIR + 1)
            res.lines.push({ fam: famOf(i, j).id, pair: true, d: path([[x0, y(i) + opt.h / 2], [x0 - 5, y(i) + opt.h / 2], [x0 - 5, y(j) + opt.h / 2], [x0, y(j) + opt.h / 2]].map(p => xy(...p))) });
          if (b.unknown) { const [px, py] = xy(b.x, top + ms); res.knots.push({ x: px, y: py, fam: b.unknown, unknown: true }); }
          continue;
        }
        for (const i of b.ppl) { const [x, y] = xy(b.x + b.off.get(i) - cs / 2, top); res.pos.set(i, { x, y }); res.gen.set(i, b.g); }
        if (b.unknown) { const [x, y] = xy(b.x, top + ms); res.knots.push({ x, y, fam: b.unknown, unknown: true }); }
        for (let k = 1; k < b.ppl.length; k++) {
          const f = famOf(b.ppl[k - 1], b.ppl[k]);
          if (f) { const [x, y] = xy(b.x + (b.off.get(b.ppl[k - 1]) + b.off.get(b.ppl[k])) / 2, top + ms); res.knots.push({ x, y, fam: f.id, divorced: f.divorced }); }
        }
        for (const i of b.ppl) for (const j of mates.get(i) || []) if (i < j && Math.abs(b.off.get(i) - b.off.get(j)) > cs + PAIR + 1)   // partners who are not adjacent: three or more marriages
          res.lines.push({ fam: famOf(i, j).id, pair: true, d: path([[b.x + b.off.get(i), top], [b.x + b.off.get(i), top - 12], [b.x + b.off.get(j), top - 12], [b.x + b.off.get(j), top]].map(p => xy(...p))) });
      }
      for (const c of d.chains) {
        const pts = [];
        for (const l of c.links) {
          const g = l.a.g, ms = d.H[g], s = l.net.s, m = d.M0[g] + ms + 20 + l.net.tr * 9; let t = l.b.x + l.bt();
          if (Math.abs(t - s) < 1.5) t = s;
          const o = col && l.a.outp?.get(c.f), q = col && l.b.inp?.get(c.child);
          if (o?.lane != null) pts.push([l.a.x + l.a.cx + cs / 2, d.M0[g] + o.y], [s, d.M0[g] + o.y]); else pts.push([s, d.M0[g] + (o ? o.y : ms)]);
          pts.push([s, m], [t, m]);
          if (q?.lane != null) pts.push([t, d.M0[g + 1] + q.y], [l.b.x + l.b.cx - cs / 2, d.M0[g + 1] + q.y]); else pts.push([t, d.M0[g + 1]]);
        }
        res.lines.push({ fam: c.f, child: c.child, d: path(pts.map(p => xy(...p))) });
      }
      const [w, h] = horiz ? [m0 + d.m, c0 + d.c] : [c0 + d.c, m0 + d.m];
      res.w = Math.max(res.w, w); res.h = Math.max(res.h, h);
      c0 += d.c + 70; row = Math.max(row, d.m);
    }
    for (const e of loose) { const a = e.a.ppl[0] && res.pos.get(M.fams.get(e.f).par[0]), b = res.pos.get(e.child); if (a && b) res.lines.push({ fam: e.f, child: e.child, loose: true, d: `M${a.x + opt.w / 2} ${a.y + opt.h / 2}L${b.x + opt.w / 2} ${b.y + opt.h / 2}` }); }
    res.time = performance.now() - t0;
    return res;

    function famOf(i, j) { return M.people.get(i).fams.map(x => M.fams.get(x)).find(f => f.par.includes(i) && f.par.includes(j)); }
  }

  function path(p) {                                               // polyline with rounded corners
    const q = p.filter((a, i) => !i || Math.abs(a[0] - p[i - 1][0]) + Math.abs(a[1] - p[i - 1][1]) > .01), r1 = v => Math.round(v * 10) / 10;
    let d = `M${r1(q[0][0])} ${r1(q[0][1])}`;
    for (let i = 1; i < q.length; i++) {
      const a = q[i - 1], b = q[i], c = q[i + 1];
      if (!c) { d += `L${r1(b[0])} ${r1(b[1])}`; break; }
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(7, l1 / 2, l2 / 2);
      const u = [b[0] - (b[0] - a[0]) / l1 * r, b[1] - (b[1] - a[1]) / l1 * r], v = [b[0] + (c[0] - b[0]) / l2 * r, b[1] + (c[1] - b[1]) / l2 * r];
      d += `L${r1(u[0])} ${r1(u[1])}Q${r1(b[0])} ${r1(b[1])} ${r1(v[0])} ${r1(v[1])}`;
    }
    return d;
  }

  return { run };
})();
