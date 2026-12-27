/* Folktree. Copyright (C) 2026 chirpy7775. Licensed under the GNU General Public License v3.0, see LICENSE. */
/* The interface: chart, person panel, notes, table, search. Text from the file is only ever inserted as text, never as HTML. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null && k !== '')); return e; };
  const btn = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');     // "Müller" is found by "muller"
  const store = {
    get(k) { try { return localStorage.getItem('folktree.' + k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('folktree.' + k, v); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem('folktree.' + k); } catch { /* storage is blocked */ } },
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const CARD = { h: { w: 300, h: 46 }, v: { w: 140, h: 92 }, c: { w: 180, h: 70 } };
  const ruler = document.createElement('canvas').getContext('2d');
  const wide = (t, weight) => { ruler.font = weight + ' 100px "Golos Text", sans-serif'; return ruler.measureText(t).width / 100; };
  const fs = (room, max, ...parts) => Math.floor(Math.max(max * .62, Math.min(max, room / Math.max(.1, parts.reduce((s, [t, w]) => s + wide(t, w), 0)))) * 10) / 10 + 'px';

  let M = null, L = null, dir = CARD[store.get('dir')] ? store.get('dir') : 'h', view = 'tree', sel = null, lit = null;
  let cam = { x: 0, y: 0, k: 1 }, fitted = true, cards = new Map(), layouts = {};
  const P = id => M.people.get(id), F = id => M.fams.get(id);

  // ================= opening a file =================
  function load(text, name, remember) {
    let m;
    try { m = Gedcom.build(text); } catch (e) { return fail(e.message); }
    $('busy').hidden = false; document.body.classList.remove('empty'); $('msg').hidden = true;
    M = m; sel = null; lit = null; layouts = {};
    const title = (m.title || name.replace(/\.(ged|gedcom)$/i, '')).replace(/_/g, ' ');
    $('title').textContent = title; $('title').title = name; document.title = title + ' · Folktree';
    families(); index();
    if (remember) { store.set('name', name); if (!store.set('text', text)) store.del('text'); }
    const ready = Promise.all([400, 500, 600].map(w => document.fonts.load(w + ' 16px "Golos Text"', 'Az'))).catch(() => {});
    requestAnimationFrame(() => ready.then(() => {
      draw(); reading(); table(); show('tree'); fit(false); $('busy').hidden = true;
      const h = decodeURIComponent(location.hash.slice(1)); if (h && M.people.has(h)) pick(h, true);
    }));
  }
  function fail(text) { if (!M) document.body.classList.add('empty'); const m = $('msg'); m.textContent = text; m.hidden = false; if (M) alert(text); }
  async function read(file) {
    if (!file) return;
    if (/\.(zip|gdz)$/i.test(file.name)) return fail('This is an archive. Unpack it and open the .ged file inside.');
    history.replaceState(null, '', location.pathname);
    try { load(Gedcom.decode(await file.arrayBuffer()), file.name, true); } catch (e) { fail('Could not read the file: ' + e.message); }
  }
  function forget() { store.del('text'); store.del('name'); M = L = sel = null; layouts = {}; cards.clear(); $('world').replaceChildren(); $('texts').replaceChildren(); $('list').replaceChildren(); $('panel').hidden = true; $('title').textContent = document.title = 'Folktree'; $('q').value = ''; hits([]); history.replaceState(null, '', location.pathname); document.body.classList.add('empty'); }

  // ================= surnames and colours =================
  const HUES = [250, 55, 150, 15, 300, 195, 95, 340, 275, 170];
  let clan = new Map();                                   // surname key -> {name, hue, ids}
  let same = new Map();
  const root = s => same.get(norm(s)) || norm(s);
  // Surnames that change with gender (Novák / Nováková, Kowalski / Kowalska, Papadopoulos / Papadopoulou) are one family.
  // No list of endings: if a woman and her father, brother or son differ only in the end of the surname, the two forms are the same.
  function forms() {
    same = new Map();
    for (const p of M.people.values()) if (p.sex === 'F' && p.sur) {
      const kin = [...p.famc.flatMap(f => [...F(f).par, ...F(f).ch]), ...p.fams.flatMap(f => F(f).ch)].map(P).filter(q => q.sex === 'M' && q.sur);
      for (const q of kin) {
        const a = norm(p.sur), b = norm(q.sur); let n = 0; while (n < a.length && a[n] === b[n]) n++;
        if (a !== b && n >= 3 && a.length - n <= 3 && b.length - n <= 2 && !same.has(b)) same.set(a, b);
      }
    }
  }
  function families() {
    forms();
    const all = new Map();
    for (const p of M.people.values()) if (p.sur) { const r = root(p.sur); if (!all.has(r)) all.set(r, { ids: [], root: r, name: '' }); const c = all.get(r); c.ids.push(p.id); if (!c.name || norm(p.sur) === r) c.name = p.sur; }
    clan = new Map([...all.values()].filter(c => c.ids.length > 1).sort((a, b) => b.ids.length - a.ids.length).slice(0, HUES.length).map((c, i) => { c.hue = HUES[i]; return [c.root, c]; }));
    $('legend').replaceChildren(...[...clan.values()].map(c => {
      const b = btn('', c.name, () => light(lit === c.root ? null : c.root)); b.append(el('span', '', String(c.ids.length)));
      b.style.setProperty('--hue', c.hue); b.setAttribute('aria-pressed', 'false'); b.dataset.root = c.root; return b;
    }));
  }
  function light(r) {
    lit = r; $('world').classList.toggle('lit', !!r);
    const on = new Set(r ? clan.get(r).ids : []);
    cards.forEach((c, id) => c.classList.toggle('on', on.has(id)));
    for (const b of $('legend').children) b.setAttribute('aria-pressed', b.dataset.root === r);
  }

  // ================= chart =================
  const texts = p => [...p.notes, ...p.fams.flatMap(f => F(f).notes), ...[...p.events, ...p.fams.flatMap(f => F(f).events)].filter(e => e.notes.length)].length;     // notes and stories of a person
  function draw() {
    L = layouts[dir] || (layouts[dir] = Layout.run(M, { dir, ...CARD[dir] }));
    const W = $('world'), { w, h } = CARD[dir], NS = 'http://www.w3.org/2000/svg';
    W.replaceChildren(); cards.clear(); W.dataset.dir = dir;
    const svg = document.createElementNS(NS, 'svg'), hot = document.createElementNS(NS, 'g'), base = document.createElementNS(NS, 'g');
    svg.setAttribute('width', L.w); svg.setAttribute('height', L.h); hot.id = 'hot'; svg.append(base, hot);
    for (const l of L.lines) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', l.d); if (l.loose) p.setAttribute('class', 'loose'); base.append(p); }
    for (const f of M.fams.values()) {                     // a shared frame around a couple
      const [a, b] = f.par.map(i => L.pos.get(i)); if (!b || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > (dir === 'v' ? w : h) * 1.4) continue;
      const r = document.createElementNS(NS, 'rect'), x = Math.min(a.x, b.x) - 4, y = Math.min(a.y, b.y) - 4;
      for (const [k, v] of Object.entries({ x, y, width: Math.abs(a.x - b.x) + w + 8, height: Math.abs(a.y - b.y) + h + 8, rx: 9 })) r.setAttribute(k, v); base.append(r);
    }
    for (const k of L.knots) { if (!k.unknown) continue; const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', k.x); c.setAttribute('cy', k.y); c.setAttribute('r', 7); base.append(c); }
    W.append(svg);
    for (const [id, at] of L.pos) {
      const p = P(id), c = clan.get(root(p.sur)), first = p.given.split(' ')[0] || '?', b = btn('card ' + p.sex, '', () => pick(id));
      const given = p.given || (p.sur ? '' : 'Unknown name'), set = (k, v) => b.style.setProperty(k, v);
      if (dir === 'v') {
        const g = given.split(' '), rest = g.slice(1).join(' '), room = w - 22;
        b.append(el('b', 'full', g[0])); if (rest) b.append(el('b', 'full', rest));
        b.append(el('b', 'brief', first)); if (p.sur) b.append(el('span', 'sur', p.sur));
        set('--n1', fs(room, 15, [wide(g[0], 600) > wide(rest, 600) ? g[0] : rest, 600])); set('--n2', fs(room, 15, [p.sur, 500])); set('--f1', fs(room, 28, [first, 600])); set('--f2', fs(room, 26, [p.sur, 500]));
        b.append(el('span', 'yrs', p.years || (p.dead ? '†' : '')));
      } else if (dir === 'c') {
        const room = w - 28;
        b.append(el('b', 'full', given), el('b', 'brief', first)); if (p.sur) b.append(el('span', 'sur', p.sur));
        set('--n1', fs(room, 15, [given, 600])); set('--n2', fs(room, 15, [p.sur, 500])); set('--f1', fs(w - 23, 29, [first, 600])); set('--f2', fs(w - 23, 27, [p.sur, 500]));
        const y = p.years || (p.dead ? '†' : ''); if (y) b.append(el('span', 'yrs', y));
      } else {
        const room = w - 28;
        b.append(el('span', 'nm full', el('b', '', given), given && p.sur ? ' ' : '', el('span', 'sur', p.sur)), el('span', 'nm brief', el('b', '', first), p.sur ? ' ' : '', el('span', 'sur', p.sur)));
        set('--n1', fs(room, 16, [given + ' ', 600], [p.sur, 500])); set('--f1', fs(w - 23, 29, [first + ' ', 600], [p.sur, 500]));
        const y = [p.years || (p.dead ? '†' : ''), (p.birth?.place || '').split(',')[0]].filter(Boolean).join(', '); if (y) b.append(el('span', 'yrs', y));
      }
      const n = texts(p); if (n) { const s = el('span', 'num', String(n)); s.title = n === 1 ? '1 note' : n + ' notes'; b.append(s); }
      Object.assign(b.style, { left: at.x + 'px', top: at.y + 'px', width: w + 'px', height: h + 'px' });
      b.style.setProperty('--hue', c ? c.hue : 230); b.classList.toggle('plain', !c);
      b.setAttribute('aria-label', [p.name, p.years].filter(Boolean).join(', ')); b.dataset.id = id;
      cards.set(id, b); W.append(b);
    }
    for (const b of $('ways').children) b.setAttribute('aria-pressed', b.dataset.dir === dir);
    if (lit) light(lit); mark();
  }

  // ---------- camera ----------
  const stage = $('stage'), size = () => ({ w: stage.clientWidth, h: stage.clientHeight - (innerWidth <= 760 && !$('panel').hidden ? $('panel').offsetHeight : 0) });
  let frame = 0, anim = 0;
  function paint() {
    frame = 0; const W = $('world');
    W.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`;
    W.style.setProperty('--sw', 1.5 / Math.max(cam.k, .05) + 'px');
    W.classList.toggle('far', cam.k < .72);
  }
  const ask = () => { frame ||= requestAnimationFrame(paint); };
  function move(to, smooth) {
    cancelAnimationFrame(anim);
    if (!smooth || calm.matches) { cam = to; return ask(); }
    const a = { ...cam }, t0 = performance.now(), n = 320;
    const step = t => { const q = Math.min(1, (t - t0) / n), e = 1 - (1 - q) ** 3; cam = { x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e, k: a.k + (to.k - a.k) * e }; paint(); if (q < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  }
  function fitTo(smooth) {
    const s = size(), pad = innerWidth > 760 ? 22 : 12, k = Math.min((s.w - pad * 2) / L.w, (s.h - pad * 2) / L.h, 1.15);
    return { k, x: (s.w - L.w * k) / 2, y: (s.h - L.h * k) / 2 };
  }
  const fit = smooth => { move(fitTo(), smooth); fitted = true; };
  function zoom(f, cx, cy, smooth) {
    const s = size(); cx ??= s.w / 2; cy ??= s.h / 2;
    const k = Math.min(3, Math.max(Math.min(fitTo().k * .7, .4), cam.k * f)); fitted = false;
    move({ k, x: cx - (cx - cam.x) * k / cam.k, y: cy - (cy - cam.y) * k / cam.k }, smooth);
  }
  function reveal(id, close) {                            // bring a person into view; close: also zoom in until the text is readable
    const a = L.pos.get(id), s = size(), { w, h } = CARD[dir], k = close ? Math.max(cam.k, .9) : cam.k;
    const x = a.x * cam.k + cam.x, y = a.y * cam.k + cam.y;
    if (!close && x > 12 && y > 12 && x + w * k < s.w - 12 && y + h * k < s.h - 12) return;
    fitted = false; move({ k, x: s.w / 2 - (a.x + w / 2) * k, y: s.h / 2 - (a.y + h / 2) * k }, true);
  }

  stage.addEventListener('wheel', e => {
    e.preventDefault(); cancelAnimationFrame(anim);
    const r = stage.getBoundingClientRect(), u = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { fitted = false; cam.x -= e.deltaX * u; return ask(); }
    zoom(Math.exp(-e.deltaY * u * (e.ctrlKey ? .01 : .0016)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  const fingers = new Map(); let moved = false, pinch = null;
  addEventListener('pointerdown', () => { if (!fingers.size) moved = false; }, true);
  stage.addEventListener('pointerdown', e => {
    if (e.button || !L) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); cancelAnimationFrame(anim); pinch = null;
  });
  addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (!moved && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 5) return;
    if (!moved) { moved = true; fitted = false; stage.classList.add('drag'); }
    f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 1) { cam.x += dx; cam.y += dy; return ask(); }
    const [a, b] = [...fingers.values()], r = stage.getBoundingClientRect(), now = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
    if (pinch) { cam.x += now.x - pinch.x; cam.y += now.y - pinch.y; zoom(now.d / pinch.d, now.x, now.y); }
    pinch = now;
  });
  const lift = e => { if (fingers.delete(e.pointerId)) { pinch = null; if (!fingers.size) { stage.classList.remove('drag'); setTimeout(() => { if (!fingers.size) moved = false; }, 80); } } };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  stage.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } else if (!e.target.closest('button')) pick(null); }, true);

  // ---------- selection ----------
  function pick(id, close, find) {
    sel = id; history.replaceState(null, '', id ? '#' + encodeURIComponent(id) : location.pathname + location.search);
    const box = $('panel'), was = box.hidden, whole = fitted; box.hidden = !id;
    if (id) { box.replaceChildren(top(), person(P(id), 'h2')); box.scrollTop = 0; }
    mark();
    for (const tr of $('list').querySelectorAll('tr[data-id]')) tr.classList.toggle('sel', tr.dataset.id === id);
    if (view === 'tree') { if (whole && !close && innerWidth > 760) { if (was !== box.hidden) fit(true); } else if (id) reveal(id, close); }
    if (id && find) seek(box, find);
  }
  function top() { const d = el('div', 'panel-top'); if (view !== 'tree') d.append(btn('btn', 'Show on chart', () => { const id = sel; show('tree'); pick(id, true); })); d.append(btn('btn', 'Close', () => pick(null))); return d; }
  function mark() {                                       // lines to the ancestors and descendants of the selected person
    const hot = $('hot'); if (!hot) return; hot.replaceChildren();
    cards.forEach((c, id) => { c.classList.toggle('sel', id === sel); c.classList.remove('kin'); });
    if (!sel) return;
    const kin = new Set(), want = new Set(), seen = new Set();
    const up = id => { if (seen.has('u' + id)) return; seen.add('u' + id); kin.add(id); for (const f of P(id).famc) { want.add(f + '>' + id); F(f).par.forEach(up); } };
    const down = id => { if (seen.has('d' + id)) return; seen.add('d' + id); kin.add(id); for (const f of P(id).fams) for (const c of F(f).ch) { want.add(f + '>' + c); down(c); } };
    up(sel); down(sel); kin.delete(sel);
    kin.forEach(id => cards.get(id)?.classList.add('kin'));
    for (const l of L.lines) if (want.has(l.fam + '>' + l.child)) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', l.d); p.setAttribute('class', 'hot'); hot.append(p); }
  }

  // ================= person panel =================
  const link = (id, extra) => { const p = P(id), s = el('div', '', btn('link', p.name, () => pick(id))); if (extra || p.years) s.append(el('span', 'dim', ' ' + (extra || p.years))); return s; };
  const paras = list => list.flatMap(t => t.split(/\n{2,}/)).map(t => el('p', '', t));
  const mate = i => P(i).sex === 'M' ? 'husband' : P(i).sex === 'F' ? 'wife' : 'partner';
  const hint = p => {                                     // tells people without a surname apart: by partner or parent
    const o = p.fams.flatMap(f => F(f).par).find(i => i !== p.id); if (o) return mate(o) + ': ' + P(o).name;
    const r = p.famc.flatMap(f => F(f).par)[0]; return r ? (P(r).sex === 'F' ? 'mother: ' : P(r).sex === 'M' ? 'father: ' : 'parent: ') + P(r).name : '';
  };
  const when = e => [e.date?.text, e.place].filter(Boolean).join(', ');

  function person(p, h, onlyTexts) {
    const box = el('article', 'person'); box.dataset.id = p.id;
    const src = new Map();                                // sources and their numbers in this panel
    const ref = list => {
      if (!list.length) return null;
      const s = el('div', 'ref'), by = new Map();
      for (const c of list) { if (!src.has(c.key)) src.set(c.key, { n: src.size + 1, c }); if (!by.has(c.key)) by.set(c.key, []); if (c.page) by.get(c.key).push(c.page); }
      s.append([...by].map(([k, pg]) => `[${src.get(k).n}]${pg.length ? ' ' + pg.join('; ') : ''}`).join(' · ')); return s;
    };
    const part = (title, cls, ...kids) => { const k = kids.filter(Boolean); if (k.length) box.append(el('section', cls, el('h4', '', title), ...k)); };
    const head = el(h, '', onlyTexts ? btn('link', p.name, () => pick(p.id)) : p.name); box.append(head);
    if (onlyTexts) { if (p.years) box.append(el('div', 'aka dim', p.years)); }
    else {
      const aka = [p.nick && `“${p.nick}”`, ...p.other.map(n => (n.type === 'married' ? 'married name ' : n.type === 'maiden' || n.type === 'birth' ? 'born ' : 'also ') + [n.given === p.given ? '' : n.given, n.sur].filter(Boolean).join(' '))].filter(s => s && !/^(married name|also|born) $/.test(s));
      if (aka.length) box.append(el('p', 'aka', aka.join(', ')));
      const life = el('div', 'life');
      const row = (word, e) => { if (!e) return; const t = when(e); life.append(el('div', '', el('span', '', word + (t ? ' ' : ', date unknown')), t, e.cause ? ` (${e.cause})` : '', ...paras(e.notes), ref(e.src))); };
      row(p.birth && p.birth.tag !== 'BIRT' ? p.birth.label : 'Born', p.birth && (p.birth.date || p.birth.place || p.birth.notes.length) ? p.birth : null); row(p.death && p.death.tag !== 'DEAT' ? p.death.label : 'Died', p.death);
      if (life.childNodes.length) box.append(life);
      // family
      const dl = el('dl', 'kinrow'), add = (t, ids, f) => { if (ids.length) dl.append(el('dt', '', t), el('dd', '', ...ids.map(f || (i => link(i))))); };
      const uniq = a => [...new Set(a)];
      add('Parents', uniq(p.famc.flatMap(f => F(f).par)));
      add('Siblings', uniq(p.famc.flatMap(f => F(f).ch)).filter(i => i !== p.id));
      for (const f of p.fams.map(F)) {
        const o = f.par.find(i => i !== p.id), y = [f.year && 'm. ' + (f.year < 0 ? -f.year + ' BC' : f.year), f.divorced && 'divorced'].filter(Boolean).join(', ');
        if (o) add(P(o).sex === 'M' ? 'Husband' : P(o).sex === 'F' ? 'Wife' : 'Partner', [o], i => link(i, [P(i).years, y].filter(Boolean).join(', ')));
        add('Children', f.ch);
      }
      if (dl.childNodes.length) box.append(el('section', '', dl));
      // facts
      const facts = el('dl', 'kinrow facts');
      const fact = (e, partner) => {
        if (e.story || e === p.birth || e === p.death || e.tag === 'MARR' && !(e.date || e.place || e.notes.length || e.src.length)) return;
        const d = el('dd', '');
        if (e.value) d.append(el('p', '', e.value));
        const w = [e.date?.text, e.place, e.org, e.age && 'age ' + e.age].filter(Boolean).join(', '); if (w) d.append(el('p', e.value ? 'dim' : '', w));
        if (partner) d.append(el('p', 'dim', partner));
        if (e.cause) d.append(el('p', 'dim', 'cause: ' + e.cause));
        d.append(...paras(e.notes)); const r = ref(e.src); if (r) d.append(r);
        if (d.childNodes.length) facts.append(el('dt', '', e.label), d);
      };
      const rank = e => /BURI|CREM|PROB|WILL/.test(e.tag) ? 1e9 + 1 : e.date?.sort ?? 1e8;
      [...p.events.map(e => [e]), ...p.fams.map(F).flatMap(f => f.events.map(e => [e, f.par.filter(i => i !== p.id).map(i => mate(i) + ': ' + P(i).name)[0]]))].map((a, i) => [...(a.length < 2 ? [a[0], undefined] : a), i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[2] - b[2]).forEach(a => fact(a[0], a[1]));
      if (facts.childNodes.length) box.append(el('section', '', el('h4', '', 'Facts'), facts));
    }
    // texts
    part('Notes', 'text', ...paras(p.notes));
    for (const f of p.fams.map(F)) { const o = f.par.find(i => i !== p.id); if (f.notes.length) part(o ? 'Family with ' + P(o).name : 'Family', 'text', ...paras(f.notes)); }
    const all = [...p.events.map(e => [e]), ...p.fams.map(F).flatMap(f => f.events.map(e => [e, f.par.find(i => i !== p.id)]))].filter(a => a[0].notes.length);
    const tale = ([e, o]) => el('div', 'story text', el('h5', '', [e.label, e.date?.text].filter(Boolean).join(', ')), o ? el('p', 'with', mate(o) + ': ', btn('link', P(o).name, () => pick(o))) : null, ...paras(e.notes), ref(e.src));
    if (onlyTexts) part('Events', '', ...all.filter(a => !a[0].story).map(tale));     // in the panel these are among the facts
    part('Stories', '', ...all.filter(a => a[0].story).map(tale));
    if (!onlyTexts) ref([...p.src, ...p.fams.flatMap(f => F(f).src)]);
    if (src.size) part('Sources', '', el('ol', 'srcs', ...[...src.values()].map(({ n, c }) => el('li', '', el('span', '', `${n}.`), el('span', '', c.title)))));
    return box;
  }

  // ================= all notes, table =================
  const birth = p => p.birth?.date?.sort ?? null;
  const order = (a, b) => (L.gen.get(a.id) - L.gen.get(b.id)) || ((birth(a) ?? 1e9) - (birth(b) ?? 1e9)) || a.name.localeCompare(b.name);
  function reading() {
    const list = [...M.people.values()].filter(texts).sort(order), done = new Set(), names = new Map(), flow = el('div', 'flow'), toc = el('ul', 'toc');
    for (const p of list) names.set(p.name, (names.get(p.name) || 0) + 1);
    for (const p of list) {
      // notes about a family are printed once, with the first of the partners
      const fams = p.fams.filter(f => !done.has(f)); fams.forEach(f => done.add(f));
      const q = { ...p, fams }; if (!texts(q)) continue;
      const a = person(q, 'h3', true); flow.append(a);
      const b = btn('', p.name, () => a.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' })); const more = names.get(p.name) > 1 && p.years || !p.sur && hint(p); if (more) b.append(el('small', '', more)); toc.append(el('li', '', b));
    }
    if (!flow.childNodes.length) flow.append(el('p', 'none', 'There are no notes in this file.'));
    $('texts').replaceChildren(toc, flow);
  }
  let sort = { k: 'name', up: true };
  function table() {
    const cols = [['name', 'Name', p => [p.sur, p.given].filter(Boolean).join(' ') || p.name], ['b', 'Born', p => p.birth?.date?.text || '', birth, 'nw'], ['d', 'Died', p => p.death ? p.death.date?.text || '†' : '', p => p.death?.date?.sort ?? null, 'nw'], ['pl', 'Place', p => p.birth?.place || p.events.find(e => e.place)?.place || '', null, 'opt'], ['n', 'Notes', p => texts(p) || '', p => texts(p) || null, 'n opt']];
    const col = cols.find(c => c[0] === sort.k), v = col[3] || (p => col[2](p) || null), rows = [...M.people.values()].sort((a, b) => { const x = v(a), y = v(b); if (x == null || y == null) return (x == null) - (y == null); return (typeof x === 'number' ? x - y : x.localeCompare(y)) * (sort.up ? 1 : -1); });
    const tr = el('tr'); for (const c of cols) { const th = el('th', c[4] || '', btn('', c[1], () => { sort = { k: c[0], up: sort.k === c[0] ? !sort.up : c[0] !== 'n' }; table(); })); if (c[0] === sort.k) th.setAttribute('aria-sort', sort.up ? 'ascending' : 'descending'); tr.append(th); }
    const body = el('tbody', '', ...rows.map(p => { const r = el('tr', p.id === sel ? 'sel' : '', ...cols.map((c, i) => el('td', c[4] || '', ...(i ? [String(c[2](p))] : [btn('link', c[2](p), () => pick(p.id)), !p.sur && hint(p) ? el('small', '', hint(p)) : null])))); r.dataset.id = p.id; r.onclick = e => { if (!e.target.closest('button')) pick(p.id); }; return r; }));
    $('list').replaceChildren(el('table', '', el('thead', '', tr), body));
  }
  function show(v) {
    view = v;
    for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.view === v);
    for (const s of document.querySelectorAll('[data-pane]')) s.hidden = s.dataset.pane !== v;
    if (v === 'tree' && L && fitted) fit(false);
    if (sel) $('panel').replaceChildren(top(), person(P(sel), 'h2'));
  }

  // ================= search =================
  let book = [], found = [], cur = 0;
  function index() {
    book = [...M.people.values()].map(p => {
      const evs = [...p.events, ...p.fams.flatMap(f => F(f).events)];
      const bits = [...p.notes, ...p.fams.flatMap(f => F(f).notes), ...evs.flatMap(e => [[e.label, e.value, e.place].filter(Boolean).join(', '), ...e.notes.map(n => (e.story ? e.label + '. ' : '') + n)])].filter(Boolean);
      return { p, name: norm([p.given, p.sur, p.nick, ...p.other.map(n => n.given + ' ' + n.sur)].join(' ')), bits, low: bits.map(norm) };
    });
  }
  function search(q) {
    const w = norm(q).split(/\s+/).filter(Boolean); if (!w.length || !M) return hits([]);
    const names = [], inside = [];
    for (const b of book) {
      if (w.every(x => b.name.includes(x))) { names.push({ p: b.p, r: w.every(x => (' ' + b.name).includes(' ' + x)) ? 0 : 1 }); continue; }
      const i = b.low.findIndex(t => w.every(x => t.includes(x) || b.name.includes(x)) && w.some(x => t.includes(x)));
      if (i >= 0) inside.push({ p: b.p, bit: b.bits[i], word: w.find(x => b.low[i].includes(x)) });
    }
    names.sort((a, b) => a.r - b.r || a.p.name.localeCompare(b.p.name));
    hits([...names, ...inside].slice(0, 60), true);
  }
  function hits(list, asked) {
    found = list; cur = 0; const ul = $('hits'); ul.hidden = !asked; $('q').setAttribute('aria-expanded', !!asked);
    ul.replaceChildren(...list.map((h, i) => {
      const li = el('li', '', h.p.name); li.setAttribute('role', 'option'); li.id = 'hit' + i; if (!h.bit) { const t = [h.p.years, hint(h.p)].filter(Boolean).join(', '); if (t) li.append(el('small', '', t)); }
      else { const at = norm(h.bit).indexOf(h.word), a = Math.max(0, at - 34), s = el('small', '', (a ? '…' : '') + h.bit.slice(a, at), el('mark', '', h.bit.slice(at, at + h.word.length)), h.bit.slice(at + h.word.length, at + h.word.length + 60)); li.append(s); }
      li.onpointerdown = e => { e.preventDefault(); go(i); }; return li;
    }));
    if (asked && !list.length) ul.append(el('li', 'none', 'Nothing found'));
    aim();
  }
  function aim() { [...$('hits').children].forEach((li, i) => li.setAttribute('aria-selected', i === cur && found.length > 0)); $('q').setAttribute('aria-activedescendant', found.length ? 'hit' + cur : ''); $('hits').children[cur]?.scrollIntoView({ block: 'nearest' }); }
  function go(i) { const h = found[i]; if (!h) return; $('hits').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').blur(); moved = false; pick(h.p.id, true, h.word); }
  function seek(box, word) {                              // scroll the panel to the place that was found
    const t = [...box.querySelectorAll('.text p, .facts p, h5, .facts dt')].find(e => norm(e.textContent).includes(word)); if (!t) return;
    const s = t.closest('.story') || t; box.scrollTop += s.getBoundingClientRect().top - box.getBoundingClientRect().top - 70; s.classList.add('flash');
  }

  // ================= buttons and keys =================
  $('open').onclick = $('open2').onclick = () => $('file').click();
  $('file').onchange = e => { read(e.target.files[0]); e.target.value = ''; };
  $('forget').onclick = forget;
  $('tabs').onclick = e => { const v = e.target.dataset?.view; if (v && M) show(v); };
  $('fit').onclick = () => fit(true); $('in').onclick = () => zoom(1.35, null, null, true); $('out').onclick = () => zoom(1 / 1.35, null, null, true);
  $('ways').onclick = e => { const to = e.target.dataset?.dir; if (!to || to === dir || !M) return; dir = to; store.set('dir', dir); $('busy').hidden = !!layouts[dir]; requestAnimationFrame(() => setTimeout(() => { draw(); fit(false); $('busy').hidden = true; })); };
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const theme = () => { const t = store.get('theme') || (dark.matches ? 'dark' : 'light'); document.documentElement.dataset.theme = t; $('theme').textContent = t === 'dark' ? 'Light theme' : 'Dark theme'; };
  $('theme').onclick = () => { store.set('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') || (document.documentElement.dataset.theme = 'light'); theme(); };
  dark.addEventListener('change', theme); theme();
  const q = $('q');
  q.oninput = () => search(q.value); q.onfocus = () => { if (q.value) search(q.value); }; q.onblur = () => { $('hits').hidden = true; q.setAttribute('aria-expanded', 'false'); };
  q.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) { cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; aim(); } }
    else if (e.key === 'Enter') { e.preventDefault(); go(cur); } else if (e.key === 'Escape') { q.value = ''; hits([]); q.blur(); }
  };
  addEventListener('keydown', e => {
    if (!M || e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' || e.key === '.') { e.preventDefault(); q.focus(); q.select(); }
    else if (e.key === 'Escape') { if (sel) pick(null); else if (lit) light(null); }
    else if (view === 'tree') { if (e.key === '+' || e.key === '=') zoom(1.25, null, null, true); else if (e.key === '-') zoom(.8, null, null, true); else if (e.key === '0') $('fit').click(); }
  });
  let deep = 0;
  addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { deep++; document.body.classList.add('over'); } });
  addEventListener('dragleave', () => { if (--deep <= 0) { deep = 0; document.body.classList.remove('over'); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); deep = 0; document.body.classList.remove('over'); read(e.dataTransfer?.files[0]); });
  addEventListener('resize', () => { if (L && view === 'tree' && fitted) fit(false); });

  // ================= start =================
  const own = new URLSearchParams(location.search).get('tree');     // ?tree=file.ged: a tree that lies next to this page
  if (own) fetch(own).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => load(Gedcom.decode(b), own.split('/').pop(), false)).catch(() => fail(`Could not open “${own}”. The file has to be on the same site as this page.`));
  else { const t = store.get('text'); if (t) load(t, store.get('name') || 'Family tree', false); }
  if (location.protocol === 'file:') $('example').hidden = true;     // browsers do not let a local page read the file next to it
})();
