// Kernlogik ohne DOM: Zutaten erkennen, Mengen umrechnen, Text aufteilen, Rezepte abgleichen.
// Läuft im Browser (window.Core) und in Node (module.exports) für Tests.
(function (root) {
  'use strict';
  const CATALOG = root.CATALOG, BASICS = root.BASICS, BASIC_TERMS = root.BASIC_TERMS;

  // ---------- Katalog-Index ----------
  const ITEMS = [];          // {name, cat}
  const BY_NAME = new Map(); // name -> {name, cat}
  const TERMS = [];          // {term, name, basic}
  for (const [cat, list] of Object.entries(CATALOG)) {
    for (const entry of list) {
      const [name, syn] = entry.split('|');
      const item = { name, cat };
      ITEMS.push(item); BY_NAME.set(name, item);
      const terms = new Set([name.toLowerCase(), ...(syn ? syn.split(',').map((s) => s.trim().toLowerCase()) : [])]);
      for (const t of terms) if (t) TERMS.push({ term: t, name, basic: false });
    }
  }
  for (const b of BASICS) for (const t of BASIC_TERMS[b]) TERMS.push({ term: t, name: b, basic: true });
  TERMS.sort((a, b) => b.term.length - a.term.length);

  const SPICE_CAT = 'Kräuter & Gewürze';
  const MEAT_CAT = 'Fleisch & Fisch';
  const ANIMAL = new Set(['Eier', 'Milch', 'Butter', 'Sahne', 'Schmand', 'Joghurt', 'Quark', 'Frischkäse', 'Mascarpone', 'Käse', 'Parmesan', 'Mozzarella', 'Feta', 'Halloumi', 'Schmelzkäse', 'Honig', 'Gelatine', 'Schmalz']);

  const LETTER = 'a-zäöüß';
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const TERM_RE = new Map();
  function termIn(text, term) {
    // Kurze Begriffe (ei, öl, ...) nur als ganzes Wort; längere auch als Wortteil (Hähnchenbrustfilet).
    if (term.length > 4) return text.includes(term);
    let re = TERM_RE.get(term);
    if (!re) { re = new RegExp(`(^|[^${LETTER}])${reEsc(term)}(n|en|s)?($|[^${LETTER}])`); TERM_RE.set(term, re); }
    return re.test(text);
  }

  // ---------- Mengen ----------
  const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
  const UNITS = ['kg', 'g', 'mg', 'ml', 'cl', 'dl', 'l', 'Liter', 'EL', 'TL', 'Msp.', 'Msp', 'Prisen', 'Prise', 'Päckchen', 'Pck.', 'Pck', 'Packungen', 'Packung', 'Dosen', 'Dose', 'Gläser', 'Glas', 'Bund', 'Stück', 'Stk.', 'Stk', 'Zehen', 'Zehe', 'Scheiben', 'Scheibe', 'Becher', 'Tassen', 'Tasse', 'cm', 'Handvoll', 'Zweige', 'Zweig', 'Blätter', 'Blatt', 'Stangen', 'Stange', 'Köpfe', 'Kopf', 'Knollen', 'Knolle', 'Würfel', 'Schuss', 'Spritzer', 'Tropfen', 'Beutel', 'Kugeln', 'Kugel', 'Rollen', 'Rolle', 'Tafeln', 'Tafel', 'Platten', 'Netz'];
  const NUM = String.raw`(?:\d+[.,]\d+|\d+\s*\/\s*\d+|\d+\s*[½¼¾⅓⅔⅛]|\d+\s+\d\/\d|\d+|[½¼¾⅓⅔⅛])`;
  const QTY_RE = new RegExp(String.raw`^(?:ca\.?\s*|etwa\s+)?(${NUM})(?:\s*[-–]\s*(${NUM}))?\s*`);
  const UNIT_RE = new RegExp(String.raw`^(${UNITS.map(reEsc).join('|')})(?=$|[\s.,)])\.?\s*`, 'i');

  function numVal(s) {
    s = s.trim();
    let m;
    if (FRAC[s] != null) return FRAC[s];
    if ((m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/))) return +m[1] + FRAC[m[2]];
    if ((m = s.match(/^(\d+)\s+(\d)\/(\d)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return m[1] / m[2];
    return parseFloat(s.replace(',', '.'));
  }

  function parseLine(raw) {
    let line = String(raw).replace(/\s+/g, ' ').trim();
    const optional = /\b(optional|nach belieben|nach geschmack|zum garnieren|zum bestreuen|zum servieren|evtl\.?|eventuell)\b/i.test(line);
    let qty = null, qty2 = null, unit = '';
    const q = line.match(QTY_RE);
    if (q) { qty = numVal(q[1]); qty2 = q[2] ? numVal(q[2]) : null; line = line.slice(q[0].length); }
    const u = line.match(UNIT_RE);
    if (u) { unit = UNITS.find((x) => x.toLowerCase() === u[1].toLowerCase()) || u[1]; line = line.slice(u[0].length); }
    return { qty, qty2, unit, name: line.trim(), optional, raw: String(raw).trim() };
  }

  function fmtNum(n, unit) {
    if (n == null || isNaN(n)) return '';
    const fine = /^(g|ml|mg|cl|dl)$/i.test(unit);
    if (fine) {
      if (n >= 100) n = Math.round(n / 10) * 10; else if (n >= 20) n = Math.round(n / 5) * 5; else n = Math.round(n);
      return String(n);
    }
    const whole = Math.floor(n + 1e-9), rest = n - whole;
    const fr = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
    let best = fr[0];
    for (const f of fr) if (Math.abs(rest - f[0]) < Math.abs(rest - best[0])) best = f;
    if (Math.abs(rest - best[0]) > 0.09 && n < 10) return String(Math.round(n * 10) / 10).replace('.', ',');
    const w = best[0] === 1 ? whole + 1 : whole;
    if (!best[1]) return String(w);
    return w ? `${w} ${best[1]}` : best[1];
  }

  // Zeile mit Faktor umrechnen. Zeilen ohne Menge bleiben unverändert.
  const PLURAL = { Prise: 'Prisen', Dose: 'Dosen', Zehe: 'Zehen', Scheibe: 'Scheiben', Packung: 'Packungen', Tasse: 'Tassen', Stange: 'Stangen', Knolle: 'Knollen', Kugel: 'Kugeln', Rolle: 'Rollen', Tafel: 'Tafeln', Zweig: 'Zweige', Kopf: 'Köpfe', Glas: 'Gläser', Blatt: 'Blätter' };
  const SINGULAR = Object.fromEntries(Object.entries(PLURAL).map(([a, b]) => [b, a]));
  function scaleLine(raw, factor) {
    const p = parseLine(raw);
    if (p.qty == null || factor === 1) return p.raw;
    let q = p.qty * factor, q2 = p.qty2 != null ? p.qty2 * factor : null, unit = p.unit, name = p.name;
    if ((unit === 'g' || unit === 'ml') && q >= 1000 && (q2 == null || q2 >= 1000)) {
      q /= 1000; if (q2 != null) q2 /= 1000; unit = unit === 'g' ? 'kg' : 'l';
    }
    const big = (q2 ?? q) > 1;
    if (big && PLURAL[unit]) unit = PLURAL[unit];
    if (!big && SINGULAR[unit]) unit = SINGULAR[unit];
    if (!unit && big && /^Ei\b/.test(name)) name = name.replace(/^Ei\b/, 'Eier');
    if (!unit && !big && /^Eier\b/.test(name)) name = name.replace(/^Eier\b/, 'Ei');
    const a = fmtNum(q, unit);
    const b = q2 != null ? '–' + fmtNum(q2, unit) : '';
    return [a + b, unit, name].filter(Boolean).join(' ');
  }

  // ---------- Zutat erkennen ----------
  const RESOLVE_CACHE = new Map();
  function resolve(raw) {
    if (RESOLVE_CACHE.has(raw)) return RESOLVE_CACHE.get(raw);
    const p = parseLine(raw);
    // Zusätze nach Komma/Klammer ignorieren ("Zwiebel, fein gehackt").
    let text = p.name.toLowerCase().replace(/\(.*?\)/g, ' ');
    const main = text.split(/,| zum | für /)[0];
    let hit = null;
    for (const t of TERMS) if (termIn(main, t.term)) { hit = t; break; }
    if (!hit) for (const t of TERMS) if (termIn(text, t.term)) { hit = t; break; }
    let res;
    if (hit) {
      const item = BY_NAME.get(hit.name);
      res = { key: hit.name, basic: hit.basic, cat: item ? item.cat : null, known: true };
    } else {
      const clean = p.name.replace(/\(.*?\)/g, '').split(',')[0].trim();
      res = { key: clean ? clean[0].toUpperCase() + clean.slice(1) : p.raw, basic: false, cat: null, known: false };
      res = userResolve(res) || res;
    }
    res.optional = p.optional || !!res.ignored;
    res.spice = res.cat === SPICE_CAT;
    RESOLVE_CACHE.set(raw, res);
    return res;
  }

  // ---------- Eigene Zuordnungen des Nutzers ----------
  // Nicht erkannte Zutaten kann der Nutzer einer vorhandenen Zutat zuordnen („Hähnchenschenkel“ → „Hähnchen“)
  // oder als eigene Zutat mit Kategorie anlegen. Gilt nur für Zutaten, die der Katalog nicht kennt.
  const ALIAS = new Map();    // kleingeschriebener Name -> Zielname
  const MY_ITEMS = new Map(); // eigener Zutatenname -> Kategorie
  const IGNORE = '-';          // Zuordnung „für die Suche ignorieren“
  const lowKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function target(name) {
    if (BY_NAME.has(name)) return { key: name, basic: false, cat: BY_NAME.get(name).cat, known: true };
    if (BASICS.includes(name)) return { key: name, basic: true, cat: null, known: true };
    if (MY_ITEMS.has(name)) return { key: name, basic: false, cat: MY_ITEMS.get(name), known: true, mine: true };
    return null;
  }
  function userResolve(res) {
    const k = lowKey(res.key);
    if (ALIAS.get(k) === IGNORE) return { key: res.key, basic: false, cat: null, known: true, alias: true, ignored: true };
    if (ALIAS.has(k)) { const t = target(ALIAS.get(k)); if (t) return Object.assign(t, { alias: true }); }
    for (const name of MY_ITEMS.keys()) if (lowKey(name) === k) return target(name);
    return null;
  }
  // Vom App-Zustand gesetzt; leert den Zwischenspeicher, damit alle Rezepte neu ausgewertet werden.
  function setUser(aliases, items) {
    ALIAS.clear(); MY_ITEMS.clear();
    for (const [k, v] of Object.entries(items || {})) if (k && v && v.cat) MY_ITEMS.set(k, v.cat);
    for (const [k, v] of Object.entries(aliases || {})) if (k && v) ALIAS.set(lowKey(k), String(v));
    RESOLVE_CACHE.clear();
  }
  // Wie hieße die Zutat ohne Zuordnung? (für die Anzeige „nicht erkannt“ und das Aufheben)
  function rawKey(line) {
    const p = parseLine(line);
    const clean = p.name.replace(/\(.*?\)/g, '').split(',')[0].trim();
    return clean ? clean[0].toUpperCase() + clean.slice(1) : p.raw;
  }

  // ---------- Rezept-Abgleich ----------
  // Zwischenüberschrift in der Zutatenliste, z. B. „Für die Sauce:“ (Doppelpunkt am Ende, keine Mengen).
  const isHead = (line) => /^[^\d½¼¾⅓⅔]{2,60}:\s*$/.test(String(line || '').trim());

  function match(recipe, pantry) {
    const items = recipe.ings.map((line) => {
      if (isHead(line)) return { line, key: line, head: true, have: true, basic: true };
      const r = resolve(line);
      const have = r.basic || pantry.has(r.key);
      return { line, key: r.key, have, basic: r.basic, spice: r.spice, optional: r.optional };
    });
    const core = items.filter((i) => !i.basic && !i.spice && !i.optional);
    const missing = core.filter((i) => !i.have);
    const used = core.filter((i) => i.have).length;
    return { recipe, items, missing, used, total: core.length };
  }

  function dietOf(recipe) {
    let veg = true, vegan = true;
    for (const line of recipe.ings) {
      if (isHead(line)) continue;
      const r = resolve(line);
      if (r.cat === MEAT_CAT || (/fisch-?s(au|o)(c|ß|ss)e|austerns|gelatine/i.test(line) && !/vegan|vegetar/i.test(line))) { veg = false; vegan = false; }
      if (ANIMAL.has(r.key)) vegan = false;
    }
    return { veg, vegan };
  }

  // ---------- Eingefügten Text aufteilen ----------
  const ING_HEAD = /^(zutaten|zutatenliste|einkaufsliste|du brauchst|ihr braucht|was du brauchst|ingredients)\b/i;
  const STEP_HEAD = /^(zubereitung|zubereitungsschritte|so geht'?s|so wird'?s gemacht|und so geht'?s|anleitung|arbeitsschritte|schritt für schritt|instructions|method|directions)\b/i;
  const SUB_HEAD = /^(für (den|die|das)\b.*|.*:\s*)$/i;
  const JUNK = /^(anzeige|werbung|rezept drucken|drucken|teilen|merken|speichern|bewertung|bewerten|kommentare?|pin|jetzt .*|zum rezept|\d+\s*kommentare?|★+.*|☆+.*|\d+[.,]?\d*\s*\/\s*5.*|zutaten für.*|einkaufsliste.*hinzufügen|nährwerte.*|kcal.*|\d+\s*kcal.*|portionen?|personen?|schwierigkeit.*|ganz einfach|einfach|normal|pfiffig|-|\+)$/i;

  function parseRecipeText(text) {
    let lines = String(text).replace(/\r/g, '').replace(/\t+/g, ' ').split('\n')
      .map((l) => l.replace(/^[\s•·▪●◦○■□☐☑✓✔\-–*>]+/, '').replace(/\s+/g, ' ').trim());

    // Portionen und Zeit aus den Metadaten lesen.
    const all = lines.join('\n');
    let serv = null, time = null, m;
    if ((m = all.match(/(?:für\s*)?(\d{1,2})\s*(?:portionen|personen|pers\.)/i)) || (m = all.match(/portionen?:?\s*\n?\s*(\d{1,2})\b/i))) serv = +m[1];
    const timeRe = (label) => new RegExp(`(?:${label})[^\\d\\n]{0,12}(?:(\\d+)\\s*(?:std|stunden?|h)\\.?\\s*)?(?:(\\d+)\\s*min)?`, 'i');
    for (const label of ['gesamtzeit', 'zubereitungszeit|zeit|dauer', 'arbeitszeit']) {
      if ((m = all.match(timeRe(label))) && (m[1] || m[2])) { time = (+m[1] || 0) * 60 + (+m[2] || 0); break; }
    }
    if (!time) for (const l of lines) if (l.length < 40 && !/[.!]$/.test(l) && (m = l.match(/(\d{1,3})\s*(?:min\.?|minuten)\b/i))) { time = +m[1]; break; }

    lines = lines.filter((l) => l && !JUNK.test(l));

    // "200 g" und "Mehl" in zwei Zeilen (Tabellen von Webseiten) zusammenführen.
    const merged = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const p = parseLine(l);
      if (p.qty != null && !p.name && i + 1 < lines.length && parseLine(lines[i + 1]).qty == null && lines[i + 1].length < 50) {
        merged.push(l + ' ' + lines[++i]);
      } else merged.push(l);
    }
    lines = merged;

    const ingIdx = lines.findIndex((l) => ING_HEAD.test(l));
    const stepIdx = lines.findIndex((l, i) => i > ingIdx && STEP_HEAD.test(l));
    const isMeta = (l) => /^\d+$|^(vegetarisch|vegan|einfach|schnell|simpel|normal)$/i.test(l) || (l.length < 45 && !/[.!]$/.test(l) && /\d+\s*(min|minuten|std|stunden|portion|personen|pers\.|kcal)/i.test(l));
    const looksIng = (l) => {
      if (l.length > 60 || /[.!?]$/.test(l) && l.split(' ').length > 5) return false;
      const p = parseLine(l);
      if (p.qty != null && p.name) return true;
      return l.split(' ').length <= 5 && resolve(l).known;
    };

    let title = '', ings = [], stepLines = [];
    if (ingIdx >= 0) {
      title = lines.slice(0, ingIdx).filter((l) => l.length >= 2 && l.length <= 80 && !isMeta(l)).slice(0, 2).join(' ');
      const end = stepIdx > ingIdx ? stepIdx : lines.length;
      const block = lines.slice(ingIdx + 1, end);
      if (stepIdx > ingIdx) { ings = block; stepLines = lines.slice(stepIdx + 1); }
      else {
        // Ohne Überschrift für die Zubereitung: Zutaten laufen, solange Zeilen wie Zutaten aussehen.
        let k = 0;
        while (k < block.length && (looksIng(block[k]) || SUB_HEAD.test(block[k]) && block[k].length < 40)) k++;
        ings = block.slice(0, k); stepLines = block.slice(k);
      }
    } else {
      const first = lines.findIndex((l) => !isMeta(l));
      title = first >= 0 && parseLine(lines[first]).qty == null && lines[first].length <= 80 ? lines[first] : '';
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l === title || isMeta(l) || STEP_HEAD.test(l)) continue;
        (stepLines.length === 0 && looksIng(l) ? ings : stepLines).push(l);
      }
    }
    ings = ings.map((l) => l.replace(/\((n|s|e|en|er)\)/g, '').replace(/\s+/g, ' ').trim()).filter((l) => !(SUB_HEAD.test(l) && l.length < 40 && parseLine(l).qty == null) && !isMeta(l) && !ING_HEAD.test(l));
    title = title.replace(/\s*[-–|]\s*(rezept|chefkoch|.*\.(de|com)).*$/i, '').trim();

    // Zubereitung: umgebrochene Zeilen zu Sätzen zusammenfügen, nummerierte Schritte trennen.
    const steps = [];
    let forceNew = true;
    for (const raw of stepLines) {
      // Reine Schritt-Marker ("Schritt 2", "2", "2.") beginnen einen neuen Schritt.
      if (/^(schritt\s*)?\d{1,2}\s*[.):]?$/i.test(raw)) { forceNew = true; continue; }
      if (isMeta(raw) && raw.length < 25) continue;
      const marked = /^(schritt\s*)?\d{1,2}\s*[.):]\s+\S/i.test(raw);
      const l = raw.replace(/^(schritt\s*)?\d{1,2}\s*[.):]\s+/i, '').trim();
      const last = steps[steps.length - 1];
      if (forceNew || marked || !last) steps.push(l);
      else if (/[.!?]$/.test(last) && /^[A-ZÄÖÜ]/.test(l) && last.length > 140) steps.push(l);
      else steps[steps.length - 1] = (last + ' ' + l).replace(/([a-zäöüß])- ([a-zäöüß])/g, '$1$2');
      forceNew = false;
    }
    return { title, serv, time, ings, steps: steps.filter(Boolean) };
  }


  // ---------- Mengen zusammenrechnen (Wochen-Einkaufsliste) ----------
  const TO_BASE = { kg: ['g', 1000], g: ['g', 1], mg: ['g', 0.001], l: ['ml', 1000], Liter: ['ml', 1000], cl: ['ml', 10], dl: ['ml', 100], ml: ['ml', 1] };
  // parts: [{line, factor}] -> ["600 g", "2 Dosen"]
  const DISCRETE = new Set(['Prise', 'Msp.', 'Msp', 'Päckchen', 'Pck.', 'Pck', 'Packung', 'Dose', 'Glas', 'Bund', 'Stück', 'Zehe', 'Becher', 'Kopf', 'Knolle', 'Stange', 'Tafel', 'Rolle', 'Kugel', 'Beutel', 'Netz', 'Würfel', 'Platten', 'Scheibe']);
  function sumAmounts(parts, key) {
    const bucket = new Map(); let loose = 0;
    for (const { line, factor } of parts) {
      const p = parseLine(line);
      if (p.qty == null) { loose++; continue; }
      const q = (p.qty2 != null ? (p.qty + p.qty2) / 2 : p.qty) * (factor || 1);
      let unit = p.unit || '', mult = 1;
      if (TO_BASE[unit]) [unit, mult] = TO_BASE[unit];
      else if (SINGULAR[unit]) unit = SINGULAR[unit];
      if (unit === 'Stk.' || unit === 'Stk') unit = 'Stück';
      // Ohne Einheit: nach Namen trennen, wenn er mehr sagt als der Schlüssel ("Knoblauchzehen").
      let label = '';
      if (!unit) {
        const n = p.name.split(/[,(]/)[0].trim();
        const stem = (w) => w.toLowerCase().replace(/(en|n|s|e)$/, '');
        if (/zehen?$/i.test(n)) unit = 'Zehe';
        else if (key && stem(n) !== stem(String(key)) && !/^eie?r?$/i.test(n)) label = n;
      }
      const k = unit + '|' + label;
      bucket.set(k, (bucket.get(k) || 0) + q * mult);
    }
    const out = [];
    for (const [k, q] of bucket) {
      let [unit, label] = k.split('|'); let n = q;
      if (unit === 'g' && n >= 1000) { n /= 1000; unit = 'kg'; }
      if (unit === 'ml' && n >= 1000) { n /= 1000; unit = 'l'; }
      // Zählbares beim Einkaufen aufrunden (keine "½ Dose").
      if (DISCRETE.has(unit) && n % 1) n = Math.ceil(n - 0.05) || 1;
      if (n > 1 && PLURAL[unit]) unit = PLURAL[unit];
      if (!unit && !label) { out.push(fmtNum(Math.ceil(n - 0.05) || n, '')); continue; }
      out.push([fmtNum(n, unit), unit, label].filter(Boolean).join(' '));
    }
    if (loose && !out.length) return [];
    return out;
  }

  // ---------- Zeitangaben in Schritten finden (Timer) ----------
  const WORD_NUM = { eine: 1, einen: 1, einer: 1, ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, zehn: 10, zwanzig: 20, dreißig: 30 };
  const DUR_RE = /(\d+(?:[,.]\d+)?|eine[nr]?|ein|zwei|drei|vier|fünf|zehn|zwanzig|dreißig)\s*(?:(?:-|–|bis)\s*(\d+(?:[,.]\d+)?)\s*)?(stunden?|std\.?|minuten?|min\.?|sekunden?|sek\.?)(?![a-zäöüß])/gi;
  function fmtDur(sec) {
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (sec < 60) return sec + ' Sek';
    if (!h) return m + ' Min';
    return m ? `${h} Std ${m} Min` : `${h} Std`;
  }
  function findDurations(text) {
    const out = []; const seen = new Set(); let m;
    DUR_RE.lastIndex = 0;
    while ((m = DUR_RE.exec(String(text)))) {
      const a = m[1].toLowerCase();
      let n = WORD_NUM[a] ?? parseFloat(a.replace(',', '.'));
      if (!n || isNaN(n)) continue;
      // "eine halbe Stunde" wird nicht erkannt (kommt in den Rezepten nicht vor) – Zahlen reichen.
      const u = m[3].toLowerCase();
      const mult = u.startsWith('st') ? 3600 : u.startsWith('s') ? 1 : 60;
      const sec = Math.round(n * mult);
      if (sec < 30 || sec > 12 * 3600 || seen.has(sec)) continue;
      seen.add(sec);
      out.push({ sec, label: fmtDur(sec) });
    }
    return out;
  }

  const Core = { ITEMS, BY_NAME, SPICE_CAT, setUser, rawKey, lowKey, myItems: MY_ITEMS, BASICS, isHead, parseLine, scaleLine, fmtNum, resolve, match, dietOf, parseRecipeText, sumAmounts, findDurations, fmtDur };
  root.Core = Core;
  if (typeof module !== 'undefined') module.exports = Core;
})(typeof window !== 'undefined' ? window : globalThis);
