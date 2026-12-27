/* Folktree. Copyright (C) 2026 chirpy7775. Licensed under the GNU General Public License v3.0, see LICENSE. */
/* Reads GEDCOM 5.5, 5.5.1 and 7: bytes -> text -> records -> people and families. */
'use strict';
const Gedcom = (() => {

  // ---------- encoding ----------
  // ANSEL, the standard encoding of GEDCOM 5.5 and older: accents are separate bytes placed before their letter
  const ANSEL = {
    A1: 0x141, A2: 0xD8, A3: 0x110, A4: 0xDE, A5: 0xC6, A6: 0x152, A7: 0x2B9, A8: 0xB7, A9: 0x266D, AA: 0xAE, AB: 0xB1, AC: 0x1A0, AD: 0x1AF, AE: 0x2BC,
    B0: 0x2BB, B1: 0x142, B2: 0xF8, B3: 0x111, B4: 0xFE, B5: 0xE6, B6: 0x153, B7: 0x2BA, B8: 0x131, B9: 0xA3, BA: 0xF0, BC: 0x1A1, BD: 0x1B0,
    C0: 0xB0, C1: 0x2113, C2: 0x2117, C3: 0xA9, C4: 0x266F, C5: 0xBF, C6: 0xA1, C7: 0xDF, C8: 0x20AC, CF: 0xDF,
    E0: 0x309, E1: 0x300, E2: 0x301, E3: 0x302, E4: 0x303, E5: 0x304, E6: 0x306, E7: 0x307, E8: 0x308, E9: 0x30C, EA: 0x30A, EB: 0xFE20, EC: 0xFE21, ED: 0x315,
    EE: 0x30B, EF: 0x310, F0: 0x327, F1: 0x328, F2: 0x323, F3: 0x324, F4: 0x325, F5: 0x333, F6: 0x332, F7: 0x326, F8: 0x31C, F9: 0x32E, FA: 0xFE22, FB: 0xFE23, FE: 0x313,
  };
  function ansel(b) {
    let out = '', marks = '';
    for (const c of b) {
      const u = c < 0x80 ? c : ANSEL[c.toString(16).toUpperCase()] || 0xFFFD;
      if (c >= 0xE0) { marks += String.fromCharCode(u); continue; }
      out += String.fromCharCode(u) + marks; marks = '';
    }
    return out + marks;
  }
  function decode(buf) {
    const b = new Uint8Array(buf), as = name => new TextDecoder(name).decode(b);
    if (b[0] === 0xFF && b[1] === 0xFE) return as('utf-16le');
    if (b[0] === 0xFE && b[1] === 0xFF) return as('utf-16be');
    if (b[0] === 0x30 && b[1] === 0) return as('utf-16le');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* not UTF-8, look further */ }
    const head = new TextDecoder('latin1').decode(b.subarray(0, 4000)), char = (/^\s*1\s+CHAR\s+(.+)$/im.exec(head) || [])[1] || '', lang = (/^\s*1\s+LANG\s+(.+)$/im.exec(head) || [])[1] || '';
    let high = 0, runs = 0, marks = 0, loose = 0;
    b.forEach((c, i) => {
      if (c < 0x80) return;
      const next = b[i + 1] || 0; high++;
      if (c >= 0xC0 && next >= 0xC0) runs++;
      if (c >= 0xE0) { marks++; if (!/[A-Za-z]/.test(String.fromCharCode(next)) && next < 0xE0) loose++; }
    });
    // some programs write Windows text and still call it ANSEL: then "accents" stand before spaces and line ends
    if (/ANSEL/i.test(char) && loose <= marks * .1 && runs < high * .5) return ansel(b);
    const page = /125[0-8]/.exec(char); if (page) return as('windows-' + page[0]);
    if (/MACINTOSH/i.test(char)) return as('macintosh');
    if (/russian|ukrainian|belarus|bulgarian|serbian|macedonian/i.test(lang) || runs > high * .5) return as('windows-1251');    // Cyrillic words are runs of high bytes
    if (/polish|czech|slovak|hungarian|slovene|croatian|romanian/i.test(lang)) return as('windows-1250');
    return as('windows-1252');
  }

  // ---------- lines -> tree of records ----------
  function records(text) {
    const root = { c: [] }, stack = [root];
    let last = null;
    for (const line of text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
      const m = /^\s*(\d{1,2})\s+(?:@([^@\s][^@]*)@\s+)?([A-Za-z0-9_]+)(?: (.*))?$/.exec(line);
      if (!m) { if (last && line.trim()) last.v += '\n' + line; continue; }   // a line break without CONT
      const lv = +m[1], tag = m[3].toUpperCase();
      let v = m[4] ?? '';
      const up = stack[Math.min(lv, stack.length - 1)] || root;
      if (tag === 'CONC' || tag === 'CONT') { up.v = (up.v || '') + (tag === 'CONT' ? '\n' : '') + v.replace(/@@/g, '@'); last = up; continue; }
      const n = { x: m[2] || '', t: tag, v, c: [] };
      up.c.push(n);
      stack.length = Math.min(lv, stack.length - 1) + 1;
      stack.push(n);
      last = n;
    }
    const fix = n => { if (n.v && !/^@[^@]+@$/.test(n.v)) n.v = n.v.replace(/@@/g, '@'); n.c.forEach(fix); };
    root.c.forEach(fix);
    return root.c;
  }

  // ---------- dates ----------
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function one(s) {                       // "12 JUN 2003" -> parts
    const cal = /@#D(\w+)@|^(JULIAN|GREGORIAN)\b/.exec(s);
    const t = s.replace(/@#D[^@]*@/, '').replace(/^(JULIAN|GREGORIAN)\s+/, '').trim();
    const m = /^(?:(\d{1,2})\s+)?(?:([A-Z]{3})\s+)?(\d{1,4})(?:\/(\d{2}))?\s*(B\.?C\.?E?\.?)?$/.exec(t);
    const mon = m && m[2] ? MONTHS.indexOf(m[2]) + 1 : 0;
    if (!m || (m[2] && !mon) || (m[1] && !m[2])) return null;
    return { d: +m[1] || 0, m: mon, y: +m[3] * (m[5] ? -1 : 1), dual: m[4] || '', jul: !!cal && /JULIAN/.test(cal[0]) };
  }
  const year = y => y < 0 ? `${-y} BC` : `${y}`;
  const say = p => [p.d || '', NAMES[p.m], year(p.y) + (p.dual && '/' + p.dual)].filter(Boolean).join(' ') + (p.jul ? ' (Julian)' : '');
  const key = p => p.y * 10000 + p.m * 100 + p.d;

  function date(raw) {                    // -> {text, sort, year, mark}
    const src = (raw || '').trim();
    if (!src) return null;
    const phrase = /\(([^)]*)\)\s*$/.exec(src);
    const s = src.replace(/\([^)]*\)\s*$/, '').trim().toUpperCase();
    const out = (text, p, mark) => ({ text, sort: p ? key(p) : null, year: p ? p.y : null, mark: mark || '' });
    if (!s) return out(phrase ? phrase[1] : src);
    let m, a, b;
    if ((a = one(s))) return out(say(a), a);
    if ((m = /^(ABT|EST|CAL|INT|BEF|AFT|FROM|TO)\s+(.+?)(?:\s+TO\s+(.+))?$/.exec(s)) && (a = one(m[2]))) {
      if (m[1] === 'FROM' && m[3] && (b = one(m[3]))) return out(!a.m && !b.m ? `${year(a.y)}\u2013${year(b.y)}` : `from ${say(a)} to ${say(b)}`, a);
      const w = { ABT: 'about', EST: 'about', CAL: 'about', INT: '', BEF: 'before', AFT: 'after', FROM: 'from', TO: 'until' }[m[1]];
      return out(`${w} ${say(a)}`.trim(), a, { ABT: 'c. ', EST: 'c. ', CAL: 'c. ', BEF: 'before ', AFT: 'after ' }[m[1]]);
    }
    if ((m = /^BET\s+(.+?)\s+AND\s+(.+)$/.exec(s)) && (a = one(m[1])) && (b = one(m[2])))
      return out(!a.m && !b.m ? (b.y - a.y === 1 ? `${year(a.y)} or ${year(b.y)}` : `${year(a.y)}\u2013${year(b.y)}`) : `between ${say(a)} and ${say(b)}`, a, 'c. ');
    const y = /\b(\d{4})\b/.exec(s);      // not a standard date: shown as it is
    return out(src, y ? { y: +y[1], m: 0, d: 0 } : null);
  }
  function years(b, d, dead) {            // "1945-2023", "b. 1969", "d. 2003"
    const y = e => e && e.date && e.date.year != null ? e.date.mark + year(e.date.year) : '', B = y(b), D = y(d);
    if (B && D) return `${B}\u2013${D}`;
    if (B) return dead ? `${B}\u2013?` : `b. ${B}`;
    return D ? `d. ${D}` : '';
  }

  // ---------- people and families ----------
  const LABEL = {
    BIRT: 'Birth', CHR: 'Christening', BAPM: 'Baptism', DEAT: 'Death', BURI: 'Burial', CREM: 'Cremation', ADOP: 'Adoption',
    OCCU: 'Occupation', EDUC: 'Education', GRAD: 'Graduation', RESI: 'Residence', EMIG: 'Emigration', IMMI: 'Immigration', NATU: 'Naturalization',
    CENS: 'Census', RELI: 'Religion', NATI: 'Nationality', TITL: 'Title', RETI: 'Retirement', WILL: 'Will', PROB: 'Probate',
    DSCR: 'Appearance', PROP: 'Property', CAST: 'Caste', ORDN: 'Ordination', CONF: 'Confirmation', FCOM: 'First communion',
    BARM: 'Bar mitzvah', BASM: 'Bat mitzvah', BLES: 'Blessing', CHRA: 'Adult christening', NCHI: 'Children', NMR: 'Marriages', _MILT: 'Military service',
    EVEN: 'Event', FACT: 'Fact',
    MARR: 'Marriage', DIV: 'Divorce', DIVF: 'Divorce filed', ENGA: 'Engagement', ANUL: 'Annulment', MARB: 'Banns',
    MARC: 'Marriage contract', MARL: 'Marriage licence', MARS: 'Marriage settlement',
  };
  const kid = (n, t) => n.c.find(k => k.t === t);
  const val = (n, t) => { const k = kid(n, t); return k ? k.v.trim() : ''; };
  const ptr = v => { const m = /^@([^@]+)@$/.exec((v || '').trim()); return m && m[1] !== 'VOID' ? m[1] : ''; };

  function build(text) {
    const recs = records(text.normalize('NFC')), by = new Map(), head = recs.find(r => r.t === 'HEAD');
    if (!head && !recs.some(r => r.t === 'INDI')) throw new Error('This does not look like a GEDCOM file: there is no HEAD record and there are no people in it.');
    for (const r of recs) if (r.x) by.set(r.x, r);
    const people = new Map(), fams = new Map(), sources = new Map();

    const noteText = n => { const p = ptr(n.v); return (p ? (by.get(p)?.v || '') : n.v).trim(); };
    const notes = n => n.c.filter(k => k.t === 'NOTE' || k.t === 'SNOTE').map(noteText).filter(Boolean);
    const cites = n => n.c.filter(k => k.t === 'SOUR').map(k => {
      const id = ptr(k.v), r = id && by.get(id);
      const title = r ? (val(r, 'TITL') || val(r, 'ABBR') || id) : k.v.trim();
      if (!title) return null;
      const s = { key: id || title, title: title.replace(/\s+/g, ' '), author: r ? val(r, 'AUTH') : '', page: val(k, 'PAGE'), text: [...k.c.filter(q => q.t === 'TEXT'), ...k.c.filter(q => q.t === 'DATA').flatMap(q => q.c.filter(z => z.t === 'TEXT'))].map(q => q.v).join('\n') };
      if (!sources.has(s.key)) sources.set(s.key, s);
      return s;
    }).filter(Boolean);
    const event = n => {
      const type = val(n, 'TYPE'), free = n.t === 'EVEN' || n.t === 'FACT', v = n.v.trim() === 'Y' ? '' : n.v.trim();
      const e = {
        tag: n.t, label: free ? (type || LABEL[n.t]) : LABEL[n.t], value: [v, free ? '' : type].filter(Boolean).join(' · '),
        date: date(val(n, 'DATE')), place: val(n, 'PLAC') || val(n, 'ADDR').replace(/\n/g, ', '), cause: val(n, 'CAUS'), age: val(n, 'AGE'),
        org: val(n, 'AGNC'), notes: notes(n), src: cites(n),
      };
      // a story: an event with a title and a text but no date
      e.story = free && !!type && e.notes.length > 0 && !e.date;
      return e;
    };
    const events = n => n.c.filter(k => LABEL[k.t]).map(event);

    for (const r of recs) if (r.t === 'INDI' && r.x) {
      const names = r.c.filter(k => k.t === 'NAME').map(k => {
        const m = /^([^/]*)(?:\/([^/]*)\/?)?(.*)$/.exec(k.v);
        const sp = s => (s || '').replace(/\s+/g, ' ').trim();
        return { given: sp(val(k, 'GIVN') || m[1]), sur: sp(val(k, 'SURN') || m[2]), nick: sp(val(k, 'NICK')), sfx: sp(val(k, 'NSFX') || m[3]), type: val(k, 'TYPE').toLowerCase(), marn: sp(val(k, '_MARNM')), src: cites(k) };
      });
      const n = names[0] || { given: '', sur: '', nick: '', src: [] };
      const ev = events(r), first = t => ev.find(e => e.tag === t);
      const p = {
        id: r.x, given: n.given, sur: n.sur, nick: n.nick, sfx: n.sfx || '', sex: val(r, 'SEX')[0] || 'U',
        other: [...(n.marn ? [{ given: '', sur: n.marn, type: 'married' }] : []), ...names.slice(1)],
        birth: first('BIRT') || first('CHR') || first('BAPM'), death: first('DEAT') || first('BURI'),
        events: ev, notes: notes(r), src: [...cites(r), ...n.src], famc: [], fams: [],
      };
      p.dead = !!p.death;
      p.name = [p.given, p.sur, p.sfx].filter(Boolean).join(' ') || 'Unknown name';
      p.years = years(p.birth, p.death, p.dead);
      people.set(r.x, p);
    }
    for (const r of recs) if (r.t === 'FAM' && r.x) {
      const ids = t => r.c.filter(k => k.t === t).map(k => ptr(k.v)).filter(i => people.has(i));
      fams.set(r.x, { id: r.x, par: [...new Set([...ids('HUSB'), ...ids('WIFE')])], ch: [...new Set(ids('CHIL'))], events: events(r), notes: notes(r), src: cites(r) });
    }
    // links recorded only on the person
    for (const r of recs) if (r.t === 'INDI' && r.x) for (const k of r.c) {
      const f = (k.t === 'FAMS' || k.t === 'FAMC') && fams.get(ptr(k.v));
      if (!f) continue;
      const list = k.t === 'FAMS' ? f.par : f.ch;
      if (!list.includes(r.x) && !(k.t === 'FAMS' && list.length >= 2)) list.push(r.x);
    }
    for (const f of fams.values()) {
      f.ch = f.ch.filter(c => !f.par.includes(c));
      f.par.forEach(i => people.get(i).fams.push(f.id));
      f.ch.forEach(i => people.get(i).famc.push(f.id));
      f.year = (f.events.find(e => e.tag === 'MARR')?.date || {}).year ?? null;
      f.divorced = f.events.some(e => e.tag === 'DIV');
      for (const p of f.par) for (const e of f.events) e.fam = f.id;
      const by = i => { const b = people.get(i).birth; return b && b.date && b.date.sort != null ? b.date.sort : null; };
      if (f.ch.every(i => by(i) != null)) f.ch.sort((a, b) => by(a) - by(b));     // otherwise the order of the file
    }
    if (!people.size) throw new Error('There are no people in this file.');
    return { people, fams, sources, version: head ? val(kid(head, 'GEDC') || { c: [] }, 'VERS') : '', title: head ? val(head, 'FILE').replace(/\.ged$/i, '') : '' };
  }

  return { decode, build, date };
})();
