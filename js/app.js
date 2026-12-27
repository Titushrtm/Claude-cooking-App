(() => {
  'use strict';

  // =====================================================================
  // Hilfsfunktionen
  // =====================================================================
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls = '') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFC').trim();
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const slug = (s) => norm(s).replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Datum
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const fmtDay = (d) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  function relDay(ms) {
    const a = new Date(ms); a.setHours(0, 0, 0, 0);
    const d = Math.round((today0() - a) / 864e5);
    if (d <= 0) return 'heute';
    if (d === 1) return 'gestern';
    if (d < 7) return `vor ${d} Tagen`;
    if (d < 14) return 'vor einer Woche';
    if (d < 60) return `vor ${Math.floor(d / 7)} Wochen`;
    const m = Math.round(d / 30);
    return m < 12 ? `vor ${m} Monaten` : 'vor über einem Jahr';
  }
  const stars = (n) => n ? '★'.repeat(n) : '';

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2400);
  }

  // =====================================================================
  // Speicher: Zustand in localStorage, Fotos in IndexedDB
  // =====================================================================
  const KEY = 'wkich.v2';
  let pantry, own, fav, shop, shopFreq, soon, plan, planServ, hist, folded, timers, edits, cats, aliases, myIngs;
  function load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
    d = d || {};
    pantry = new Set(d.pantry || []);
    own = Array.isArray(d.own) ? d.own : [];
    fav = new Set(d.fav || []);
    shop = Array.isArray(d.shop) ? d.shop : [];
    shopFreq = d.shopFreq && typeof d.shopFreq === 'object' ? d.shopFreq : {}; // Artikel -> wie oft eingetragen
    soon = new Set(d.soon || []);                        // Zutaten, die bald weg müssen
    plan = Array.isArray(d.plan) ? d.plan : [];          // {id, date: 'JJJJ-MM-TT', rid}
    planServ = +d.planServ || 2;
    hist = d.hist && typeof d.hist === 'object' ? d.hist : {}; // rid -> {log: [ms], rating, note}
    folded = { p: new Set((d.folded || {}).p || []), r: new Set((d.folded || {}).r || []) };
    timers = Array.isArray(d.timers) ? d.timers : [];    // {id, label, end, total, fired}
    edits = d.edits && typeof d.edits === 'object' ? d.edits : {}; // alt (bis 3.11): Änderungen an eingebauten Rezepten
    cats = Array.isArray(d.cats) ? d.cats.filter((c) => c && c.id && c.name) : []; // eigene Kategorien {id, name}, in Reihenfolge
    aliases = d.aliases && typeof d.aliases === 'object' ? d.aliases : {}; // nicht erkannte Zutat (klein) -> Zielzutat
    myIngs = d.myIngs && typeof d.myIngs === 'object' ? d.myIngs : {};    // eigene Zutat -> {cat}
    Core.setUser(aliases, myIngs);
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 2, pantry: [...pantry], own, fav: [...fav], shop, shopFreq, soon: [...soon], plan, planServ, hist,
        folded: { p: [...folded.p], r: [...folded.r] }, timers, edits, cats, aliases, myIngs
      }));
    } catch (e) { toast('Speichern fehlgeschlagen – Speicher voll?'); }
    if (window.Sync) Sync.changed();
  }

  const idb = new Promise((resolve) => {
    try {
      const req = indexedDB.open('wkich', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('photos');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  async function photoOp(mode, fn) {
    const db = await idb; if (!db) return null;
    return new Promise((res) => {
      const tx = db.transaction('photos', mode); const r = fn(tx.objectStore('photos'));
      tx.oncomplete = () => res(r && r.result); tx.onerror = () => res(null);
    });
  }
  // „raw“: ohne Meldung an den Sync (für Fotos, die vom anderen Gerät kommen)
  const rawPhotoPut = (id, blob) => { photoUrls.delete(id); return photoOp('readwrite', (s) => s.put(blob, id)); };
  const rawPhotoDel = (id) => { photoUrls.delete(id); return photoOp('readwrite', (s) => s.delete(id)); };
  const photoPut = (id, blob) => rawPhotoPut(id, blob).then((r) => { if (window.Sync) Sync.photoChanged(id); return r; });
  const photoDel = (id) => rawPhotoDel(id).then((r) => { if (window.Sync) Sync.photoChanged(id); return r; });
  const photoGet = (id) => photoOp('readonly', (s) => s.get(id));
  const photoIds = () => photoOp('readonly', (s) => s.getAllKeys()).then((k) => (k || []).map(String));
  const photoUrls = new Map();
  async function photoUrl(id) {
    if (photoUrls.has(id)) return photoUrls.get(id);
    const b = await photoGet(id); if (!b) return null;
    const u = URL.createObjectURL(b); photoUrls.set(id, u); return u;
  }
  function dataUrlToBlob(d) {
    const [h, b64] = d.split(','); const mime = (h.match(/:(.*?);/) || [])[1] || 'image/jpeg';
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

  // Fotos verkleinern (spart Speicher, lädt schneller).
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
      const max = 1200, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    } finally { URL.revokeObjectURL(url); }
  }

  // Version 3.11: Die mitgelieferte Sammlung (IDs „c-…“) wurde entfernt.
  // Bearbeitete Sammlungsrezepte werden zu eigenen Rezepten (feste ID „u-c-…“, damit verbundene Geräte
  // dasselbe Rezept erzeugen), alle übrigen Verweise auf „c-…“ werden gelöscht. Läuft bei jedem Start
  // und nach Sync – „c-…“-Rezepte kann es nie mehr geben, das Aufräumen ist also immer sicher.
  function dropOldCollection() {
    let changed = false;
    const moved = {};
    for (const [id, e] of Object.entries(edits)) {
      if (!id.startsWith('c-')) continue;
      const nid = 'u-' + id;
      if (e && e.title && !own.some((r) => r.id === nid)) {
        own.unshift({ id: nid, title: String(e.title), cats: [], time: +e.time || null, serv: +e.serv || null,
          ings: Array.isArray(e.ings) ? e.ings : [], steps: Array.isArray(e.steps) ? e.steps : [], desc: String(e.desc || ''), photo: !!e.photo });
        if (e.photo) photoGet(id).then((b) => b && photoPut(nid, b)).then(() => photoDel(id));
      }
      moved[id] = nid; delete edits[id]; changed = true;
    }
    for (const id of [...fav]) if (id.startsWith('c-')) { fav.delete(id); if (moved[id]) fav.add(moved[id]); changed = true; }
    for (const id of Object.keys(hist)) if (id.startsWith('c-')) { if (moved[id]) hist[moved[id]] = hist[id]; delete hist[id]; changed = true; }
    const before = plan.length;
    plan = plan.map((p) => (p.rid && p.rid.startsWith('c-') ? (moved[p.rid] ? { ...p, rid: moved[p.rid] } : null) : p)).filter(Boolean);
    if (plan.length !== before || Object.keys(moved).length) changed = true;
    return changed;
  }

  // Übernahme der Daten aus dem ersten Prototyp.
  function migrateV1() {
    if (localStorage.getItem(KEY)) return;
    let old = null, sel = [];
    try { old = JSON.parse(localStorage.getItem('recipes')); sel = JSON.parse(localStorage.getItem('selected')) || []; } catch { /* ignorieren */ }
    for (const name of sel) { const r = Core.resolve(name); if (r.known && !r.basic) pantry.add(r.key); }
    if (Array.isArray(old)) {
      for (const r of old) {
        if (!r || r.sample || !r.title) continue;
        const id = 'u' + uid();
        const hasPhoto = typeof r.image === 'string' && r.image.startsWith('data:');
        own.push({ id, title: r.title, cat: 'Eigene Rezepte', time: null, serv: null, ings: r.ingredients || [], steps: String(r.steps || '').split('\n').map((s) => s.trim()).filter(Boolean), photo: hasPhoto });
        if (hasPhoto) photoPut(id, dataUrlToBlob(r.image));
      }
    }
    ['recipes', 'selected', 'mealCache', 'customIngredients', 'openCats'].forEach((k) => localStorage.removeItem(k));
    save();
  }

  // =====================================================================
  // Rezepte
  // =====================================================================
  // Alle Rezepte sind gleichwertig und liegen in `own`. Kategorien legt der Nutzer selbst an (`cats`),
  // ein Rezept kann in mehreren stehen (`r.cats` = Liste von Kategorie-IDs).
  // Startrezepte (Familienrezeptbuch, Rezepte von Fotos) werden einmalig übernommen, siehe seedRecipes().
  const SEEDS = [['familie', 'f-', window.RECIPE_DATA || []], ['fotos-1', 'p-', window.RECIPE_DATA_FOTOS1 || []], ['fotos-2', 'p2-', window.RECIPE_DATA_FOTOS2 || []], ['fotos-3', 'p3-', window.RECIPE_DATA_FOTOS3 || []]];
  const ALL = '__all', NONE = '__none';
  const all = () => own.map((r) => ({ ...r, own: true }));
  const byId = (id) => { const o = own.find((r) => r.id === id); return o ? { ...o, own: true } : undefined; };
  const catName = (id) => (cats.find((c) => c.id === id) || {}).name;
  const recCats = (r) => (Array.isArray(r.cats) ? r.cats : []).map(catName).filter(Boolean);
  const inCat = (r, id) => id === ALL || (id === NONE ? !recCats(r).length : (r.cats || []).includes(id));
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'de');
  const dietCache = new Map();
  const diet = (r) => { const k = r.id + '|' + r.ings.join('|'); if (!dietCache.has(k)) dietCache.set(k, Core.dietOf(r)); return dietCache.get(k); };
  const metaLine = (r) => [r.time ? r.time + ' Min' : '', recCats(r).slice(0, 2).join(', ')].filter(Boolean).join(' · ');
  // Bilder: eigenes Foto, gezeichnete Skizze (img/r/<sketch>.webp) oder eine Kachel mit Anfangsbuchstabe
  const IMGS = new Set(window.RECIPE_IMAGES || []);
  const HUES = [14, 20, 26, 32, 38, 44];
  const hueOf = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
  const hasPic = (r) => !!(r.photo || (r.sketch && IMGS.has(r.sketch)));
  function pic(r, cls = '') {
    if (r.photo) return `<span class="pic photo ${cls}"><img data-photo="${esc(r.id)}" alt=""></span>`;
    if (r.sketch && IMGS.has(r.sketch)) return `<span class="pic ${cls}"><img class="sk" src="img/r/${esc(r.sketch)}.webp" alt="" loading="lazy" decoding="async"></span>`;
    return `<span class="pic ph ${cls}" style="--h:${hueOf(r.title)}"><span>${esc((r.title || '?').trim().charAt(0).toUpperCase())}</span></span>`;
  }

  // Startrezepte einmalig übernehmen. Mit Synchronisierung erst nach dem ersten Abgleich mit dem Server,
  // damit ein auf einem anderen Gerät gelöschtes Rezept nicht zurückkommt.
  const SEEDED_KEY = 'wkich.seeded';
  function seedRecipes() {
    let done; try { done = JSON.parse(localStorage.getItem(SEEDED_KEY)) || []; } catch { done = []; }
    const added = [];
    for (const [batch, prefix, data] of SEEDS) {
      if (done.includes(batch)) continue;
      for (const [title, , time, serv, ings, steps, desc] of data) {
        const id = prefix + slug(title);
        if (own.some((r) => r.id === id) || Sync.isGone('own', id)) continue;
        const e = edits[id] || {}; // frühere Änderungen am Familienrezept übernehmen
        const s = slug(title);
        own.push({
          id, title: e.title || title, cats: [], time: 'time' in e ? e.time : time, serv: 'serv' in e ? e.serv : serv,
          ings: Array.isArray(e.ings) ? e.ings : ings, steps: Array.isArray(e.steps) ? e.steps : steps,
          desc: 'desc' in e ? e.desc : (desc || ''), photo: !!e.photo, ...(IMGS.has(s) ? { sketch: s } : {})
        });
        added.push(id);
      }
      done.push(batch);
    }
    try { localStorage.setItem(SEEDED_KEY, JSON.stringify(done)); } catch { /* voll */ }
    let changed = !!added.length;
    for (const id of Object.keys(edits)) if (id.startsWith('f-') && own.some((r) => r.id === id)) { delete edits[id]; changed = true; }
    if (changed) { save(); Sync.seeded('own', added); }
    return changed;
  }

  // ----- Kategorien -----
  function addCat(name) { const id = 'k' + uid(); cats.push({ id, name }); save(); return id; }
  function renameCat(id, name) { const c = cats.find((x) => x.id === id); if (c) { c.name = name; save(); } }
  function removeCat(id) {
    cats = cats.filter((c) => c.id !== id);
    own = own.map((r) => ((r.cats || []).includes(id) ? { ...r, cats: r.cats.filter((x) => x !== id) } : r));
    save();
  }
  function moveCat(id, dir) {
    const i = cats.findIndex((c) => c.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= cats.length) return;
    [cats[i], cats[j]] = [cats[j], cats[i]]; save();
  }
  function setRecipeCats(rid, ids) { own = own.map((r) => (r.id === rid ? { ...r, cats: ids } : r)); save(); }
  const catTaken = (name, except) => cats.some((c) => c.id !== except && norm(c.name) === norm(name));

  // Eigene Fotos liegen in IndexedDB und werden nachgeladen, sobald sie im Dokument auftauchen.
  const fillPhotos = () => $$('img[data-photo]:not([src])').forEach((img) => photoUrl(img.dataset.photo).then((u) => { if (u) img.src = u; else img.closest('.pic').classList.add('ph'); }));
  new MutationObserver(() => { cancelAnimationFrame(fillPhotos.f); fillPhotos.f = requestAnimationFrame(fillPhotos); }).observe(document.body, { childList: true, subtree: true });

  const searchText = new Map();
  const haystack = (r) => { const cn = recCats(r).join(' '); const k = r.id + r.title + r.ings.length + cn; if (!searchText.has(k)) searchText.set(k, norm(r.title + ' ' + cn + ' ' + r.ings.map((l) => Core.resolve(l).key).join(' ') + ' ' + r.ings.join(' '))); return searchText.get(k); };

  // =====================================================================
  // Navigation: Tabs, Kopfzeile, Overlays mit Zurück-Geste
  // =====================================================================
  let view = 'v-today';
  const scrollPos = {};
  function showView(id) {
    scrollPos[view] = window.scrollY;
    view = id;
    $$('.view').forEach((v) => { v.hidden = v.id !== id; });
    $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === (id === 'v-more' ? 'v-today' : id)));
    renderView();
    window.scrollTo(0, scrollPos[id] || 0);
    onScroll();
  }
  $('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showView(b.dataset.view); });
  function renderView() {
    $('#topbar-title').textContent = $('#' + view).dataset.title;
    const acts = $('#topbar-actions');
    if (view === 'v-recipes') acts.innerHTML = `<button class="btn-glass" id="btn-add" aria-label="Rezept hinzufügen">${icon('plus')}</button>`;
    else if (view === 'v-today') acts.innerHTML = `<button class="btn-glass" id="btn-settings" aria-label="Einstellungen">${icon('gear')}</button>`;
    else acts.innerHTML = '';
    // Zurück-Knopf in der Kopfleiste (nur Einstellungen), sonst kein reservierter Platz oben
    $('#topbar-back').innerHTML = view === 'v-more' ? `<button class="btn-glass wide" data-goto="v-today" aria-label="Zurück zu Heute">${icon('back')}<span class="bk-txt">Heute</span></button>` : '';
    document.body.classList.toggle('has-back', view === 'v-more');
    if (view === 'v-today') renderToday();
    if (view === 'v-pantry') renderPantry();
    if (view === 'v-recipes') renderRecipes();
    if (view === 'v-plan') renderPlan();
    if (view === 'v-shop') renderShop();
    if (view === 'v-more') renderMore();
  }
  function onScroll() { $('#topbar').classList.toggle('scrolled', window.scrollY > 36); updatePill(); }
  window.addEventListener('scroll', onScroll, { passive: true });
  $('#topbar-actions').addEventListener('click', (e) => {
    if (e.target.closest('#btn-add')) addMenu();
    if (e.target.closest('#btn-settings')) showView('v-more');
  });
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]'); if (!g) return;
    showView(g.dataset.goto);
    if (g.dataset.anchor) { const t = $('#' + g.dataset.anchor); if (t) window.scrollTo(0, t.getBoundingClientRect().top + window.scrollY - 70); }
  });

  // Overlays (Detail, Blätter, Kochmodus) liegen auf dem Verlauf, damit "Zurück" funktioniert.
  const stack = [];
  let afterClose = null;
  function pushOverlay(close) {
    stack.push(close);
    history.pushState({ depth: stack.length }, '');
    document.body.classList.add('locked');
  }
  function closeTop(then) { afterClose = then || null; history.back(); }
  window.addEventListener('popstate', () => {
    const close = stack.pop();
    if (close) close();
    if (!stack.length) document.body.classList.remove('locked');
    const cb = afterClose; afterClose = null;
    if (cb) cb();
  });

  // Aktionsblatt
  function actionSheet(title, items) {
    const wrap = $('#actions');
    $('#actions-panel').innerHTML = `
      <div class="group">${title ? `<div class="ttl">${esc(title)}</div>` : ''}
        ${items.map((it, i) => `<button class="row ${it.danger ? 'danger' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('')}
      </div>
      <div class="group cancel"><button class="row" data-cancel>Abbrechen</button></div>`;
    wrap.hidden = false;
    pushOverlay(() => { wrap.hidden = true; });
    $('#actions-panel').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const it = items[b.dataset.i];
      closeTop(it ? it.fn : null);
    };
  }
  $('#actions').addEventListener('click', (e) => { if (e.target.matches('[data-dismiss]')) closeTop(); });

  function addMenu() {
    actionSheet('', [
      { label: 'Rezept aus Foto oder Text einfügen', fn: openImport },
      { label: 'Neues Rezept von Hand', fn: () => openEditor() }
    ]);
  }

  // =====================================================================
  // Vorrat (Zutatenauswahl)
  // =====================================================================
  let pantryQuery = '';
  let markMode = false; // "Was muss weg?" markieren
  const CATALOG_NAMES = new Set(Core.ITEMS.map((i) => i.name));
  function pantryChip(name, attr = 'k') {
    const s = soon.has(name) && pantry.has(name);
    return `<button class="chip ${pantry.has(name) ? 'on' : ''} ${s ? 'soon' : ''}" data-${attr}="${esc(name)}">${s ? icon('hourglass') : ''}${esc(name)}</button>`;
  }
  // Zuklappbare Überschrift. scope: 'p' (Vorrat) oder 'r' (Rezepte)
  function foldHead(scope, name, count) {
    const closed = folded[scope].has(name);
    return `<button class="group-head fold ${closed ? 'closed' : ''}" data-fold="${scope}" data-name="${esc(name)}" aria-expanded="${!closed}">
      <span>${esc(name)}</span><span class="fold-r">${count ? `<span>${count}</span>` : ''}${icon('chev', 'fold-chev')}</span></button>`;
  }
  function foldAll(scope, names) {
    const allClosed = names.every((n) => folded[scope].has(n));
    return `<button data-foldall="${scope}">${allClosed ? 'Alle aufklappen' : 'Alle zuklappen'}</button>`;
  }
  function onFoldClick(e, rerender) {
    const h = e.target.closest('[data-fold]');
    if (h) {
      const set = folded[h.dataset.fold], n = h.dataset.name;
      set.has(n) ? set.delete(n) : set.add(n);
      save(); rerender(); return true;
    }
    const a = e.target.closest('[data-foldall]');
    if (a) {
      const scope = a.dataset.foldall;
      const names = scope === 'p' ? Object.keys(CATALOG).concat('Eigene Zutaten') : recipeSections().map(([c]) => c);
      const close = !names.every((n) => folded[scope].has(n));
      names.forEach((n) => close ? folded[scope].add(n) : folded[scope].delete(n));
      save(); rerender(); return true;
    }
    return false;
  }

  // Vorschläge direkt im Vorrat: was mit der Auswahl am einfachsten geht
  function renderPantryIdeas() {
    const el = $('#pantry-ideas'); if (!el) return;
    $('#pi-pill').dataset.label = '';
    if (!pantry.size || pantryQuery.trim()) { el.innerHTML = ''; updatePill(); return; }
    const ideas = computeIdeas({});
    const n0 = ideas.filter((m) => !m.missing.length).length;
    const n1 = ideas.filter((m) => m.missing.length === 1).length;
    if (!ideas.length) {
      el.innerHTML = `<div class="pi-box"><div class="pi-head"><div><strong>Noch kein Rezept passt</strong><span>Wähle noch ein paar Zutaten aus.</span></div></div></div>`;
      updatePill(); return;
    }
    $('#pi-pill').dataset.label = n0 ? `${n0} ${n0 === 1 ? 'Rezept' : 'Rezepte'} sofort kochbar` : `${ideas.length} Rezepte fast kochbar`;
    const sub = [n0 ? `${n0} sofort kochbar` : '', n1 ? `bei ${n1} fehlt 1 Zutat` : ''].filter(Boolean).join(' · ') || `${ideas.length} mit 2 fehlenden Zutaten`;
    el.innerHTML = `<div class="pi-box">
      <div class="pi-head"><div><strong>Damit kannst du kochen</strong><span>${sub}</span></div>
        <button class="pi-all" data-goto="v-today" data-anchor="ideas-wrap">Alle</button></div>
      <div class="pi-strip">${ideas.slice(0, 10).map((m) => card(m.recipe, m)).join('')}</div>
    </div>`;
    updatePill();
  }
  // Schwebende Anzeige, sobald die Vorschläge oben aus dem Bild gescrollt sind
  function updatePill() {
    const pill = $('#pi-pill'), box = $('#pantry-ideas .pi-box'), label = pill.dataset.label;
    const timers = !$('#timer-dock').hidden;
    const show = view === 'v-pantry' && label && box && !timers && box.getBoundingClientRect().bottom < 60;
    pill.hidden = !show;
    if (show) pill.innerHTML = `${icon('sun')}<span>${label}</span><b>Ansehen</b>`;
  }

  function renderPantry() {
    renderPantryIdeas();
    const el = $('#pantry');
    const q = norm(pantryQuery);
    if (q) {
      const hits = [...Core.ITEMS.map((i) => i.name), ...Object.keys(myIngs)].filter((n) => norm(n).includes(q));
      const r = Core.resolve(pantryQuery);
      if (r.known && !r.basic && !hits.includes(r.key)) hits.unshift(r.key);
      const custom = [...pantry].filter((k) => !CATALOG_NAMES.has(k) && !myIngs[k] && norm(k).includes(q));
      const exact = r.known || hits.concat(custom).some((h) => norm(h) === q);
      const label = pantryQuery.trim().charAt(0).toUpperCase() + pantryQuery.trim().slice(1);
      el.innerHTML = `<div class="group-head">Suchergebnisse</div>
        <div class="chip-box">${[...hits, ...custom].map((n) => pantryChip(n)).join('')}
        ${!exact ? `<button class="chip add" data-add="${esc(label)}">„${esc(label)}“ hinzufügen</button>` : ''}</div>
        ${r.basic ? `<p class="group-foot">${esc(r.key)} hast du immer – das musst du nicht auswählen.</p>` : ''}`;
      return;
    }
    if (markMode && !pantry.size) markMode = false;
    const custom = [...pantry].filter((k) => !CATALOG_NAMES.has(k) && !myIngs[k]);
    const cats = Object.keys(CATALOG);
    const inPantry = [...pantry].sort((a, b) => soon.has(b) - soon.has(a));
    let html = `<div class="group-head"><span>Im Vorrat · ${pantry.size}</span>${pantry.size ? `<span class="head-btns"><button data-markmode>${markMode ? 'Fertig' : 'Muss weg?'}</button>${markMode ? '' : '<button data-clear>Leeren</button>'}</span>` : ''}</div>`;
    html += pantry.size
      ? `<div class="chip-box ${markMode ? 'marking' : ''}">${inPantry.map((n) => pantryChip(n, markMode ? 'soon' : 'k')).join('')}</div>`
      : `<div class="chip-box"><span style="color:var(--label-2);font-size:15px;padding:6px 2px">Tippe unten an, was du zu Hause hast.</span></div>`;
    html += markMode
      ? '<p class="group-foot"><b>Tippe an, was bald weg muss.</b> Diese Zutaten werden gelb markiert und Rezepte damit stehen in den Vorschlägen ganz oben.</p>'
      : `<p class="group-foot">${soon.size ? `${soon.size} ${soon.size === 1 ? 'Zutat muss' : 'Zutaten müssen'} bald weg. ` : ''}Salz, Pfeffer, Öl und Wasser zählen immer als vorhanden.</p>`;
    html += `<div class="group-head sub"><span>Kategorien</span>${foldAll('p', cats)}</div>`;
    for (const c of cats) {
      const names = [...Core.ITEMS.filter((i) => i.cat === c).map((i) => i.name), ...Object.keys(myIngs).filter((k) => myIngs[k].cat === c).sort((a, b) => a.localeCompare(b, 'de'))];
      const n = names.filter((x) => pantry.has(x)).length;
      html += foldHead('p', c, n) + (folded.p.has(c) ? '' : `<div class="chip-box">${names.map((x) => pantryChip(x)).join('')}</div>`);
    }
    if (custom.length) html += foldHead('p', 'Eigene Zutaten', custom.length) + (folded.p.has('Eigene Zutaten') ? '' : `<div class="chip-box">${custom.map((x) => pantryChip(x)).join('')}</div>`);
    el.innerHTML = html;
  }

  function togglePantry(k, on) {
    const want = on ?? !pantry.has(k);
    if (want) pantry.add(k); else { pantry.delete(k); soon.delete(k); }
    save();
  }
  $('#pantry').addEventListener('click', (e) => {
    if (onFoldClick(e, renderPantry)) return;
    const chip = e.target.closest('.chip');
    if (chip && chip.dataset.soon) {
      const k = chip.dataset.soon;
      soon.has(k) ? soon.delete(k) : soon.add(k); save(); renderPantry(); renderIdeas(); return;
    }
    if (chip && chip.dataset.k) { togglePantry(chip.dataset.k); renderPantry(); renderIdeas(); return; }
    if (chip && chip.dataset.add) {
      pantry.add(chip.dataset.add); save();
      pantryQuery = ''; $('#pantry-search').value = '';
      renderPantry(); renderIdeas(); toast(`„${chip.dataset.add}“ hinzugefügt`); return;
    }
    if (e.target.closest('[data-markmode]')) { markMode = !markMode; renderPantry(); return; }
    if (e.target.closest('[data-clear]')) {
      actionSheet('Alle Zutaten aus dem Vorrat entfernen?', [{ label: 'Alle entfernen', danger: true, fn: () => { pantry.clear(); soon.clear(); save(); renderPantry(); renderIdeas(); } }]);
    }
  });
  $('#pantry-search').addEventListener('input', debounce((e) => { pantryQuery = e.target.value; renderPantry(); }, 120));

  // =====================================================================
  // Vorschläge
  // =====================================================================
  const ideaFilter = { veg: false, quick: false, fav: false };
  const ideaLimit = { 0: 6, 1: 6, 2: 6 };
  const FILTERS = [['veg', 'Vegetarisch'], ['quick', 'Bis 30 Min'], ['fav', 'Favoriten']];

  function passes(r, f) {
    if (f.veg && !diet(r).veg) return false;
    if (f.vegan && !diet(r).vegan) return false;
    if (f.quick && !(r.time && r.time <= 30)) return false;
    if (f.fav && !fav.has(r.id)) return false;
    if (f.own && !r.own) return false;
    if (f.cooked && !cookedCount(r.id)) return false;
    return true;
  }
  const cookedCount = (id) => (hist[id] && hist[id].log ? hist[id].log.length : 0);
  const lastCooked = (id) => (cookedCount(id) ? Math.max(...hist[id].log) : 0);

  // Kompakte Zeile mit kleinem Bild (Suche, Wochenplan, Auswahl)
  function recipeRow(r, m) {
    let trail = '', sub = esc(metaLine(r));
    const h = hist[r.id];
    if (h && h.rating) sub += ` · <span class="stars">${stars(h.rating)}</span>`;
    if (m) {
      if (m.soonUsed && m.soonUsed.length) sub += `<br><span class="soon-txt">Verbraucht: ${esc(m.soonUsed.join(', '))}</span>`;
      if (!m.missing.length) trail = '<span class="badge ok">Alles da</span>';
      else {
        trail = `<span class="badge miss">${m.missing.length === 1 ? '1 fehlt' : m.missing.length + ' fehlen'}</span>`;
        if (m.missing.length <= 3) sub += `<br>Fehlt: ${esc(m.missing.map((i) => i.key).join(', '))}`;
      }
    }
    if (fav.has(r.id)) trail = `<svg class="fav-dot"><use href="#i-heart"/></svg>` + trail;
    return `<button class="row rrow" data-open="${esc(r.id)}">${pic(r, 'thumb')}<div class="row-main"><div class="row-title">${esc(r.title)}</div><div class="row-sub">${sub}</div></div><div class="row-trail">${trail}</div></button>`;
  }

  // Bildkarte (Sammlung, Vorschläge)
  function card(r, m) {
    let badge = '', note = '';
    if (m) {
      badge = m.missing.length ? `<span class="c-badge miss">${m.missing.length === 1 ? '1 fehlt' : m.missing.length + ' fehlen'}</span>` : '<span class="c-badge ok">Alles da</span>';
      if (m.soonUsed && m.soonUsed.length) note = `<span class="c-note soon-txt">${icon('hourglass')}${esc(m.soonUsed.join(', '))}</span>`;
      else if (m.missing.length) note = `<span class="c-note">Fehlt: ${esc(m.missing.map((i) => i.key).join(', '))}</span>`;
    }
    const h = hist[r.id];
    const meta = [r.time ? r.time + ' Min' : '', h && h.rating ? `<span class="stars">${stars(h.rating)}</span>` : ''].filter(Boolean).join(' · ');
    return `<button class="card" data-open="${esc(r.id)}">
      <span class="c-pic">${pic(r)}${badge}${fav.has(r.id) ? `<svg class="c-fav"><use href="#i-heart"/></svg>` : ''}</span>
      <span class="c-title">${esc(r.title)}</span>
      ${meta ? `<span class="c-meta">${meta}</span>` : ''}${note}
    </button>`;
  }
  const cards = (list) => `<div class="cards">${list.join('')}</div>`;

  function withSoon(m) {
    m.soonUsed = [...new Set(m.items.filter((i) => i.have && !i.basic && soon.has(i.key)).map((i) => i.key))];
    return m;
  }
  function computeIdeas(filter = ideaFilter) {
    return all().filter((r) => passes(r, filter)).map((r) => withSoon(Core.match(r, pantry)))
      .filter((m) => m.used > 0 && m.missing.length <= 2)
      // Am einfachsten zuerst: wenig fehlt, dann wenige Zutaten, dann kurze Zeit
      .sort((a, b) => a.missing.length - b.missing.length || a.total - b.total || (a.recipe.time || 99) - (b.recipe.time || 99) || (b.recipe.own - a.recipe.own));
  }

  // =====================================================================
  // Heute: Begrüßung, Vorschlag für heute, Überblick, Vorschläge
  // =====================================================================
  const dayHash = () => { const s = isoDay(today0()); let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 17 ? 'Guten Tag' : h < 22 ? 'Guten Abend' : 'Gute Nacht';
  }
  function todayPick(ideas) {
    const iso = isoDay(today0());
    const planned = plan.filter((p) => p.date === iso).map((p) => byId(p.rid)).filter(Boolean);
    const open = planned.find((r) => !cookedOn(r.id, iso));
    if (open) return { r: open, label: 'Heute geplant', m: pantry.size ? withSoon(Core.match(open, pantry)) : null };
    if (ideas.length) {
      const soonFirst = ideas.filter((m) => m.soonUsed.length && !m.missing.length);
      const prefer = (list) => { const w = list.filter((m) => hasPic(m.recipe)); return w.length ? w : list; };
      const ready = prefer(ideas.filter((m) => !m.missing.length));
      const best = prefer(soonFirst)[0] || ready[dayHash() % Math.max(1, Math.min(5, ready.length))] || prefer(ideas)[0];
      return { r: best.recipe, label: best.soonUsed.length ? 'Verbraucht, was weg muss' : best.missing.length ? 'Fast alles da' : 'Kannst du jetzt kochen', m: best };
    }
    const list = all();
    if (!list.length) return { r: null, label: '', m: null };
    const r = list[dayHash() % list.length];
    return { r, label: 'Rezept des Tages', m: null };
  }

  function renderToday() {
    const el = $('#today');
    const now = new Date();
    const ideas = pantry.size ? computeIdeas() : [];
    const pick = todayPick(ideas);
    const { r, m } = pick;
    const status = m ? (m.missing.length ? `<span class="badge miss">${m.missing.length === 1 ? '1 Zutat fehlt' : m.missing.length + ' Zutaten fehlen'}</span>` : '<span class="badge ok">Alles da</span>') : '';
    const todayIso = isoDay(today0());
    const upcoming = plan.filter((p) => p.date >= todayIso && p.date <= isoDay(addDays(today0(), 6))).sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ p, r: byId(p.rid) })).filter((x) => x.r);
    const openShop = shop.filter((s) => !s.done).length;

    let html = `
      <header class="t-head">
        <div class="t-date">${DAYS[now.getDay()]}, ${now.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</div>
        <h1 class="large-title t-greet">${greeting()}</h1>
      </header>
      ${r ? `<button class="t-hero" data-open="${esc(r.id)}">
        <span class="t-hero-pic">${pic(r)}</span>
        <span class="t-hero-body">
          <span class="eyebrow">${esc(pick.label)}</span>
          <span class="t-hero-title">${esc(r.title)}</span>
          <span class="t-hero-meta">${[r.time ? `${icon('clock')}${r.time} Min` : '', esc(recCats(r).join(', '))].filter(Boolean).join('<i>·</i>')}</span>
          ${status ? `<span class="t-hero-status">${status}</span>` : ''}
          ${m && m.missing.length ? `<span class="t-hero-miss">Fehlt: ${esc(m.missing.map((i) => i.key).join(', '))}</span>` : ''}
        </span>
      </button>` : `<div class="cta"><div class="cta-txt"><strong>Noch keine Rezepte</strong>Trage dein erstes Rezept ein oder übernimm es per Foto.</div><button class="btn" data-add-recipe>${icon('plus')}Rezept hinzufügen</button></div>`}
      <div class="tiles">
        <button class="tile" data-goto="v-pantry">${icon('jar')}<b>${pantry.size}</b><span>${pantry.size === 1 ? 'Zutat' : 'Zutaten'} im Vorrat</span></button>
        <button class="tile" data-goto="v-plan">${icon('cal')}<b>${upcoming.length}</b><span>diese Woche geplant</span></button>
        <button class="tile" data-goto="v-shop">${icon('cart')}<b>${openShop}</b><span>auf der Einkaufsliste</span></button>
      </div>`;

    if (soon.size) {
      html += `<h2 class="sec soon-head"><span>${icon('hourglass')}Muss bald weg</span><button data-goto="v-pantry">Bearbeiten</button></h2>
        <div class="soon-chips">${[...soon].map((k) => `<span class="chip on soon">${esc(k)}</span>`).join('')}</div>`;
    }
    const later = upcoming.filter((x) => x.p.date > todayIso || !r || x.r.id !== r.id).slice(0, 4);
    if (later.length) {
      html += `<h2 class="sec"><span>Als Nächstes geplant</span><button data-goto="v-plan">Woche</button></h2>
        <div class="group">${later.map(({ p, r: x }) => `<button class="row rrow" data-open="${esc(x.id)}">${pic(x, 'thumb')}<div class="row-main"><div class="row-title">${esc(x.title)}</div><div class="row-sub">${dayLabel(fromIso(p.date))}${x.time ? ' · ' + x.time + ' Min' : ''}</div></div>${icon('chev', 'chev')}</button>`).join('')}</div>`;
    }
    html += '<div id="ideas-wrap"><div class="chips-row" id="ideas-filter"></div><div id="ideas"></div></div>';
    el.innerHTML = html;
    renderIdeas(ideas);
  }

  function renderIdeas(pre) {
    const el = $('#ideas'); if (!el || view !== 'v-today') return;
    if (!pantry.size) {
      $('#ideas-filter').innerHTML = '';
      const browse = all().sort((a, b) => hasPic(b) - hasPic(a));
      const start = dayHash() % Math.max(1, browse.length);
      const six = [...browse.slice(start), ...browse.slice(0, start)].slice(0, 6);
      el.innerHTML = `<div class="cta">
          <div class="cta-txt"><strong>Was hast du zu Hause?</strong>Wähle deine Zutaten aus, dann zeigt dir die App, was du daraus kochen kannst.</div>
          <button class="btn" data-goto="v-pantry">${icon('jar')}Vorrat auswählen</button>
        </div>
        ${six.length ? `<h2 class="sec"><span>Zum Stöbern</span><button data-goto="v-recipes">Alle Rezepte</button></h2>${cards(six.map((r) => card(r)))}` : ''}`;
      return;
    }
    $('#ideas-filter').innerHTML = FILTERS.map(([k, l]) => `<button class="chip ${ideaFilter[k] ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
    const ideas = Array.isArray(pre) ? pre : computeIdeas();
    if (!ideas.length) {
      el.innerHTML = `<div class="empty"><strong>Noch nichts Passendes</strong>Wähle ein paar Zutaten mehr aus${Object.values(ideaFilter).some(Boolean) ? ' oder entferne Filter' : ''}. Angezeigt werden Rezepte, bei denen höchstens 2 Zutaten fehlen.<br><button class="btn" data-goto="v-pantry">Zum Vorrat</button></div>`;
      return;
    }
    let html = '';
    const top = soon.size
      ? ideas.filter((m) => m.soonUsed.length).sort((a, b) => b.soonUsed.length - a.soonUsed.length || a.missing.length - b.missing.length).slice(0, 6)
      : [];
    const topSet = new Set(top);
    if (top.length) html += `<h2 class="sec soon-head"><span>${icon('hourglass')}Verbraucht, was weg muss</span><span class="cnt">${top.length}</span></h2>${cards(top.map((m) => card(m.recipe, m)))}`;
    const rest = ideas.filter((m) => !topSet.has(m));
    const groups = [[0, 'Jetzt kochbar'], [1, 'Es fehlt 1 Zutat'], [2, 'Es fehlen 2 Zutaten']];
    html += groups.map(([n, label]) => {
      const list = rest.filter((m) => m.missing.length === n);
      if (!list.length) return '';
      const shown = list.slice(0, ideaLimit[n]);
      return `<h2 class="sec"><span>${label}</span><span class="cnt">${list.length}</span></h2>${cards(shown.map((m) => card(m.recipe, m)))}
        ${list.length > shown.length ? `<button class="more-btn" data-more="${n}">${list.length - shown.length} weitere anzeigen</button>` : ''}`;
    }).join('');
    el.innerHTML = html + '<p class="group-foot">Kräuter und Gewürze zählen nicht als fehlend – sie stehen aber im Rezept.</p>';
  }
  $('#today').addEventListener('click', (e) => {
    if (e.target.closest('[data-add-recipe]')) return addMenu();
    const f = e.target.closest('#ideas-filter [data-f]'); if (f) { ideaFilter[f.dataset.f] = !ideaFilter[f.dataset.f]; renderIdeas(); return; }
    const more = e.target.closest('[data-more]'); if (more) { ideaLimit[more.dataset.more] += 12; renderIdeas(); }
  });

  // =====================================================================
  // Rezeptliste
  // =====================================================================
  let recipeQuery = '';
  const recFilter = { fav: false, veg: false, vegan: false, quick: false, cooked: false };
  const REC_TOGGLES = [['fav', 'Favoriten'], ['cooked', 'Schon gekocht'], ['veg', 'Vegetarisch'], ['vegan', 'Vegan'], ['quick', 'Bis 30 Min']];
  const nRez = (n) => `${n} ${n === 1 ? 'Rezept' : 'Rezepte'}`;
  // Bilder zuerst, dann alphabetisch – für die Vorschau in den Kacheln
  const picFirst = (list) => [...list].sort((a, b) => hasPic(b) - hasPic(a) || byTitle(a, b));

  // Kachel einer Kategorie mit Vorschau der ersten Rezepte (wie ein kleines Album)
  function catTile(id, name, list, extra = '') {
    const pics = picFirst(list).slice(0, 3);
    return `<button class="ctile ${extra}" data-cat="${esc(id)}">
      <span class="ct-pics n${pics.length}">${pics.length ? pics.map((r) => pic(r)).join('') : `<span class="ct-empty">${icon('book')}</span>`}</span>
      <span class="ct-name">${esc(name)}</span><span class="ct-cnt">${nRez(list.length)}</span>
    </button>`;
  }

  function renderRecipes() {
    $('#recipe-filter').innerHTML = REC_TOGGLES.map(([k, l]) => `<button class="chip ${recFilter[k] ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
    const q = norm(recipeQuery);
    const words = q.split(/\s+/).filter(Boolean);
    const match = pantry.size ? (r) => Core.match(r, pantry) : () => null;
    const el = $('#recipe-list');
    const list = all();
    if (!list.length) {
      el.innerHTML = '<div class="empty"><strong>Noch keine Rezepte</strong>Trage dein erstes Rezept ein oder übernimm es per Foto.<br><button class="btn" data-add-recipe>Rezept hinzufügen</button></div>';
      return;
    }
    if (q || REC_TOGGLES.some(([k]) => recFilter[k])) {
      let res = list.filter((r) => passes(r, recFilter) && words.every((w) => haystack(r).includes(w))).sort(byTitle);
      if (recFilter.cooked) res = res.sort((a, b) => lastCooked(b.id) - lastCooked(a.id));
      if (!res.length) {
        const hint = recFilter.cooked && !Object.keys(hist).length ? 'Tippe in einem Rezept auf „Gekocht!“, dann erscheint es hier.' : 'Versuche einen anderen Suchbegriff oder Filter.';
        el.innerHTML = `<div class="empty"><strong>Keine Rezepte gefunden</strong>${hint}</div>`;
        return;
      }
      const head = `<div class="group-head first"><span>${nRez(res.length)}</span></div>`;
      // Textsuche: kompakte Zeilen; nur Filter: Bildkarten
      el.innerHTML = head + (q ? `<div class="group">${res.map((r) => recipeRow(r, match(r))).join('')}</div>` : cards(res.map((r) => card(r, match(r)))));
      return;
    }
    const none = list.filter((r) => inCat(r, NONE));
    el.innerHTML = `
      <div class="group-head first"><span>Kategorien</span>${cats.length ? '<button data-catmanage>Bearbeiten</button>' : ''}</div>
      <div class="ctiles">${cats.map((c) => catTile(c.id, c.name, list.filter((r) => inCat(r, c.id)))).join('')}
        <button class="ctile add" data-catnew><span class="ct-pics">${icon('plus')}</span><span class="ct-name">Neue Kategorie</span><span class="ct-cnt">anlegen</span></button>
      </div>
      ${cats.length ? '' : '<p class="group-foot">Lege Kategorien wie „Pasta“ oder „Schnell“ an und ordne deine Rezepte zu. Ein Rezept kann in mehreren Kategorien stehen.</p>'}
      <div class="group-head"><span>Übersicht</span></div>
      <div class="ctiles">${catTile(ALL, 'Alle Rezepte', list)}${none.length ? catTile(NONE, 'Ohne Kategorie', none) : ''}</div>`;
  }
  $('#recipe-search').addEventListener('input', debounce((e) => { recipeQuery = e.target.value; renderRecipes(); }, 150));
  $('#recipe-filter').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.f) recFilter[b.dataset.f] = !recFilter[b.dataset.f];
    renderRecipes();
  });
  $('#recipe-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-add-recipe]')) return addMenu();
    if (e.target.closest('[data-catnew]')) return openNameSheet('Neue Kategorie', '', null, (name) => { addCat(name); renderView(); toast(`Kategorie „${name}“ angelegt`); });
    if (e.target.closest('[data-catmanage]')) return openCatManager();
    const t = e.target.closest('[data-cat]'); if (t) openCatPage(t.dataset.cat);
  });

  // ----- Seite einer Kategorie -----
  let catView = null;
  $('#catpage').addEventListener('scroll', (e) => { const bar = e.currentTarget.querySelector('.page-bar'); if (bar) bar.classList.toggle('scrolled', e.currentTarget.scrollTop > 40); }, { passive: true });
  function openCatPage(id) {
    catView = id;
    const page = $('#catpage');
    page.classList.remove('closing'); page.hidden = false; page.scrollTop = 0;
    renderCatPage();
    pushOverlay(() => {
      page.classList.add('closing');
      setTimeout(() => { page.hidden = true; page.classList.remove('closing'); }, 200);
      catView = null; renderView();
    });
  }
  function renderCatPage() {
    if (!catView) return;
    const real = catView !== ALL && catView !== NONE;
    if (real && !catName(catView)) { closeTop(); return; }
    const name = catView === ALL ? 'Alle Rezepte' : catView === NONE ? 'Ohne Kategorie' : catName(catView);
    const list = all().filter((r) => inCat(r, catView)).sort(byTitle);
    const match = pantry.size ? (r) => Core.match(r, pantry) : () => null;
    const page = $('#catpage');
    page.innerHTML = `
      <div class="page-bar ${page.scrollTop > 40 ? 'scrolled' : ''}">
        <button class="btn-glass" data-back aria-label="Zurück">${icon('back')}</button>
        <div class="pb-title">${esc(name)}</div>
        <div class="right">${real ? `<button class="btn-glass" data-catmenu aria-label="Mehr">${icon('more')}</button>` : ''}</div>
      </div>
      <div class="page-body">
        <h1 class="cp-title">${esc(name)}</h1>
        <p class="cp-sub">${nRez(list.length)}</p>
        ${real ? `<div class="d-actions cp-actions"><button class="btn plain full" data-catadd>${icon('plus')}Rezepte auswählen</button></div>` : ''}
        ${list.length ? cards(list.map((r) => card(r, match(r))))
          : `<div class="empty"><strong>Noch keine Rezepte</strong>${real ? 'Tippe oben auf „Rezepte auswählen“ und hake ab, was in diese Kategorie gehört.' : 'Alle Rezepte sind einer Kategorie zugeordnet.'}</div>`}
      </div>`;
  }
  $('#catpage').addEventListener('click', (e) => {
    if (!catView) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-back]')) return closeTop();
    if (b.matches('[data-catadd]')) return openCatAdd(catView);
    if (b.matches('[data-catmenu]')) {
      const id = catView;
      actionSheet(catName(id), [
        { label: 'Umbenennen', fn: () => openNameSheet('Kategorie umbenennen', catName(id), id, (name) => { renameCat(id, name); renderCatPage(); toast('Kategorie umbenannt'); }) },
        { label: 'Kategorie löschen', danger: true, fn: () => confirmRemoveCat(id) }
      ]);
    }
  });
  function confirmRemoveCat(id, then) {
    const n = own.filter((r) => (r.cats || []).includes(id)).length;
    actionSheet(`„${catName(id)}“ löschen?${n ? (n === 1 ? ' Das Rezept darin bleibt erhalten und verliert nur diese Kategorie.' : ` Die ${n} Rezepte darin bleiben erhalten und verlieren nur diese Kategorie.`) : ''}`, [{
      label: 'Kategorie löschen', danger: true, fn: () => {
        removeCat(id); toast('Kategorie gelöscht');
        if (catView === id) closeTop(); else { renderView(); if (then) then(); }
      }
    }]);
  }

  // ----- Fenster: Namen eingeben (neue Kategorie / umbenennen) -----
  let nameSheet = null; // {except, onSave}
  function openNameSheet(title, value, except, onSave) {
    sheetDirty = false;
    nameSheet = { except, onSave };
    openSheet(`
      <div class="sheet-bar"><button class="l" data-nm="cancel">Abbrechen</button><h2>${esc(title)}</h2><button class="r" data-nm="save">Sichern</button></div>
      <div class="sheet-body">
        <div class="group-head">Name</div>
        <div class="group"><div class="field"><input class="left" id="nm-in" type="text" maxlength="40" value="${esc(value || '')}" placeholder="z. B. Pasta" autocomplete="off" enterkeyhint="done"></div></div>
        <div class="ai-status" id="nm-status" hidden></div>
      </div>`, () => { nameSheet = null; });
    setTimeout(() => { const i = $('#nm-in'); if (i) { i.focus(); i.select(); } }, 300);
  }
  function saveNameSheet() {
    if (!nameSheet) return;
    const name = ($('#nm-in').value || '').replace(/\s+/g, ' ').trim();
    const st = $('#nm-status');
    const err = (t) => { st.hidden = false; st.className = 'ai-status err'; st.textContent = t; };
    if (!name) return err('Bitte einen Namen eingeben.');
    if (catTaken(name, nameSheet.except)) return err(`Die Kategorie „${name}“ gibt es schon.`);
    const fn = nameSheet.onSave;
    closeTop(() => fn(name));
  }

  // ----- Fenster: Kategorien verwalten (umbenennen, Reihenfolge, löschen, anlegen) -----
  function openCatManager() {
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar"><span></span><h2>Kategorien</h2><button class="r" data-cm2="close">Fertig</button></div>
      <div class="sheet-body" id="cm-body"></div>`, () => renderView());
    renderCatManager();
  }
  function renderCatManager() {
    const body = $('#cm-body'); if (!body) return;
    const count = (id) => own.filter((r) => (r.cats || []).includes(id)).length;
    body.innerHTML = `
      ${cats.length ? `<div class="group-head">Deine Kategorien</div>
      <div class="group cm-list">${cats.map((c, i) => `
        <div class="row cm-row" data-cid="${esc(c.id)}">
          <input class="cm-name" value="${esc(c.name)}" maxlength="40" aria-label="Name der Kategorie" autocomplete="off" enterkeyhint="done">
          <span class="cm-cnt">${count(c.id)}</span>
          <button class="cm-btn" data-cm2="up" aria-label="Nach oben" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="cm-btn" data-cm2="down" aria-label="Nach unten" ${i === cats.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
          <button class="cm-btn del" data-cm2="del" aria-label="Löschen">${icon('trash')}</button>
        </div>`).join('')}</div>
      <p class="group-foot">Zum Umbenennen auf den Namen tippen. Die Zahl zeigt, wie viele Rezepte darin stehen. Beim Löschen bleiben die Rezepte erhalten.</p>` : '<p class="group-foot cm-empty">Noch keine Kategorien.</p>'}
      <div class="group-head">Neue Kategorie</div>
      <div class="group"><div class="field"><input class="left" id="cm-new" type="text" maxlength="40" placeholder="z. B. Pasta" autocomplete="off" enterkeyhint="done"></div></div>
      <div class="d-actions"><button class="btn plain full" data-cm2="add">${icon('plus')}Hinzufügen</button></div>
      <div class="ai-status" id="cm-status" hidden></div>`;
  }
  function cmStatus(t) { const st = $('#cm-status'); if (!st) return; st.hidden = !t; st.className = 'ai-status err'; st.textContent = t || ''; }
  function cmAdd() {
    const name = ($('#cm-new').value || '').replace(/\s+/g, ' ').trim();
    if (!name) return cmStatus('Bitte einen Namen eingeben.');
    if (catTaken(name)) return cmStatus(`Die Kategorie „${name}“ gibt es schon.`);
    addCat(name); renderCatManager(); toast(`Kategorie „${name}“ angelegt`);
  }
  $('#sheet-panel').addEventListener('change', (e) => {
    if (!e.target.matches('.cm-name')) return;
    const id = e.target.closest('[data-cid]').dataset.cid;
    const name = e.target.value.replace(/\s+/g, ' ').trim();
    if (!name || catTaken(name, id)) { toast(name ? `„${name}“ gibt es schon` : 'Der Name darf nicht leer sein'); e.target.value = catName(id); return; }
    if (name !== catName(id)) { renameCat(id, name); toast('Kategorie umbenannt'); }
  });
  $('#sheet-panel').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'cm-new') { e.preventDefault(); cmAdd(); }
    else if (e.target.matches('.cm-name')) { e.preventDefault(); e.target.blur(); }
    else if (e.target.id === 'nm-in') { e.preventDefault(); saveNameSheet(); }
  });
  $('#sheet-panel').addEventListener('click', (e) => {
    const nm = e.target.closest('[data-nm]');
    if (nm) { if (nm.dataset.nm === 'cancel') closeTop(); else saveNameSheet(); return; }
    const b = e.target.closest('[data-cm2]'); if (!b) return;
    const a = b.dataset.cm2;
    if (a === 'close') { const f = document.activeElement; if (f && f.blur) f.blur(); return closeTop(); }
    if (a === 'add') return cmAdd();
    const id = b.closest('[data-cid]') && b.closest('[data-cid]').dataset.cid;
    if (a === 'up' || a === 'down') { moveCat(id, a === 'up' ? -1 : 1); renderCatManager(); }
    if (a === 'del') confirmRemoveCat(id, renderCatManager);
  });

  // ----- Fenster: mehrere Rezepte einer Kategorie zuordnen -----
  let catAdd = null; // {id, sel: Set, q}
  function openCatAdd(id) {
    catAdd = { id, sel: new Set(own.filter((r) => (r.cats || []).includes(id)).map((r) => r.id)), q: '' };
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar"><button class="l" data-ca="cancel">Abbrechen</button><h2>Rezepte wählen</h2><button class="r" data-ca="save">Sichern</button></div>
      <div class="sheet-body">
        <p class="group-foot ca-lead">Abgehakte Rezepte stehen in „${esc(catName(id))}“.</p>
        <label class="search ca-search">${icon('search')}<input type="search" id="ca-q" placeholder="Rezepte durchsuchen" autocomplete="off"></label>
        <div id="ca-list"></div>
      </div>`, () => { catAdd = null; });
    renderCatAdd();
  }
  function renderCatAdd() {
    const el = $('#ca-list'); if (!el || !catAdd) return;
    const words = norm(catAdd.q).split(/\s+/).filter(Boolean);
    const list = all().filter((r) => words.every((w) => haystack(r).includes(w))).sort(byTitle);
    el.innerHTML = `<div class="group-head"><span>${catAdd.sel.size} ausgewählt</span></div>` + (list.length ? `<div class="group">${list.map((r) => `
      <button class="row rrow ca-row ${catAdd.sel.has(r.id) ? 'on' : ''}" data-ca-r="${esc(r.id)}">${pic(r, 'thumb')}
        <span class="row-main"><span class="row-title">${esc(r.title)}</span><span class="row-sub">${esc(metaLine(r)) || 'Ohne Kategorie'}</span></span>
        <span class="mark">${icon('check')}</span>
      </button>`).join('')}</div>` : '<div class="empty">Nichts gefunden</div>');
  }
  $('#sheet-panel').addEventListener('input', debounce((e) => { if (e.target.id === 'ca-q' && catAdd) { catAdd.q = e.target.value; renderCatAdd(); } }, 120));
  $('#sheet-panel').addEventListener('click', (e) => {
    if (!catAdd) return;
    const r = e.target.closest('[data-ca-r]');
    if (r) { const id = r.dataset.caR; catAdd.sel.has(id) ? catAdd.sel.delete(id) : catAdd.sel.add(id); sheetDirty = true; renderCatAdd(); return; }
    const b = e.target.closest('[data-ca]'); if (!b) return;
    if (b.dataset.ca === 'cancel') return requestCloseSheet();
    const { id, sel } = catAdd;
    own = own.map((x) => {
      const has = (x.cats || []).includes(id), want = sel.has(x.id);
      if (has === want) return x;
      return { ...x, cats: want ? [...(x.cats || []), id] : x.cats.filter((c) => c !== id) };
    });
    save(); sheetDirty = false;
    closeTop(() => { renderCatPage(); toast('Gesichert'); });
  });

  // ----- Fenster: Kategorien eines Rezepts (schnell von der Rezeptseite) -----
  let catPick = null; // rid
  function catChips(selected, attr) {
    return `<div class="cat-chips">${cats.map((c) => `<button class="chip ${selected.includes(c.id) ? 'on' : ''}" ${attr}="${esc(c.id)}">${esc(c.name)}</button>`).join('')}
      <button class="chip add" ${attr}-new>${icon('plus')}Neue Kategorie</button></div>
      <div class="newcat" hidden><div class="group"><div class="field"><input class="left newcat-in" type="text" maxlength="40" placeholder="Name der neuen Kategorie" autocomplete="off" enterkeyhint="done"></div></div>
      <div class="d-actions two"><button class="btn plain" data-newcat="cancel">Abbrechen</button><button class="btn" data-newcat="ok">Anlegen</button></div></div>`;
  }
  // Inline „Neue Kategorie“ in Editor und Schnellauswahl
  function newCatInline(box, onCreated) {
    const wrap = box.querySelector('.newcat'); const inp = wrap.querySelector('.newcat-in');
    wrap.hidden = false; inp.value = ''; inp.focus();
    wrap.onclick = (e) => {
      const b = e.target.closest('[data-newcat]'); if (!b) return;
      if (b.dataset.newcat === 'cancel') { wrap.hidden = true; return; }
      create();
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); create(); } };
    function create() {
      const name = inp.value.replace(/\s+/g, ' ').trim();
      if (!name) { inp.focus(); return; }
      const ex = cats.find((c) => norm(c.name) === norm(name));
      onCreated(ex ? ex.id : addCat(name));
    }
  }
  function openCatPicker(rid) {
    catPick = rid;
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar"><span></span><h2>Kategorien</h2><button class="r" data-cp="close">Fertig</button></div>
      <div class="sheet-body"><p class="group-foot ca-lead">Tippe an, wo „${esc((byId(rid) || {}).title || '')}“ hingehört. Mehrere sind möglich.</p><div id="cp-box"></div></div>`,
    () => { catPick = null; renderDetail(); renderView(); });
    renderCatPicker();
  }
  function renderCatPicker() {
    const box = $('#cp-box'); const r = byId(catPick); if (!box || !r) return;
    box.innerHTML = catChips(r.cats || [], 'data-cpc');
  }
  $('#sheet-panel').addEventListener('click', (e) => {
    if (!catPick) return;
    if (e.target.closest('[data-cp="close"]')) return closeTop();
    const r = byId(catPick);
    const c = e.target.closest('[data-cpc]');
    if (c) { const ids = r.cats || []; setRecipeCats(r.id, ids.includes(c.dataset.cpc) ? ids.filter((x) => x !== c.dataset.cpc) : [...ids, c.dataset.cpc]); renderCatPicker(); return; }
    if (e.target.closest('[data-cpc-new]')) newCatInline($('#cp-box'), (id) => { const ids = byId(catPick).cats || []; if (!ids.includes(id)) setRecipeCats(catPick, [...ids, id]); renderCatPicker(); });
  });

  // Rezept öffnen (aus allen Listen)
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-noopen]')) return;
    const row = e.target.closest('[data-open]');
    if (row) openDetail(row.dataset.open);
  });

  // =====================================================================
  // Rezeptdetail
  // =====================================================================
  let detail = null; // {id, serv}
  $('#detail').addEventListener('scroll', (e) => { const bar = e.currentTarget.querySelector('.page-bar'); if (bar) bar.classList.toggle('scrolled', e.currentTarget.scrollTop > 40); }, { passive: true });
  function openDetail(id, serv) {
    const r = byId(id); if (!r) return;
    detail = { id, serv: (r.serv && serv) || r.serv || null };
    const page = $('#detail');
    page.classList.remove('closing'); page.hidden = false; page.scrollTop = 0;
    renderDetail();
    pushOverlay(() => {
      page.classList.add('closing');
      setTimeout(() => { page.hidden = true; page.classList.remove('closing'); }, 200);
      detail = null; renderView();
    });
  }

  function renderDetail() {
    if (!detail) return;
    const r = byId(detail.id);
    if (!r) { closeTop(); return; }
    const m = Core.match(r, pantry);
    const factor = r.serv && detail.serv ? detail.serv / r.serv : 1;
    const d = diet(r);
    const spicesMissing = m.items.filter((i) => i.spice && !i.have && !i.optional);
    let status = '';
    if (pantry.size && m.total) {
      status = m.missing.length
        ? `<div class="status miss">Es ${m.missing.length === 1 ? 'fehlt' : 'fehlen'}: <b>${esc(m.missing.map((i) => i.key).join(', '))}</b></div>`
        : '<div class="status ok"><b>Du hast alle Hauptzutaten.</b></div>';
      if (spicesMissing.length) status += `<p class="group-foot">Gewürze prüfen: ${esc(spicesMissing.map((i) => i.key).join(', '))}</p>`;
    }
    const tag = (i) => i.have && !i.basic && soon.has(i.key) ? '<span class="soon-tag">muss weg</span>' : i.basic ? 'immer da' : i.optional ? 'optional' : i.spice ? 'Gewürz' : '';
    const h = hist[r.id] || {};
    const n = cookedCount(r.id);
    const histHtml = n || h.rating || h.note ? `
        <div class="group-head"><span>Deine Notizen</span><button data-note>Bearbeiten</button></div>
        <div class="group note-card">
          <div class="row"><span class="row-main"><span class="row-title">${n ? `${n}× gekocht · zuletzt ${relDay(lastCooked(r.id))}` : 'Noch nicht gekocht'}</span></span>${h.rating ? `<span class="stars big">${stars(h.rating)}</span>` : ''}</div>
          ${h.note ? `<div class="row"><span class="row-main note-txt">${esc(h.note)}</span></div>` : ''}
        </div>` : '';
    const stepHtml = (st, idx) => {
      const ds = Core.findDurations(st);
      return `<li><span>${esc(st)}${ds.length ? `<span class="t-btns">${ds.map((d) => `<button class="t-btn" data-timer="${d.sec}" data-tl="${esc(r.title)} · Schritt ${idx + 1}">${icon('timer')}${d.label}</button>`).join('')}</span>` : ''}</span></li>`;
    };
    $('#detail').innerHTML = `
      <div class="page-bar ${$('#detail').scrollTop > 40 ? 'scrolled' : ''}">
        <button class="btn-glass" data-back aria-label="Zurück">${icon('back')}</button>
        <div class="pb-title">${esc(r.title)}</div>
        <div class="right">
          <button class="btn-glass ${fav.has(r.id) ? 'on' : ''}" data-fav aria-label="Favorit">${icon('heart')}</button>
          <button class="btn-glass" data-menu aria-label="Mehr">${icon('more')}</button>
        </div>
      </div>
      <div class="page-body">
        <div class="d-hero">${pic(r)}</div>
        <button class="d-cats" data-dcats aria-label="Kategorien ändern">${recCats(r).length ? recCats(r).map((n) => `<span>${esc(n)}</span>`).join('') : `<span class="add">${icon('plus')}Kategorie</span>`}</button>
        <h1 class="d-title">${esc(r.title)}</h1>
        ${r.desc ? `<p class="d-desc">${esc(r.desc)}</p>` : ''}
        <div class="d-meta">
          ${r.time ? `<span>${icon('clock')}${r.time} Min</span>` : ''}
          ${r.serv ? `<span>${r.serv} ${r.serv === 1 ? 'Portion' : 'Portionen'}</span>` : ''}
          ${d.vegan ? '<span>vegan</span>' : d.veg ? '<span>vegetarisch</span>' : ''}
        </div>
        ${status}
        ${histHtml}
        <div class="group-head"><span>Zutaten</span>
          ${detail.serv ? `<div class="stepper" style="text-transform:none"><button data-serv="-1" aria-label="Weniger">${icon('minus')}</button><b>${detail.serv}</b><button data-serv="1" aria-label="Mehr">${icon('plus')}</button></div>` : ''}
        </div>
        <div class="group">${m.items.map((i) => i.head ? `
          <div class="row ing-head">${esc(i.line.replace(/:\s*$/, ''))}</div>` : `
          ${Core.resolve(i.line).ignored ? `<button class="row ing unknown ignored" data-dmap="${esc(i.key)}">
            <span class="mark">${icon('minus')}</span>
            <span class="row-main"><span class="row-title">${esc(Core.scaleLine(i.line, factor))}</span></span>
            <span class="tag">ignoriert</span>
          </button>` : Core.resolve(i.line).known ? `<button class="row ing ${i.basic ? 'basic' : i.have ? 'have' : ''}" data-ing="${esc(i.key)}" ${i.basic ? 'disabled' : ''}>
            <span class="mark">${icon('check')}</span>
            <span class="row-main"><span class="row-title">${esc(Core.scaleLine(i.line, factor))}</span></span>
            <span class="tag">${tag(i)}</span>
          </button>` : `<button class="row ing unknown" data-dmap="${esc(i.key)}">
            <span class="mark">${icon('link')}</span>
            <span class="row-main"><span class="row-title">${esc(Core.scaleLine(i.line, factor))}</span></span>
            <span class="tag map">zuordnen</span>
          </button>`}`).join('')}</div>
        <p class="group-foot">${detail.serv ? `Mengen für ${detail.serv} ${detail.serv === 1 ? 'Portion' : 'Portionen'}. ` : ''}Tippe auf eine Zutat, um sie im Vorrat an- oder abzuhaken.${(() => { const n = m.items.filter((i) => !i.head && !Core.resolve(i.line).known).length; return n ? ` ${n === 1 ? 'Eine Zutat wird' : `${n} Zutaten werden`} für die Suche noch nicht erkannt – zum Zuordnen antippen.` : ''; })()}</p>
        ${m.missing.length || spicesMissing.length ? `<div class="d-actions"><button class="btn plain full" data-shop>${icon('cart')}Fehlende auf die Einkaufsliste</button></div>` : ''}
        <div class="group-head">Zubereitung</div>
        ${r.steps.length ? `<ol class="steps">${r.steps.map(stepHtml).join('')}</ol>` : '<p class="group-foot">Keine Zubereitung eingetragen.</p>'}
        <div class="d-actions">
          ${r.steps.length ? `<button class="btn full" data-cook>${icon('play')}Kochmodus starten</button>` : ''}
          <div class="two">
            <button class="btn plain" data-cooked>${icon('done')}Gekocht!</button>
            <button class="btn plain" data-plan>${icon('cal')}Einplanen</button>
          </div>
        </div>
      </div>`;
  }

  $('#detail').addEventListener('click', (e) => {
    if (!detail) return;
    const r = byId(detail.id);
    const t = e.target.closest('button'); if (!t) return;
    if (t.matches('[data-back]')) return closeTop();
    if (t.matches('[data-fav]')) {
      fav.has(r.id) ? fav.delete(r.id) : fav.add(r.id); save(); renderDetail();
      toast(fav.has(r.id) ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt'); return;
    }
    if (t.dataset.serv) { detail.serv = Math.max(1, Math.min(24, detail.serv + +t.dataset.serv)); renderDetail(); return; }
    if (t.dataset.dmap !== undefined) { openMapper(t.dataset.dmap, null, { rid: r.id }); return; }
    if (t.dataset.ing !== undefined) {
      const res = Core.resolve(r.ings.find((l) => Core.resolve(l).key === t.dataset.ing) || t.dataset.ing);
      if (res.basic) return;
      togglePantry(t.dataset.ing); renderDetail(); return;
    }
    if (t.matches('[data-shop]')) {
      const m = Core.match(r, pantry);
      const factor = r.serv && detail.serv ? detail.serv / r.serv : 1;
      const lines = m.items.filter((i) => !i.have && !i.basic && !i.optional).map((i) => Core.scaleLine(i.line, factor));
      const n = addToShop(lines, r.title);
      toast(n ? `${n} ${n === 1 ? 'Artikel' : 'Artikel'} auf der Einkaufsliste` : 'Steht schon auf der Liste'); return;
    }
    if (t.matches('[data-cook]')) return openCookmode(r, detail.serv && r.serv ? detail.serv / r.serv : 1);
    if (t.matches('[data-cooked]')) return openCooked(r, true);
    if (t.matches('[data-note]')) return openCooked(r, false);
    if (t.matches('[data-plan]')) return planMenu(r);
    if (t.matches('[data-dcats]')) return openCatPicker(r.id);
    if (t.matches('[data-menu]')) {
      const items = [{ label: 'Bearbeiten', fn: () => openEditor(r) }, { label: 'Kategorien', fn: () => openCatPicker(r.id) }];
      items.push({ label: 'Rezept als Text kopieren', fn: () => copyRecipe(r) });
      items.push({ label: 'Rezept löschen', danger: true, fn: () => confirmDelete(r) });
      actionSheet(r.title, items);
    }
  });

  function confirmDelete(r) {
    actionSheet(`„${r.title}“ wirklich löschen?`, [{
      label: 'Löschen', danger: true, fn: () => {
        own = own.filter((x) => x.id !== r.id); fav.delete(r.id); if (r.photo) photoDel(r.id); save();
        closeTop(() => { renderCatPage(); renderView(); }); toast('Rezept gelöscht');
      }
    }]);
  }

  async function copyRecipe(r) {
    const text = `${r.title}\n\nZutaten${r.serv ? ` (für ${r.serv} Portionen)` : ''}:\n${r.ings.map((l) => '- ' + l).join('\n')}\n\nZubereitung:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
    try { await navigator.clipboard.writeText(text); toast('Rezept kopiert'); } catch { toast('Kopieren nicht möglich'); }
  }

  // =====================================================================
  // Kochmodus
  // =====================================================================
  let cook = null, wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
      else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch { /* nicht unterstützt */ }
  }
  document.addEventListener('visibilitychange', () => { if (cook && document.visibilityState === 'visible') keepAwake(true); });

  function openCookmode(r, factor) {
    cook = { r, i: 0, factor };
    $('#cookmode').hidden = false;
    document.body.classList.add('cooking');
    renderCook(); keepAwake(true);
    pushOverlay(() => { $('#cookmode').hidden = true; cook = null; keepAwake(false); document.body.classList.remove('cooking'); renderTimers(); });
  }
  function renderCook() {
    const { r, i, factor } = cook; const n = r.steps.length;
    const step = r.steps[i];
    // Zutaten, die in diesem Schritt erwähnt werden
    const lower = norm(step);
    const used = r.ings.filter((l) => {
      if (Core.isHead(l)) return false;
      const p = Core.parseLine(l); const res = Core.resolve(l);
      const words = [res.key, p.name.split(/[ ,(]/)[0]].map(norm).filter((w) => w.length > 2);
      return !res.basic && words.some((w) => lower.includes(w.slice(0, Math.max(4, w.length - 2))));
    }).map((l) => Core.scaleLine(l, factor));
    const durs = Core.findDurations(step);
    $('#cookmode').innerHTML = `
      <div class="cm-top">
        <button class="btn-glass" data-cm="close" aria-label="Schließen">${icon('x')}</button>
        <div class="cm-title">${esc(r.title)}</div>
        <button class="btn-glass" data-cm="timer" aria-label="Eigener Timer">${icon('timer')}</button>
      </div>
      <div class="cm-progress"><div style="width:${((i + 1) / n) * 100}%"></div></div>
      <div class="cm-step">
        <div class="n">Schritt ${i + 1} von ${n}</div>
        <p>${esc(step)}</p>
        ${used.length ? `<div class="cm-ings">${used.map(esc).join(' · ')}</div>` : ''}
        ${durs.length ? `<div class="cm-tsug">${durs.map((d) => `<button class="btn plain" data-timer="${d.sec}" data-tl="${esc(r.title)} · Schritt ${i + 1}">${icon('timer')}Timer ${d.label}</button>`).join('')}</div>` : ''}
      </div>
      <div class="cm-timers" id="cm-timers"></div>
      <div class="cm-nav">
        <button class="btn plain" data-cm="prev" ${i === 0 ? 'disabled' : ''}>Zurück</button>
        <button class="btn" data-cm="next">${i === n - 1 ? 'Fertig' : 'Weiter'}</button>
      </div>`;
    renderTimers();
  }
  $('#cookmode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cm]'); if (!b || !cook) return;
    if (b.dataset.cm === 'close') return closeTop();
    if (b.dataset.cm === 'timer') {
      const label = `${cook.r.title} · Timer`;
      return actionSheet('Eigenen Timer stellen', [1, 3, 5, 10, 15, 20, 30, 45, 60].map((m) => ({ label: `${m} ${m === 1 ? 'Minute' : 'Minuten'}`, fn: () => startTimer(m * 60, label) })));
    }
    if (b.dataset.cm === 'prev' && cook.i > 0) cook.i--;
    else if (b.dataset.cm === 'next') {
      if (cook.i >= cook.r.steps.length - 1) { const r = cook.r; closeTop(() => openCooked(r, true)); return; }
      cook.i++;
    }
    renderCook();
  });
  document.addEventListener('keydown', (e) => {
    if (cook) {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); $('[data-cm="next"]').click(); }
      if (e.key === 'ArrowLeft') $('[data-cm="prev"]').click();
    }
    if (e.key === 'Escape' && stack.length) closeTop();
  });

  // =====================================================================
  // Blätter: Editor und Import
  // =====================================================================
  function openSheet(html, onClose) {
    $('#sheet-panel').innerHTML = html;
    $('#sheet').hidden = false;
    pushOverlay(() => { $('#sheet').hidden = true; if (onClose) onClose(); });
  }
  $('#sheet').addEventListener('click', (e) => {
    if (e.target.matches('[data-dismiss]')) requestCloseSheet();
    if (e.target.closest('[data-chg="close"]')) closeTop();
  });
  let sheetDirty = false;
  function requestCloseSheet() {
    if (!sheetDirty) return closeTop();
    actionSheet('Änderungen verwerfen?', [{ label: 'Verwerfen', danger: true, fn: () => { sheetDirty = false; closeTop(); } }]);
  }

  // ----- Zweites Blatt (liegt über einem offenen Formular, z. B. dem Editor) -----
  function openSheet2(html, onClose) {
    $('#sheet2-panel').innerHTML = html;
    $('#sheet2').hidden = false;
    pushOverlay(() => { $('#sheet2').hidden = true; $('#sheet2-panel').innerHTML = ''; if (onClose) onClose(); });
  }
  $('#sheet2').addEventListener('click', (e) => { if (e.target.matches('[data-dismiss]')) closeTop(); });

  // ----- Nicht erkannte Zutaten zuordnen -----
  // Ziel: vorhandene Zutat aus dem Katalog (bzw. eigene Zutat) oder eine neue eigene Zutat mit Kategorie.
  const PANTRY_CATS = Object.keys(CATALOG);
  const ingTargets = () => [...Core.ITEMS.map((i) => i.name), ...Core.BASICS, ...Object.keys(myIngs)];
  // Welcher Name steht hinter einer Zutatenzeile, bevor eine Zuordnung greift?
  const unknownOf = (line) => { const r = Core.resolve(line); return !r.known ? r.key : (r.alias || r.mine) ? Core.rawKey(line) : null; };
  function mapGuess(raw) {
    const k = norm(raw);
    const parts = k.split(/[\s-]+/).filter((t) => t.length >= 4);
    return ingTargets().filter((n) => { const m = norm(n); return (m.length >= 3 && k.includes(m)) || parts.some((t) => m.includes(t)); }).slice(0, 8);
  }
  let mapCtx = null;
  // where: {rid} = von der Rezeptseite, {editor: true} = aus dem Editor, sonst aus der Übersicht (alle Rezepte)
  const lineIs = (l, low) => !Core.isHead(l) && Core.lowKey(Core.rawKey(l)) === low;
  function openMapper(raw, after, where) {
    const low = Core.lowKey(raw);
    const cur = aliases[low] || null;
    const mineSame = Object.keys(myIngs).find((n) => Core.lowKey(n) === low) || null;
    mapCtx = { raw, low, after, where: where || {}, cat: mineSame ? myIngs[mineSame].cat : '' };
    const w = mapCtx.where;
    const nRec = w.rid || w.editor ? 1 : all().filter((r) => r.ings.some((l) => lineIs(l, low))).length;
    const removeLabel = w.editor || w.rid ? 'Aus dem Rezept entfernen' : nRec > 1 ? `Aus ${nRec} Rezepten entfernen` : 'Aus dem Rezept entfernen';
    const state = cur === '-' ? 'wird für die Suche ignoriert.' : cur ? `zählt für die Suche als <b>${esc(cur)}</b>.` : mineSame ? `ist eine eigene Zutat unter <b>${esc(myIngs[mineSame].cat)}</b>.` : 'wird für die Suche noch nicht erkannt.';
    openSheet2(`
      <div class="sheet-bar">
        <button class="l" data-mp="cancel">Abbrechen</button>
        <h2>Zutat zuordnen</h2>
        <span></span>
      </div>
      <div class="sheet-body">
        <div class="notice">„<b>${esc(raw)}</b>“ ${state}</div>
        ${cur || mineSame ? `<div class="d-actions"><button class="btn plain full" data-mp="unmap">Zuordnung aufheben</button></div>` : ''}
        <div class="group-head">Nicht gebraucht oder falsch?</div>
        <div class="group">
          ${cur === '-' ? '' : `<button class="row tint" data-mp="ignore">Für die Suche ignorieren</button>`}
          ${nRec ? `<button class="row danger" data-mp="remove">${removeLabel}</button>` : ''}
        </div>
        <p class="group-foot">Ignorieren: Die Zutat bleibt im Rezept stehen, zählt aber nie als fehlend. Entfernen: Die Zeile wird aus ${w.editor || w.rid || nRec <= 1 ? 'dem Rezept' : 'den Rezepten'} gelöscht.</p>
        <div class="group-head">Gehört zu einer vorhandenen Zutat</div>
        <input class="ai-url" id="mp-q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Zutat suchen, z. B. Hähnchen">
        <div class="chip-box" id="mp-hits"></div>
        <div class="group-head">Oder als neue Zutat anlegen</div>
        <div class="group"><div class="field"><input class="left" id="mp-name" value="${esc(mineSame || raw)}" autocomplete="off" aria-label="Name der Zutat"></div></div>
        <div class="group-head sub">Kategorie im Vorrat</div>
        <div class="chip-box" id="mp-cats"></div>
        <div class="d-actions"><button class="btn full" data-mp="create">${icon('plus')}Als neue Zutat anlegen</button></div>
        <p class="group-foot">Die App merkt sich das für alle Rezepte, auch für künftige, und gleicht es zwischen deinen Geräten ab.</p>
      </div>`, () => { mapCtx = null; });
    renderMapHits(); renderMapCats();
  }
  function renderMapHits() {
    const box = $('#mp-hits'); if (!box || !mapCtx) return;
    const q = norm($('#mp-q').value);
    let hits;
    if (q) {
      hits = ingTargets().filter((n) => norm(n).includes(q));
      const r = Core.resolve($('#mp-q').value);
      if (r.known && !hits.includes(r.key)) hits.unshift(r.key);
      hits = hits.slice(0, 24);
    } else hits = mapGuess(mapCtx.raw);
    box.innerHTML = hits.length
      ? hits.map((n) => `<button class="chip" data-mpto="${esc(n)}">${esc(n)}</button>`).join('')
      : `<span class="chip-hint">${q ? 'Keine passende Zutat. Leg sie unten als neue Zutat an.' : 'Tippe oben einen Namen ein, z. B. „Hähnchen“.'}</span>`;
  }
  function renderMapCats() {
    const box = $('#mp-cats'); if (!box || !mapCtx) return;
    box.innerHTML = PANTRY_CATS.map((c) => `<button class="chip ${mapCtx.cat === c ? 'on' : ''}" data-mpcat="${esc(c)}">${esc(c)}</button>`).join('');
  }
  function mappingChanged(msg) {
    Core.setUser(aliases, myIngs);
    save();
    const after = mapCtx && mapCtx.after;
    closeTop(() => { if (msg) toast(msg); if (after) after(); renderView(); if (detail) renderDetail(); renderCatPage(); });
  }
  $('#sheet2').addEventListener('input', (e) => { if (e.target.id === 'mp-q') renderMapHits(); });
  $('#sheet2').addEventListener('click', (e) => {
    if (!mapCtx) return;
    const b = e.target.closest('[data-mp],[data-mpto],[data-mpcat]'); if (!b) return;
    const { raw, low } = mapCtx;
    if (b.dataset.mpcat) { mapCtx.cat = b.dataset.mpcat; return renderMapCats(); }
    if (b.dataset.mpto) {
      const to = b.dataset.mpto;
      if (Core.lowKey(to) === low) { toast('Das ist dieselbe Zutat'); return; }
      aliases[low] = to;
      return mappingChanged(`„${raw}“ zählt jetzt als ${to}`);
    }
    const a = b.dataset.mp;
    if (a === 'cancel') return closeTop();
    if (a === 'ignore') {
      aliases[low] = '-';
      const mine = Object.keys(myIngs).find((n) => Core.lowKey(n) === low);
      if (mine) { delete myIngs[mine]; pantry.delete(mine); soon.delete(mine); }
      return mappingChanged(`„${raw}“ wird für die Suche ignoriert`);
    }
    if (a === 'remove') {
      const w = mapCtx.where;
      if (w.editor) {
        const ta = $('#ed-ings');
        if (ta) { ta.value = ta.value.split('\n').filter((l) => !lineIs(l.trim(), low)).join('\n'); sheetDirty = true; }
        return closeTop(() => { renderRecog(); toast(`„${raw}“ entfernt – zum Speichern auf „Sichern“ tippen`); });
      }
      const hit = w.rid ? own.filter((r) => r.id === w.rid) : own.filter((r) => r.ings.some((l) => lineIs(l, low)));
      const what = hit.length === 1 ? `aus „${hit[0].title}“` : `aus ${hit.length} Rezepten`;
      actionSheet(`„${raw}“ ${what} entfernen?`, [{ label: 'Entfernen', danger: true, fn: () => {
        const ids = new Set(hit.map((r) => r.id));
        own = own.map((r) => (ids.has(r.id) ? { ...r, ings: r.ings.filter((l) => !lineIs(l, low)) } : r));
        mappingChanged(`„${raw}“ ${what} entfernt`);
      } }]);
      return;
    }
    if (a === 'unmap') {
      delete aliases[low];
      const mine = Object.keys(myIngs).find((n) => Core.lowKey(n) === low);
      if (mine) {
        delete myIngs[mine];
        for (const [k, v] of Object.entries(aliases)) if (v === mine) delete aliases[k];
        pantry.delete(mine); soon.delete(mine);
      }
      return mappingChanged(`Zuordnung für „${raw}“ aufgehoben`);
    }
    if (a === 'create') {
      const name = cap($('#mp-name').value.trim().replace(/\s+/g, ' '));
      if (!name) { toast('Bitte einen Namen eingeben'); $('#mp-name').focus(); return; }
      const known = ingTargets().find((n) => Core.lowKey(n) === Core.lowKey(name));
      if (known && !myIngs[known]) {
        if (Core.lowKey(known) === low) { toast('Diese Zutat gibt es schon'); return; }
        aliases[low] = known;
        return mappingChanged(`„${raw}“ zählt jetzt als ${known}`);
      }
      if (!mapCtx.cat) { toast('Bitte eine Kategorie wählen'); return; }
      myIngs[known || name] = { cat: mapCtx.cat };
      if (Core.lowKey(name) !== low) aliases[low] = known || name; else delete aliases[low];
      return mappingChanged(`„${known || name}“ steht jetzt im Vorrat unter ${mapCtx.cat}`);
    }
  });

  // Übersicht: alle nicht erkannten Zutaten aus allen Rezepten und die eigenen Zuordnungen.
  function unknownIngs() {
    const m = new Map();
    for (const r of all()) for (const l of r.ings) {
      if (Core.isHead(l)) continue;
      const res = Core.resolve(l);
      if (res.known) continue;
      const e = m.get(Core.lowKey(res.key)) || { name: res.key, ids: new Set() };
      e.ids.add(r.id); m.set(Core.lowKey(res.key), e);
    }
    return [...m.values()].sort((a, b) => b.ids.size - a.ids.size || a.name.localeCompare(b.name, 'de'));
  }
  function openIngManager(refresh) {
    const list = unknownIngs();
    const maps = Object.entries(aliases).sort((a, b) => a[0].localeCompare(b[0], 'de'));
    const mine = Object.entries(myIngs).sort((a, b) => a[0].localeCompare(b[0], 'de'));
    const rowsU = list.map((u) => `<button class="row" data-im-map="${esc(u.name)}"><span class="row-main"><span class="row-title">${esc(u.name)}</span><span class="row-sub">${u.ids.size === 1 ? 'in 1 Rezept' : `in ${u.ids.size} Rezepten`}</span></span><span class="row-trail">Zuordnen</span>${icon('chev', 'chev')}</button>`).join('');
    const rowsM = maps.map(([k, v]) => `<button class="row" data-im-map="${esc(cap(k))}"><span class="row-main row-title">${esc(cap(k))}</span><span class="row-trail">${v === '-' ? 'ignoriert' : esc(v)}</span>${icon('chev', 'chev')}</button>`).join('');
    const rowsI = mine.map(([k, v]) => `<button class="row" data-im-map="${esc(k)}"><span class="row-main row-title">${esc(k)}</span><span class="row-trail">${esc(v.cat)}</span>${icon('chev', 'chev')}</button>`).join('');
    const html = `
      <div class="sheet-bar">
        <button class="l" data-chg="close">Fertig</button>
        <h2>Zutaten zuordnen</h2>
        <span></span>
      </div>
      <div class="sheet-body" id="ingman">
        <div class="group-head">Nicht erkannt · ${list.length}</div>
        ${list.length ? `<div class="group">${rowsU}</div>
        <p class="group-foot">Diese Zutaten zählen in den Vorschlägen immer als „fehlt“. Ordne sie einer vorhandenen Zutat zu oder leg sie als neue Zutat an.</p>`
          : `<div class="group"><div class="row"><span class="row-main row-sub">Alle Zutaten in deinen Rezepten werden erkannt.</span></div></div>`}
        ${maps.length ? `<div class="group-head">Deine Zuordnungen</div><div class="group">${rowsM}</div>` : ''}
        ${mine.length ? `<div class="group-head">Eigene Zutaten</div><div class="group">${rowsI}</div><p class="group-foot">Eigene Zutaten stehen im Vorrat in ihrer Kategorie.</p>` : ''}
      </div>`;
    if (refresh) { if ($('#ingman')) { const y = $('#ingman').scrollTop; $('#sheet-panel').innerHTML = html; $('#ingman').scrollTop = y; } }
    else openSheet(html);
  }
  $('#sheet-panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-im-map]');
    if (b) { openMapper(b.dataset.imMap, () => openIngManager(true)); return; }
    const u = e.target.closest('[data-recog]');
    if (u) openMapper(u.dataset.recog, renderRecog, { editor: true });
  });

  // ----- Editor -----
  let edit = null; // {base, photoBlob, photoRemoved}
  function openEditor(base = null, notice = '') {
    const r = base || { id: null, title: '', cats: [], time: null, serv: 2, ings: [], steps: [], desc: '', photo: false };
    edit = { base: r, cats: (r.cats || []).filter((id) => catName(id)), photoBlob: null, photoRemoved: false };
    sheetDirty = !!notice;
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-ed="cancel">Abbrechen</button>
        <h2>${r.id ? 'Rezept bearbeiten' : 'Neues Rezept'}</h2>
        <button class="r" data-ed="save">Sichern</button>
      </div>
      <div class="sheet-body" id="ed">
        ${notice ? `<div class="notice">${notice}</div>` : ''}
        <div class="group-head">Allgemein</div>
        <div class="group">
          <div class="field"><input class="left" id="ed-title" placeholder="Titel" value="${esc(r.title)}" autocomplete="off"></div>
          <div class="field"><label for="ed-time">Zeit (Min)</label><input id="ed-time" type="number" inputmode="numeric" min="0" placeholder="–" value="${r.time ?? ''}"></div>
          <div class="field"><label for="ed-serv">Portionen</label><input id="ed-serv" type="number" inputmode="numeric" min="1" placeholder="–" value="${r.serv ?? ''}"></div>
        </div>
        <div class="group-head">Kategorien</div>
        <div id="ed-cats"></div>
        <div class="group-head">Beschreibung (optional)</div>
        <textarea class="area small" id="ed-desc" placeholder="Ein, zwei Sätze zum Rezept – z. B. woher es kommt">${esc(r.desc || '')}</textarea>
        <div class="group-head">Zutaten</div>
        <textarea class="area" id="ed-ings" placeholder="Eine Zutat pro Zeile, z. B.&#10;200 g Nudeln&#10;1 Zwiebel&#10;100 ml Sahne">${esc(r.ings.join('\n'))}</textarea>
        <div class="recog" id="ed-recog"></div>
        <div class="group-head">Zubereitung</div>
        <textarea class="area" id="ed-steps" placeholder="Ein Schritt pro Zeile">${esc(r.steps.join('\n'))}</textarea>
        <p class="group-foot">Jede Zeile wird ein Schritt im Kochmodus. Zwischenüberschriften bei den Zutaten mit Doppelpunkt am Ende, z. B. „Für die Sauce:“.</p>
        <div class="group-head">Foto (optional)</div>
        <div class="group"><div class="row photo-pick" id="ed-photo"></div></div>
      </div>`, () => { edit = null; });
    renderRecog(); renderEdPhoto(); renderEdCats();
  }
  function renderEdCats() { const box = $('#ed-cats'); if (box && edit) box.innerHTML = catChips(edit.cats, 'data-edc'); }
  function renderRecog() {
    const lines = $('#ed-ings').value.split('\n').map((l) => l.trim()).filter(Boolean);
    $('#ed-recog').innerHTML = lines.length
      ? lines.filter((l) => !Core.isHead(l)).map((l) => { const r = Core.resolve(l); return r.ignored ? `<button type="button" class="unk ign" data-recog="${esc(r.key)}">${esc(r.key)}</button>` : r.known ? `<span>${esc(r.key)}</span>` : `<button type="button" class="unk" data-recog="${esc(r.key)}">${esc(r.key)}</button>`; }).join('') + `<span class="unk hint">Grün = für die Suche erkannt.${lines.some((l) => !Core.isHead(l) && !Core.resolve(l).known) ? ' Graue antippen zum Zuordnen.' : ''}</span>`
      : '';
  }
  async function renderEdPhoto() {
    const box = $('#ed-photo'); if (!box || !edit) return;
    let url = null;
    if (edit.photoBlob) url = URL.createObjectURL(edit.photoBlob);
    else if (edit.base.photo && edit.base.id && !edit.photoRemoved) url = await photoUrl(edit.base.id);
    const sketch = edit.base.sketch && IMGS.has(edit.base.sketch) ? `img/r/${edit.base.sketch}.webp` : null;
    const b = (a, t, red) => `<button class="btn plain" data-ed="${a}" style="min-height:38px;font-size:15px${red ? ';color:var(--red)' : ''}">${t}</button>`;
    box.innerHTML = url
      ? `<img src="${url}" alt=""><span class="row-main"></span>${b('photo', 'Ändern')}${b('nophoto', 'Entfernen', true)}`
      : sketch
        ? `<img class="sk" src="${sketch}" alt=""><span class="row-main row-sub">Zeichnung</span>${b('photo', 'Eigenes Foto')}`
        : `<span class="ico-box">${icon('photo')}</span><span class="row-main row-title">Kein Foto</span>${b('photo', 'Foto wählen')}`;
  }
  $('#sheet-panel').addEventListener('input', (e) => {
    sheetDirty = true;
    if (e.target.id === 'ed-ings') renderRecogDebounced();
  });
  const renderRecogDebounced = debounce(renderRecog, 250);
  $('#sheet-panel').addEventListener('click', (e) => {
    if (edit) {
      const c = e.target.closest('[data-edc]');
      if (c) { const id = c.dataset.edc; edit.cats = edit.cats.includes(id) ? edit.cats.filter((x) => x !== id) : [...edit.cats, id]; sheetDirty = true; renderEdCats(); return; }
      if (e.target.closest('[data-edc-new]')) { newCatInline($('#ed-cats'), (id) => { if (!edit.cats.includes(id)) edit.cats.push(id); sheetDirty = true; renderEdCats(); }); return; }
    }
    const b = e.target.closest('[data-ed]'); if (!b) return;
    const a = b.dataset.ed;
    if (a === 'cancel') return requestCloseSheet();
    if (a === 'photo') return $('#file-photo').click();
    if (a === 'nophoto') { edit.photoBlob = null; edit.photoRemoved = true; sheetDirty = true; renderEdPhoto(); return; }
    if (a === 'save') saveEditor();
  });
  $('#file-photo').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || !edit) return;
    try { edit.photoBlob = await shrinkPhoto(f); edit.photoRemoved = false; sheetDirty = true; renderEdPhoto(); } catch { toast('Foto konnte nicht geladen werden'); }
  });

  async function saveEditor() {
    const title = $('#ed-title').value.trim();
    const ings = $('#ed-ings').value.split('\n').map((l) => l.replace(/^[\s•·\-–*]+/, '').trim()).filter(Boolean);
    const steps = $('#ed-steps').value.split('\n').map((l) => l.replace(/^\s*\d{1,2}[.)]\s+/, '').trim()).filter(Boolean);
    if (!title) { toast('Bitte einen Titel eingeben'); $('#ed-title').focus(); return; }
    if (!ings.length) { toast('Bitte mindestens eine Zutat eintragen'); $('#ed-ings').focus(); return; }
    const num = (v) => { const n = parseInt(v, 10); return n > 0 ? n : null; };
    const isNew = !edit.base.id;
    const id = edit.base.id || 'u' + uid();
    let photo = !!edit.base.photo && !edit.photoRemoved;
    if (edit.photoBlob) { await photoPut(id, edit.photoBlob); photoUrls.delete(id); photo = true; }
    else if (edit.photoRemoved && edit.base.id) await photoDel(id);
    const prev = own.find((x) => x.id === id) || {};
    const { cat: _old, own: _o, ...keep } = prev;
    const rec = { ...keep, id, title, cats: edit.cats.filter((c) => catName(c)), time: num($('#ed-time').value), serv: num($('#ed-serv').value), ings, steps, desc: $('#ed-desc').value.trim(), photo };
    if (isNew) own.unshift(rec); else own = own.map((x) => (x.id === id ? rec : x));
    save();
    sheetDirty = false;
    closeTop(() => {
      toast('Rezept gesichert');
      if (detail) { detail = { id, serv: rec.serv }; renderDetail(); $('#detail').scrollTop = 0; }
      else if (isNew) openDetail(id);
      renderCatPage(); renderView();
    });
  }

  // ----- Import: KI-Erkennung aus Fotos (Gemini) oder Text einfügen (Live Text) -----
  let aiFiles = [], aiThumbs = [], aiAbort = null, urlAbort = null;
  function openImport() {
    sheetDirty = false;
    aiFiles = []; aiThumbs.forEach((u) => URL.revokeObjectURL(u)); aiThumbs = [];
    const hasKey = !!AI.getKey();
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-im="cancel">Abbrechen</button>
        <h2>Rezept übernehmen</h2>
        <span></span>
      </div>
      <div class="sheet-body">
        ${hasKey ? `
        <div class="group-head">Mit KI aus einem Link</div>
        <div class="ai-card">
          <p>Kopiere den Link einer Rezeptseite, z. B. von Chefkoch, und füge ihn hier ein. Die KI ruft die Seite auf und holt das Rezept heraus.</p>
          <input class="ai-url" id="ai-url" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://www.chefkoch.de/rezepte/…">
          <div class="ai-status" id="url-status" hidden></div>
          <div class="ai-btns" id="url-btns">
            <button class="btn full" data-im="url-run">${icon('done')}Rezept holen</button>
            <button class="btn plain full" data-im="url-paste">${icon('paste')}Link einfügen</button>
          </div>
        </div>
        <div class="group-head">Mit KI aus Fotos</div>
        <div class="ai-card">
          <p>Wähle einen oder mehrere Screenshots bzw. Fotos <b>eines</b> Rezepts, z. B. von Chefkoch oder aus einem Kochbuch. Bei langen Rezepten einfach alle Screenshots von oben nach unten auswählen.</p>
          <div class="ai-thumbs" id="ai-thumbs"></div>
          <div class="ai-status" id="ai-status" hidden></div>
          <div class="ai-btns" id="ai-btns"></div>
        </div>
        <p class="group-foot">Links und Fotos werden zur Erkennung an Google Gemini geschickt. Danach prüfst du das Ergebnis, bevor es gesichert wird.</p>` : `
        <div class="group-head">Mit KI aus Fotos oder Links</div>
        <div class="ai-card">
          <p>Die KI liest Titel, Portionen, Zeit, alle Zutaten und die Zubereitung direkt aus einem Foto, einem Screenshot oder dem Link einer Rezeptseite. Dafür brauchst du einmal einen kostenlosen Schlüssel von Google.</p>
          <div class="ai-btns"><button class="btn full" data-im="setup">${icon('gear')}KI-Erkennung einrichten</button></div>
        </div>`}
        <div class="group-head">Oder Text einfügen</div>
        <ol class="howto">
          <li><span>Öffne das Foto in der <b>Fotos</b>-App, halte den Finger auf den Text und tippe auf <b>Alle auswählen</b> → <b>Kopieren</b>.</span></li>
          <li><span>Komm zurück und tippe auf <b>Einfügen</b>. Das klappt auch mit Text von Webseiten.</span></li>
        </ol>
        <div class="d-actions"><button class="btn plain full" data-im="paste">${icon('paste')}Einfügen</button></div>
        <textarea class="area" id="im-text" placeholder="Oder hier hineintippen bzw. einfügen …" style="min-height:160px"></textarea>
        <div class="d-actions"><button class="btn plain full" data-im="next">Text übernehmen</button></div>
      </div>`, () => { if (aiAbort) aiAbort.abort(); aiAbort = null; if (urlAbort) urlAbort.abort(); urlAbort = null; });
    if (hasKey) renderAiPick();
  }
  function renderAiPick() {
    const box = $('#ai-thumbs'); if (!box) return;
    box.innerHTML = aiThumbs.map((u, i) => `<div class="ai-thumb"><img src="${u}" alt=""><span>${i + 1}</span><button data-im="rm" data-i="${i}" aria-label="Foto entfernen">${icon('x')}</button></div>`).join('');
    const n = aiFiles.length;
    $('#ai-btns').innerHTML = n
      ? `<button class="btn full" data-im="run">${icon('done')}Rezept erkennen</button>
         ${n < AI.MAX_IMAGES ? `<button class="btn plain full" data-im="pick">${icon('plus')}Weitere Fotos</button>` : ''}`
      : `<button class="btn full" data-im="pick">${icon('photo')}Fotos auswählen</button>`;
  }
  $('#file-ai').addEventListener('change', (e) => {
    const files = [...e.target.files].filter((f) => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
    e.target.value = '';
    if (!files.length || !$('#ai-thumbs')) return;
    const room = AI.MAX_IMAGES - aiFiles.length;
    if (files.length > room) toast(`Höchstens ${AI.MAX_IMAGES} Fotos pro Rezept`);
    for (const f of files.slice(0, room)) { aiFiles.push(f); aiThumbs.push(URL.createObjectURL(f)); }
    sheetDirty = true;
    renderAiPick();
  });
  function aiBusy(on, text) {
    const st = $('#ai-status'); if (!st) return;
    st.hidden = !on && !text;
    st.className = 'ai-status' + (on ? ' busy' : ' err');
    st.innerHTML = on ? `<span class="spin"></span><span>${esc(text)}</span>` : esc(text || '');
    $$('#ai-thumbs button').forEach((b) => { b.disabled = on; });
    $('#ai-btns').innerHTML = on ? `<button class="btn plain full" data-im="stop">Abbrechen</button>` : '';
    if (!on) renderAiPick();
  }
  async function runAi() {
    if (!aiFiles.length || aiAbort) return;
    aiAbort = new AbortController();
    const t0 = Date.now();
    aiBusy(true, 'Fotos werden vorbereitet …');
    try {
      const r = await AI.extract(aiFiles, {
        signal: aiAbort.signal,
        cats: ['Rezept'],
        onStatus: (s, model, n, of, ms) => {
          if (s === 'ai') aiBusy(true, 'Die KI liest das Rezept …');
          if (s === 'slow') aiBusy(true, 'Google braucht gerade länger als sonst …');
          if (s === 'try') aiBusy(true, `Google ist ausgelastet – Versuch mit ${model.replace('gemini-', 'Gemini ')}${n > 1 ? ` (Runde ${n}/${of})` : ''} …`);
          if (s === 'wait') aiBusy(true, `Alle Gemini-Modelle sind gerade ausgelastet. Neuer Anlauf in ${Math.round(ms / 1000)} Sekunden (Runde ${n}/${of}) …`);
        }
      });
      aiAbort = null;
      const known = r.ings.filter((l) => Core.resolve(l).known).length;
      const notice = `<b>Von der KI erkannt:</b> ${r.ings.length} Zutaten (${known} davon für die Suche), ${r.steps.length} Schritte${r.serv ? `, ${r.serv} Portionen` : ''}${r.time ? `, ${r.time} Min` : ''}. Bitte kurz mit dem Foto vergleichen und dann sichern.${r.paraphrased ? '<br>Die Zubereitung wurde in eigenen Worten zusammengefasst.' : ''}`;
      sheetDirty = false;
      closeTop(() => openEditor({ id: null, title: r.title, cats: [], time: r.time, serv: r.serv, ings: r.ings, steps: r.steps, photo: false }, notice));
      console.info('KI-Erkennung', r.model, Date.now() - t0, 'ms');
    } catch (err) {
      aiAbort = null;
      if (err && err.name === 'AbortError') { aiBusy(false, ''); return; }
      aiBusy(false, (err && err.message) || 'Die Erkennung hat nicht geklappt.');
      if (err && err.details) $('#ai-status').insertAdjacentHTML('beforeend', `<small class="ai-log">${esc(err.details)}</small>`);
      if (err && err.code === 'key') $('#ai-btns').insertAdjacentHTML('beforeend', `<button class="btn plain full" data-im="setup">${icon('gear')}Schlüssel ändern</button>`);
    }
  }
  function urlBusy(on, text) {
    const st = $('#url-status'); if (!st) return;
    st.hidden = !on && !text;
    st.className = 'ai-status' + (on ? ' busy' : ' err');
    st.innerHTML = on ? `<span class="spin"></span><span>${esc(text)}</span>` : esc(text || '');
    $('#ai-url').disabled = on;
    $('#url-btns').innerHTML = on
      ? `<button class="btn plain full" data-im="url-stop">Abbrechen</button>`
      : `<button class="btn full" data-im="url-run">${icon('done')}Rezept holen</button>
         <button class="btn plain full" data-im="url-paste">${icon('paste')}Link einfügen</button>`;
  }
  async function runUrl(link) {
    if (urlAbort || aiAbort) return;
    const inp = $('#ai-url'); if (!inp) return;
    const raw = link != null ? link : inp.value;
    if (!raw.trim()) { toast('Bitte zuerst einen Link einfügen'); inp.focus(); return; }
    const url = AI.normUrl(raw);
    if (!url) { urlBusy(false, 'Das ist kein gültiger Link. Er sollte mit https:// beginnen.'); return; }
    inp.value = url; sheetDirty = true;
    urlAbort = new AbortController();
    const t0 = Date.now();
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* egal */ }
    urlBusy(true, `Die KI ruft ${host || 'die Seite'} auf und liest das Rezept …`);
    try {
      const r = await AI.extractUrl(url, {
        signal: urlAbort.signal,
        cats: ['Rezept'],
        timeout: 75000,
        onStatus: (s, model, n, of, ms) => {
          if (s === 'slow') urlBusy(true, 'Google braucht gerade länger als sonst …');
          if (s === 'try') urlBusy(true, `Google ist ausgelastet – Versuch mit ${model.replace('gemini-', 'Gemini ')}${n > 1 ? ` (Runde ${n}/${of})` : ''} …`);
          if (s === 'wait') urlBusy(true, `Alle Gemini-Modelle sind gerade ausgelastet. Neuer Anlauf in ${Math.round(ms / 1000)} Sekunden (Runde ${n}/${of}) …`);
        }
      });
      urlAbort = null;
      const known = r.ings.filter((l) => Core.resolve(l).known).length;
      const notice = `<b>Von der KI erkannt:</b> ${r.ings.length} Zutaten (${known} davon für die Suche), ${r.steps.length} Schritte${r.serv ? `, ${r.serv} Portionen` : ''}${r.time ? `, ${r.time} Min` : ''}. Bitte kurz mit der Webseite vergleichen und dann sichern.${r.paraphrased ? '<br>Die Zubereitung wurde in eigenen Worten zusammengefasst.' : ''}`;
      sheetDirty = false;
      closeTop(() => openEditor({ id: null, title: r.title, cats: [], time: r.time, serv: r.serv, ings: r.ings, steps: r.steps, desc: 'Quelle: ' + r.url, photo: false }, notice));
      console.info('KI-Link', r.model, Date.now() - t0, 'ms');
    } catch (err) {
      urlAbort = null;
      if (err && err.name === 'AbortError') { urlBusy(false, ''); return; }
      urlBusy(false, (err && err.message) || 'Das Rezept konnte nicht geholt werden.');
      if (err && err.details) $('#url-status').insertAdjacentHTML('beforeend', `<small class="ai-log">${esc(err.details)}</small>`);
      if (err && err.code === 'key') $('#url-btns').insertAdjacentHTML('beforeend', `<button class="btn plain full" data-im="setup">${icon('gear')}Schlüssel ändern</button>`);
    }
  }
  $('#sheet-panel').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'ai-url') { e.preventDefault(); e.target.blur(); runUrl(); }
  });
  $('#sheet-panel').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-im]'); if (!b) return;
    const a = b.dataset.im;
    if (a === 'cancel') return requestCloseSheet();
    if (a === 'pick') return $('#file-ai').click();
    if (a === 'rm') {
      const i = +b.dataset.i; URL.revokeObjectURL(aiThumbs[i]);
      aiFiles.splice(i, 1); aiThumbs.splice(i, 1);
      const st = $('#ai-status'); if (st) st.hidden = true;
      return renderAiPick();
    }
    if (a === 'run') return runAi();
    if (a === 'url-run') return runUrl();
    if (a === 'url-stop') { if (urlAbort) urlAbort.abort(); return; }
    if (a === 'url-paste') {
      try {
        const t = await navigator.clipboard.readText();
        if (!AI.normUrl(t)) { toast(t.trim() ? 'In der Zwischenablage ist kein Link' : 'Die Zwischenablage ist leer'); return; }
        $('#ai-url').value = AI.normUrl(t); sheetDirty = true; runUrl();
      } catch {
        $('#ai-url').focus();
        toast('Halte ins Feld und tippe auf „Einfügen“');
      }
      return;
    }
    if (a === 'stop') { if (aiAbort) aiAbort.abort(); return; }
    if (a === 'setup') { sheetDirty = false; return closeTop(() => openKeySheet(true)); }
    if (a === 'paste') {
      try {
        const t = await navigator.clipboard.readText();
        if (!t.trim()) { toast('Die Zwischenablage ist leer'); return; }
        $('#im-text').value = t; sheetDirty = true; importNext();
      } catch {
        $('#im-text').focus();
        toast('Halte ins Textfeld und tippe auf „Einfügen“');
      }
      return;
    }
    if (a === 'next') importNext();
  });

  // ----- Gemini-Schlüssel einrichten -----
  function openKeySheet(backToImport = false) {
    sheetDirty = false;
    const has = !!AI.getKey();
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-key="cancel">Abbrechen</button>
        <h2>KI-Erkennung</h2>
        <button class="r" data-key="save">Sichern</button>
      </div>
      <div class="sheet-body">
        <div class="group-head">So bekommst du den Schlüssel</div>
        <ol class="howto">
          <li><span>Öffne <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> und melde dich mit deinem Google-Konto an.</span></li>
          <li><span>Tippe auf <b>API-Schlüssel erstellen</b> (oder nimm einen vorhandenen) und kopiere ihn.</span></li>
          <li><span>Füge ihn hier ein und tippe auf <b>Sichern</b>. Die App prüft ihn kurz.</span></li>
        </ol>
        <div class="group-head">Gemini-API-Schlüssel</div>
        <div class="group"><div class="field"><input class="left" id="key-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? 'Gespeichert – zum Ändern neu einfügen' : 'Schlüssel einfügen'}"></div></div>
        <div class="d-actions"><button class="btn plain full" data-key="paste">${icon('paste')}Einfügen</button></div>
        <div class="ai-status" id="key-status" hidden></div>
        <p class="group-foot">Der Schlüssel bleibt nur auf diesem Gerät. Er ist nicht im Backup – auf dem iPad trägst du ihn einmal separat ein. Fotos, die du erkennen lässt, werden an Google geschickt.</p>
        ${has ? `<div class="group" style="margin-top:22px"><button class="row danger" data-key="remove">Schlüssel entfernen</button></div>` : ''}
      </div>`);
    openKeySheet.back = backToImport;
  }
  function keyStatus(text, busy) {
    const st = $('#key-status'); if (!st) return;
    st.hidden = !text; st.className = 'ai-status' + (busy ? ' busy' : text && text.startsWith('✓') ? ' ok' : ' err');
    st.innerHTML = busy ? `<span class="spin"></span><span>${esc(text)}</span>` : esc(text || '');
  }
  $('#sheet-panel').addEventListener('input', (e) => { if (e.target.id === 'key-in') keyStatus(''); });
  $('#sheet-panel').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-key]'); if (!b) return;
    const a = b.dataset.key;
    if (a === 'cancel') return closeTop();
    if (a === 'paste') {
      try { const t = (await navigator.clipboard.readText()).trim(); if (t) { $('#key-in').value = t; keyStatus(''); } else toast('Die Zwischenablage ist leer'); }
      catch { $('#key-in').focus(); toast('Halte ins Feld und tippe auf „Einfügen“'); }
      return;
    }
    if (a === 'remove') {
      return actionSheet('Schlüssel von diesem Gerät entfernen?', [{ label: 'Entfernen', danger: true, fn: () => { AI.setKey(''); closeTop(() => { toast('Schlüssel entfernt'); if (!$('#v-more').hidden) renderMore(); }); } }]);
    }
    if (a === 'save') {
      const k = ($('#key-in').value || '').replace(/\s+/g, '');
      if (!k) { if (AI.getKey()) return closeTop(); keyStatus('Bitte zuerst den Schlüssel einfügen.'); return; }
      keyStatus('Schlüssel wird geprüft …', true);
      b.disabled = true;
      try {
        await AI.testKey(k);
        AI.setKey(k);
        const back = openKeySheet.back;
        closeTop(() => {
          toast('KI-Erkennung ist eingerichtet');
          if (back) openImport();
          if (!$('#v-more').hidden) renderMore();
        });
      } catch (err) {
        keyStatus((err && err.message) || 'Der Schlüssel konnte nicht geprüft werden.');
      } finally { b.disabled = false; }
    }
  });

  function importNext() {
    const text = $('#im-text').value;
    if (!text.trim()) { toast('Bitte zuerst Text einfügen'); return; }
    // Nur ein Link eingefügt? Dann über die KI holen (falls eingerichtet).
    if (text.trim().split(/\s+/).length === 1 && AI.normUrl(text)) {
      if ($('#ai-url')) { $('#ai-url').value = AI.normUrl(text); $('#im-text').value = ''; $('#ai-url').scrollIntoView({ block: 'center', behavior: 'smooth' }); runUrl(); return; }
      toast('Für Links die KI-Erkennung einrichten'); return;
    }
    const p = Core.parseRecipeText(text);
    if (!p.ings.length && !p.steps.length) { toast('Darin wurde kein Rezept erkannt'); return; }
    const known = p.ings.filter((l) => Core.resolve(l).known).length;
    const notice = `<b>Erkannt:</b> ${p.ings.length} Zutaten (${known} davon für die Suche), ${p.steps.length} Schritte. Bitte kurz prüfen und dann sichern.`;
    sheetDirty = false;
    closeTop(() => openEditor({ id: null, title: p.title, cats: [], time: p.time, serv: p.serv, ings: p.ings, steps: p.steps, photo: false }, notice));
  }

  // =====================================================================
  // „Gekocht!“: Vorrat abziehen, Bewertung, Notiz
  // =====================================================================
  let cooked = null; // {r, log, used:Set, rating}
  function openCooked(r, log) {
    const h = hist[r.id] || {};
    const usable = [...new Set(Core.match(r, pantry).items.filter((i) => i.have && !i.basic).map((i) => i.key))];
    cooked = { r, log, used: new Set(), rating: h.rating || 0, usable };
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-ck="cancel">Abbrechen</button>
        <h2>${log ? 'Gekocht' : 'Notizen'}</h2>
        <button class="r" data-ck="save">Sichern</button>
      </div>
      <div class="sheet-body">
        ${log ? `<div class="notice"><b>Guten Appetit!</b> „${esc(r.title)}“ wird in deinem Verlauf gespeichert.</div>` : ''}
        ${log && usable.length ? `
          <div class="group-head">Was ist jetzt aufgebraucht?</div>
          <div class="group" id="ck-used"></div>
          <p class="group-foot">Abgehakte Zutaten werden aus deinem Vorrat entfernt.</p>` : ''}
        <div class="group-head">Bewertung</div>
        <div class="group"><div class="row rate" id="ck-stars"></div></div>
        <div class="group-head">Notiz</div>
        <textarea class="area" id="ck-note" placeholder="z. B. weniger Salz, doppelt Soße machen" style="min-height:110px">${esc(h.note || '')}</textarea>
      </div>`, () => { cooked = null; });
    renderCookedParts();
  }
  function renderCookedParts() {
    if (!cooked) return;
    const u = $('#ck-used');
    if (u) u.innerHTML = cooked.usable.map((k) => `<button class="row ing ${cooked.used.has(k) ? 'have' : ''}" data-ck="use" data-k="${esc(k)}">
        <span class="mark">${icon('check')}</span><span class="row-main"><span class="row-title">${esc(k)}</span></span>${soon.has(k) ? '<span class="tag"><span class="soon-tag">muss weg</span></span>' : ''}</button>`).join('');
    $('#ck-stars').innerHTML = [1, 2, 3, 4, 5].map((n) => `<button class="star ${n <= cooked.rating ? 'on' : ''}" data-ck="star" data-n="${n}" aria-label="${n} Sterne">${icon('star')}</button>`).join('') +
      `<span class="rate-txt">${['Ohne Bewertung', 'Naja', 'Ganz okay', 'Gut', 'Sehr gut', 'Super!'][cooked.rating]}</span>`;
  }
  $('#sheet-panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ck]'); if (!b || !cooked) return;
    const a = b.dataset.ck;
    if (a === 'cancel') return requestCloseSheet();
    if (a === 'use') { const k = b.dataset.k; cooked.used.has(k) ? cooked.used.delete(k) : cooked.used.add(k); sheetDirty = true; renderCookedParts(); return; }
    if (a === 'star') { const n = +b.dataset.n; cooked.rating = cooked.rating === n ? 0 : n; sheetDirty = true; renderCookedParts(); return; }
    if (a === 'save') {
      const { r, log, used, rating } = cooked;
      const old = hist[r.id] || { log: [] };
      const note = $('#ck-note').value.trim();
      hist[r.id] = { log: log ? [...(old.log || []), Date.now()] : (old.log || []), rating, note };
      if (!hist[r.id].log.length && !rating && !note) delete hist[r.id];
      for (const k of used) { pantry.delete(k); soon.delete(k); }
      save(); sheetDirty = false;
      const n = used.size;
      closeTop(() => {
        toast(log ? (n ? `Gespeichert · ${n} ${n === 1 ? 'Zutat' : 'Zutaten'} aus dem Vorrat` : 'Als gekocht gespeichert') : 'Notiz gespeichert');
        renderDetail(); renderView();
      });
    }
  });

  // =====================================================================
  // Wochenplan
  // =====================================================================
  let weekOff = 0;
  function weekStart(off) { const d = today0(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off * 7); return d; }
  const dayLabel = (d) => {
    const diff = Math.round((d - today0()) / 864e5);
    return diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : DAYS[d.getDay()];
  };
  function cookedOn(rid, iso) { return (hist[rid] && hist[rid].log || []).some((t) => isoDay(new Date(t)) === iso); }

  function renderPlan() {
    const start = weekStart(weekOff), end = addDays(start, 6), todayIso = isoDay(today0());
    const label = weekOff === 0 ? 'Diese Woche' : weekOff === 1 ? 'Nächste Woche' : weekOff === -1 ? 'Letzte Woche' : `KW ${kw(start)}`;
    let html = `
      <div class="week-nav">
        <button class="btn-glass" data-wk="-1" aria-label="Vorige Woche">${icon('back')}</button>
        <div class="wk-label"><b>${label}</b><span>${fmtDay(start)} – ${fmtDay(end)}</span></div>
        <button class="btn-glass" data-wk="1" aria-label="Nächste Woche">${icon('chev')}</button>
      </div>
      <div class="group"><div class="row"><span class="row-main row-title">Portionen pro Rezept</span>
        <div class="stepper"><button data-ps="-1" aria-label="Weniger">${icon('minus')}</button><b>${planServ}</b><button data-ps="1" aria-label="Mehr">${icon('plus')}</button></div></div></div>`;
    let upcoming = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i), iso = isoDay(d);
      const items = plan.filter((p) => p.date === iso).map((p) => ({ p, r: byId(p.rid) })).filter((x) => x.r);
      const past = iso < todayIso;
      if (!past) upcoming += items.length;
      html += `<div class="group-head ${iso === todayIso ? 'today' : ''} ${past ? 'past' : ''}"><span>${iso === todayIso ? 'Heute · ' : ''}${DAYS[d.getDay()]}, ${fmtDay(d)}</span>${past ? '' : `<button data-padd="${iso}">Hinzufügen</button>`}</div>`;
      html += `<div class="group ${past ? 'past' : ''}">${items.length ? items.map(({ p, r }) => {
        const m = pantry.size ? Core.match(r, pantry) : null;
        const sub = [r.time ? r.time + ' Min' : '', cookedOn(r.id, iso) ? '<span class="ok-txt">gekocht</span>' : m && m.missing.length ? `fehlt: ${esc(m.missing.map((x) => x.key).slice(0, 3).join(', '))}${m.missing.length > 3 ? ' …' : ''}` : m ? '<span class="ok-txt">alles da</span>' : ''].filter(Boolean).join(' · ');
        return `<div class="row plan-row rrow" data-open="${esc(r.id)}" role="button">${pic(r, 'thumb')}
          <div class="row-main"><div class="row-title">${esc(r.title)}</div>${sub ? `<div class="row-sub">${sub}</div>` : ''}</div>
          <button class="del" data-noopen data-pdel="${esc(p.id)}" aria-label="Entfernen">${icon('x')}</button></div>`;
      }).join('') : (past ? '<div class="row muted">Nichts geplant</div>' : `<button class="row muted" data-padd="${iso}">Noch nichts geplant</button>`)}</div>`;
    }
    html += `<div class="d-actions"><button class="btn full" data-pshop ${upcoming ? '' : 'disabled'}>${icon('cart')}Einkaufsliste für die Woche</button></div>
      <p class="group-foot">Nimmt alle Rezepte ab heute, rechnet gleiche Zutaten zusammen und lässt weg, was du schon im Vorrat hast.</p>`;
    $('#plan').innerHTML = html;
  }
  function kw(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  }
  function addToPlan(rid, iso) {
    plan.push({ id: uid(), date: iso, rid });
    // Alte Einträge (älter als 8 Wochen) aufräumen
    const cutoff = isoDay(addDays(today0(), -56));
    plan = plan.filter((p) => p.date >= cutoff);
    save();
    const d = fromIso(iso);
    toast(`Für ${dayLabel(d) === 'Heute' || dayLabel(d) === 'Morgen' ? dayLabel(d).toLowerCase() : DAYS[d.getDay()]} eingeplant`);
  }
  function planMenu(r) {
    const t = today0();
    actionSheet(`„${r.title}“ einplanen für …`, Array.from({ length: 7 }, (_, i) => {
      const d = addDays(t, i);
      return { label: `${dayLabel(d)}${i > 1 ? '' : ', ' + DAYS[d.getDay()]} · ${fmtDay(d)}`, fn: () => addToPlan(r.id, isoDay(d)) };
    }));
  }
  $('#plan').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.wk) { weekOff += +b.dataset.wk; renderPlan(); return; }
    if (b.dataset.ps) { planServ = Math.max(1, Math.min(12, planServ + +b.dataset.ps)); save(); renderPlan(); return; }
    if (b.dataset.pdel) { plan = plan.filter((p) => p.id !== b.dataset.pdel); save(); renderPlan(); return; }
    if (b.dataset.padd) return openPicker(b.dataset.padd);
    if (b.matches('[data-pshop]')) return planToShop();
  });

  // Rezept für einen Tag auswählen
  let pickDate = null;
  function openPicker(iso) {
    pickDate = iso;
    const d = fromIso(iso);
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-pk="cancel">Abbrechen</button>
        <h2>${dayLabel(d)}, ${fmtDay(d)}</h2>
        <span></span>
      </div>
      <div class="sheet-body">
        <label class="search" style="margin-top:8px">${icon('search')}<input type="search" id="pk-search" placeholder="Rezept suchen" autocomplete="off" enterkeyhint="search"></label>
        <div id="pk-list"></div>
      </div>`, () => { pickDate = null; });
    renderPicker('');
  }
  function renderPicker(q) {
    const el = $('#pk-list'); if (!el) return;
    const row = (r, m) => `<button class="row rrow" data-pick="${esc(r.id)}">${pic(r, 'thumb')}<div class="row-main"><div class="row-title">${esc(r.title)}</div><div class="row-sub">${esc(metaLine(r))}${m ? (m.missing.length ? ` · fehlt: ${esc(m.missing.map((i) => i.key).join(', '))}` : ' · alles da') : ''}</div></div>${icon('plus', 'chev')}</button>`;
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (words.length) {
      const list = all().filter((r) => words.every((w) => haystack(r).includes(w)));
      el.innerHTML = list.length ? `<div class="group">${list.slice(0, 80).map((r) => row(r)).join('')}</div>` : '<div class="empty">Nichts gefunden</div>';
      return;
    }
    let html = '';
    const ideas = pantry.size ? computeIdeas({}).slice(0, 8) : [];
    if (ideas.length) html += `<div class="group-head">Passt zu deinem Vorrat</div><div class="group">${ideas.map((m) => row(m.recipe, m)).join('')}</div>`;
    const favs = all().filter((r) => fav.has(r.id));
    if (favs.length) html += `<div class="group-head">Favoriten</div><div class="group">${favs.map((r) => row(r)).join('')}</div>`;
    html += `<div class="group-head">Alle Rezepte</div><div class="group">${all().sort(byTitle).map((r) => row(r)).join('')}</div>`;
    el.innerHTML = html;
  }
  $('#sheet-panel').addEventListener('input', debounce((e) => { if (e.target.id === 'pk-search') { sheetDirty = false; renderPicker(e.target.value); } }, 150));
  $('#sheet-panel').addEventListener('click', (e) => {
    if (!pickDate) return;
    if (e.target.closest('[data-pk="cancel"]')) { sheetDirty = false; return closeTop(); }
    const b = e.target.closest('[data-pick]'); if (!b) return;
    const iso = pickDate, rid = b.dataset.pick;
    sheetDirty = false;
    closeTop(() => { addToPlan(rid, iso); renderView(); });
  });

  // Einkaufsliste aus dem Wochenplan: gleiche Zutaten zusammenrechnen, Vorrat abziehen
  function planToShop() {
    const todayIso = isoDay(today0());
    const start = isoDay(weekStart(weekOff)), end = isoDay(addDays(weekStart(weekOff), 6));
    const entries = plan.filter((p) => p.date >= todayIso && p.date >= start && p.date <= end);
    const by = new Map();
    for (const p of entries) {
      const r = byId(p.rid); if (!r) continue;
      const factor = r.serv ? planServ / r.serv : 1;
      for (const i of Core.match(r, pantry).items) {
        if (i.have || i.basic || i.optional) continue;
        const g = by.get(i.key) || { known: Core.resolve(i.line).known, parts: [] };
        g.parts.push({ line: i.line, factor });
        by.set(i.key, g);
      }
    }
    if (!by.size) { toast('Du hast schon alles im Vorrat'); return; }
    const FROM = 'Wochenplan';
    for (const [key, g] of by) {
      // Bei Gewürzen ist die Menge für den Einkauf egal.
      const spice = (Core.BY_NAME.get(key) || {}).cat === Core.SPICE_CAT;
      const amounts = spice ? [] : Core.sumAmounts(g.parts, key);
      const ex = shop.find((s) => !s.done && norm(s.key) === norm(key));
      if (ex && ex.plan) ex.amounts = amounts;
      else if (ex) { ex.amounts.push(...amounts); ex.from.push(FROM); ex.plan = true; }
      else shop.push({ id: uid(), key, known: g.known, amounts, from: [FROM], done: false, plan: true });
    }
    save(); updateBadge();
    toast(`${by.size} ${by.size === 1 ? 'Zutat' : 'Zutaten'} auf der Einkaufsliste`);
    showView('v-shop');
  }

  // =====================================================================
  // Timer
  // =====================================================================
  let audioCtx = null, tickH = null, ringH = null;
  function unlockAudio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch { /* kein Ton möglich */ }
  }
  function beep() {
    if (!audioCtx) return;
    try {
      const t0 = audioCtx.currentTime;
      for (let k = 0; k < 3; k++) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = t0 + k * 0.3;
        o.type = 'sine'; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.25);
      }
    } catch { /* ignorieren */ }
    try { navigator.vibrate && navigator.vibrate([250, 120, 250]); } catch { /* ignorieren */ }
  }
  const leftSec = (t) => Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  const mmss = (s) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
  };
  function startTimer(sec, label) {
    unlockAudio();
    timers.push({ id: uid(), label, end: Date.now() + sec * 1000, total: sec, fired: false });
    save(); renderTimers(); tick();
    toast(`Timer ${Core.fmtDur(sec)} läuft`);
  }
  function timerHtml() {
    return timers.map((t) => `<div class="tpill ${t.fired ? 'done' : ''}">
      <div class="tp-main"><div class="tp-label">${esc(t.label)}</div><b data-tleft="${t.id}">${mmss(leftSec(t))}</b></div>
      ${t.fired ? '' : `<button data-tplus="${t.id}" aria-label="Eine Minute mehr">+1</button>`}
      <button data-tstop="${t.id}" aria-label="Timer beenden">${icon('x')}</button></div>`).join('');
  }
  function renderTimers() {
    const dock = $('#timer-dock');
    dock.innerHTML = timerHtml();
    dock.hidden = !timers.length || !!cook;
    document.body.classList.toggle('has-timers', timers.length > 0);
    // Platz unter den Inhalten freihalten, damit die schwebende Timer-Anzeige nichts verdeckt
    if (!dock.hidden) document.documentElement.style.setProperty('--dock-h', dock.offsetHeight + 'px');
    const cm = $('#cm-timers'); if (cm) cm.innerHTML = timerHtml();
  }
  function tick() {
    let ringing = false;
    for (const t of timers) {
      const s = leftSec(t);
      $$(`[data-tleft="${t.id}"]`).forEach((el) => { el.textContent = mmss(s); });
      if (s === 0 && !t.fired) { t.fired = true; save(); renderTimers(); }
      if (t.fired) ringing = true;
    }
    if (ringing) showRing(); else hideRing();
    if (timers.length && !tickH) tickH = setInterval(tick, 1000);
    if (!timers.length && tickH) { clearInterval(tickH); tickH = null; }
  }
  function showRing() {
    const fired = timers.filter((t) => t.fired);
    const el = $('#ring');
    const sig = fired.map((t) => t.id).join();
    if (el.hidden || el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.innerHTML = `<div class="ring glass" role="alertdialog" aria-live="assertive">
        <div class="ring-ico">${icon('timer')}</div>
        <div class="ring-title">Timer abgelaufen</div>
        <div class="ring-sub">${fired.map((t) => esc(t.label)).join('<br>')}</div>
        <button class="btn full" data-ring-ok>OK</button></div>`;
      el.hidden = false;
    }
    if (!ringH) { beep(); ringH = setInterval(beep, 2000); setTimeout(stopBeep, 60000); }
  }
  function stopBeep() { clearInterval(ringH); ringH = null; }
  function hideRing() { $('#ring').hidden = true; stopBeep(); }
  document.addEventListener('click', (e) => {
    const st = e.target.closest('[data-timer]');
    if (st) { startTimer(+st.dataset.timer, st.dataset.tl || 'Timer'); return; }
    const plus = e.target.closest('[data-tplus]');
    if (plus) { const t = timers.find((x) => x.id === plus.dataset.tplus); if (t) { t.end += 60000; t.total += 60; save(); tick(); } return; }
    const stop = e.target.closest('[data-tstop]');
    if (stop) { timers = timers.filter((x) => x.id !== stop.dataset.tstop); save(); renderTimers(); tick(); return; }
    if (e.target.closest('[data-ring-ok]')) { timers = timers.filter((x) => !x.fired); save(); renderTimers(); tick(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });

  // =====================================================================
  // Einkaufsliste
  // =====================================================================
  function qtyText(line, key) {
    const p = Core.parseLine(line);
    if (p.qty == null) return '';
    const num = Core.fmtNum(p.qty, p.unit) + (p.qty2 != null ? '–' + Core.fmtNum(p.qty2, p.unit) : '');
    // Ohne Einheit den Namen behalten, wenn er mehr sagt ("2 Knoblauchzehen" statt "2").
    const name = p.name.split(/[,(]/)[0].trim();
    if (!p.unit) return norm(name) !== norm(key) && name ? `${num} ${name}` : num;
    return `${num} ${p.unit}`;
  }
  function addToShop(lines, from) {
    let n = 0;
    for (const line of lines) {
      const r = Core.resolve(line);
      const ex = shop.find((s) => !s.done && norm(s.key) === norm(r.key));
      const q = qtyText(line, r.key);
      if (ex) {
        if (from && ex.from.includes(from)) continue;
        if (q) ex.amounts.push(q);
        if (from) ex.from.push(from);
      } else {
        shop.push({ id: uid(), key: r.key, known: r.known, amounts: q ? [q] : [], from: from ? [from] : [], done: false });
      }
      n++;
    }
    save(); updateBadge();
    return n;
  }
  function updateBadge() {
    const n = shop.filter((s) => !s.done).length;
    const b = $('#shop-badge'); b.hidden = !n; b.textContent = n;
  }
  function shopRow(s) {
    const sub = [s.amounts.join(' + '), s.from.length ? 'für ' + s.from.join(', ') : ''].filter(Boolean).join(' · ');
    return `<div class="row ${s.done ? 'done' : ''}" data-sid="${esc(s.id)}">
      <button class="check" data-act="toggle" aria-label="Abhaken">${icon('check')}</button>
      <div class="row-main"><div class="row-title">${esc(s.key)}</div>${sub ? `<div class="row-sub">${esc(sub)}</div>` : ''}</div>
      <button class="del" data-act="del" aria-label="Löschen">${icon('x')}</button></div>`;
  }
  function renderShop() {
    updateBadge();
    const el = $('#shop-list');
    if (!shop.length) {
      el.innerHTML = '<div class="empty"><strong>Die Liste ist leer</strong>Füge oben Artikel hinzu oder tippe in einem Rezept auf „Fehlende auf die Einkaufsliste“.</div>';
      return;
    }
    const open = shop.filter((s) => !s.done), done = shop.filter((s) => s.done);
    const catOf = (s) => (Core.BY_NAME.get(s.key) || {}).cat || 'Sonstiges';
    const order = [...Object.keys(CATALOG), 'Sonstiges'];
    let html = '';
    for (const c of order) {
      const list = open.filter((s) => catOf(s) === c);
      if (list.length) html += `<div class="group-head">${esc(c)}</div><div class="group">${list.map(shopRow).join('')}</div>`;
    }
    if (!open.length) html += '<div class="empty" style="padding:24px"><strong>Alles erledigt</strong></div>';
    if (done.length) {
      html += `<div class="group-head"><span>Erledigt · ${done.length}</span><button data-act="clear">Löschen</button></div>
        <div class="group">${done.map(shopRow).join('')}</div>
        <div class="d-actions"><button class="btn plain full" data-act="topantry">In den Vorrat übernehmen</button></div>`;
    }
    el.innerHTML = html;
  }
  // ----- Vorschläge beim Tippen (z. B. "dos" → Dosentomaten) -----
  // Index aller Artikel: Katalog-Namen mit Synonymen, Grundzutaten und eigene, früher eingetragene Artikel.
  const SUGGEST = (() => {
    const list = [];
    for (const [cat, entries] of Object.entries(CATALOG)) {
      for (const e of entries) {
        const [name, syn] = e.split('|');
        list.push({ key: name, cat, terms: [name.toLowerCase(), ...(syn ? syn.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) : [])] });
      }
    }
    for (const b of BASICS) list.push({ key: b, cat: 'Grundzutaten', terms: [b.toLowerCase(), ...(BASIC_TERMS[b] || []).map((t) => t.toLowerCase())] });
    return list;
  })();
  // Tippfehler-tolerant: Abstand zwischen Eingabe und gleich langem Wortanfang.
  function prefixDist(q, t) {
    const a = q, b = t.slice(0, q.length + 1);
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return Math.min(...prev.slice(Math.max(0, a.length - 1)));
  }
  function suggestItems(raw) {
    const q = norm(raw);
    if (!q) return [];
    const words = (s) => s.split(/[\s-]+/);
    const extras = Object.keys(shopFreq).filter((k) => !SUGGEST.some((x) => x.key === k)).map((k) => ({ key: k, cat: 'Eigene Artikel', terms: [k.toLowerCase()] }));
    const out = [];
    for (const it of [...SUGGEST, ...extras]) {
      let best = null;
      it.terms.forEach((t, i) => {
        let s = null;
        if (t.startsWith(q)) s = i === 0 ? 0 : 2;
        else if (words(t).some((w) => w.startsWith(q))) s = i === 0 ? 1 : 2;
        else if (q.length >= 4 && t.includes(q)) s = i === 0 ? 3 : 4;
        else if (q.length >= 4) {
          const d = Math.min(...words(t).map((w) => prefixDist(q, w)));
          if (d <= (q.length >= 7 ? 2 : 1)) s = 5 + d;
        }
        if (s != null && (!best || s < best.s)) best = { s, via: i === 0 ? '' : t };
      });
      if (best) out.push({ ...it, ...best });
    }
    const freq = (k) => shopFreq[k] || 0;
    // Tippfehler-Treffer nur zeigen, wenn es kaum echte Treffer gibt.
    const good = out.filter((x) => x.s < 5);
    const res = good.length >= 3 ? good : out;
    return res.sort((a, b) => a.s - b.s || freq(b.key) - freq(a.key) || a.key.length - b.key.length || a.key.localeCompare(b.key, 'de')).slice(0, 6);
  }
  const onList = (key) => shop.some((s) => !s.done && norm(s.key) === norm(key));
  function renderSuggest() {
    const box = $('#shop-suggest');
    const v = $('#shop-input').value;
    const p = Core.parseLine(v);
    const name = p.qty != null ? p.name : v.trim();
    const focused = document.activeElement === $('#shop-input');
    let items = suggestItems(name);
    let head = '';
    if (!name && focused) {
      // Leeres Feld: häufig gekaufte Artikel, die gerade nicht auf der Liste stehen
      items = Object.entries(shopFreq).sort((a, b) => b[1] - a[1]).map(([k]) => k).filter((k) => !onList(k)).slice(0, 8)
        .map((k) => ({ key: k, cat: (Core.BY_NAME.get(k) || {}).cat || 'Eigene Artikel', s: 0, via: '' }));
      head = items.length ? 'Häufig gekauft' : '';
    }
    if (!items.length && !(name && focused)) { box.innerHTML = ''; box.hidden = true; return; }
    const exact = items.some((it) => norm(it.key) === norm(name));
    const label = name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
    box.hidden = false;
    box.innerHTML = (head ? `<div class="group-head">${head}</div>` : '') + `<div class="group">${items.map((it, i) => `
      <button class="row sug ${i === 0 && name && it.s < 5 ? 'top' : ''}" data-sug="${esc(it.key)}" ${onList(it.key) ? 'data-on="1"' : ''}>
        <span class="row-main"><span class="row-title">${hl(it.key, name)}</span><span class="row-sub">${esc(it.via ? cap(it.via) + ' · ' : '')}${esc(it.cat)}${pantry.has(it.key) ? ' · im Vorrat' : ''}</span></span>
        ${onList(it.key) ? '<span class="tag">auf der Liste</span>' : icon('plus', 'sug-plus')}
      </button>`).join('')}
      ${name && !exact ? `<button class="row sug free" data-free="1"><span class="row-main row-title">„${esc(label)}“ hinzufügen</span>${icon('plus', 'sug-plus')}</button>` : ''}</div>`;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function hl(text, q) {
    const i = q ? norm(text).indexOf(norm(q)) : -1;
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<b>' + esc(text.slice(i, i + q.length)) + '</b>' + esc(text.slice(i + q.length));
  }
  function addShopItem(key, amountFrom) {
    if (onList(key) && !amountFrom) { toast(`${key} steht schon auf der Liste`); return; }
    const p = amountFrom ? Core.parseLine(amountFrom) : null;
    const line = p && p.qty != null ? `${Core.fmtNum(p.qty, p.unit)}${p.qty2 != null ? '-' + Core.fmtNum(p.qty2, p.unit) : ''} ${p.unit || ''} ${key}`.replace(/\s+/g, ' ') : key;
    const r = Core.resolve(line);
    if (r.known && norm(r.key) === norm(key)) addToShop([line], '');
    else { shop.push({ id: uid(), key, known: false, amounts: p && p.qty != null ? [[Core.fmtNum(p.qty, p.unit), p.unit].filter(Boolean).join(' ')] : [], from: [], done: false }); save(); updateBadge(); }
    shopFreq[key] = (shopFreq[key] || 0) + 1; save();
  }
  function finishAdd() {
    const inp = $('#shop-input');
    inp.value = ''; renderShop(); renderSuggest(); inp.focus();
  }
  $('#shop-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#shop-input').value.trim(); if (!v) return;
    const p = Core.parseLine(v);
    const name = p.qty != null ? p.name : v;
    // Eingabetaste übernimmt den besten Vorschlag, wenn er gut passt (kein reiner Tippfehler-Treffer).
    const top = suggestItems(name)[0];
    if (top && top.s < 5) addShopItem(top.key, p.qty != null ? v : null);
    else {
      const r = Core.resolve(v);
      addShopItem(r.known ? r.key : cap(name), p.qty != null ? v : null);
    }
    finishAdd();
  });
  $('#shop-input').addEventListener('input', debounce(renderSuggest, 60));
  $('#shop-input').addEventListener('focus', renderSuggest);
  $('#shop-input').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('#shop-input')) renderSuggest(); }, 150));
  // Tastatur offen lassen, damit man mehrere Artikel hintereinander eintragen kann.
  $('#shop-suggest').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  $('#shop-suggest').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const v = $('#shop-input').value.trim();
    const p = Core.parseLine(v);
    const withAmount = p.qty != null ? v : null;
    if (b.dataset.sug) {
      if (b.dataset.on && !withAmount) { toast(`${b.dataset.sug} steht schon auf der Liste`); return; }
      addShopItem(b.dataset.sug, withAmount);
    } else if (b.dataset.free) {
      addShopItem(cap(p.qty != null ? p.name : v), withAmount);
    }
    finishAdd();
  });
  $('#shop-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const row = b.closest('[data-sid]'); const s = row && shop.find((x) => x.id === row.dataset.sid);
    const act = b.dataset.act;
    if (act === 'toggle' && s) { s.done = !s.done; }
    if (act === 'del' && s) { shop = shop.filter((x) => x !== s); }
    if (act === 'clear') { shop = shop.filter((x) => !x.done); }
    if (act === 'topantry') {
      let n = 0;
      for (const x of shop.filter((y) => y.done)) if (x.known && !BASICS.includes(x.key)) { pantry.add(x.key); n++; }
      shop = shop.filter((x) => !x.done);
      toast(`${n} ${n === 1 ? 'Zutat' : 'Zutaten'} im Vorrat`);
    }
    save(); renderShop();
  });

  // =====================================================================
  // Mehr: Backup, Zurücksetzen
  // =====================================================================
  function renderMore() {
    const recent = all().filter((r) => cookedCount(r.id)).sort((a, b) => lastCooked(b.id) - lastCooked(a.id)).slice(0, 8);
    $('#more').innerHTML = `
      ${recent.length ? `<div class="group-head">Zuletzt gekocht</div>
      <div class="group">${recent.map((r) => `<button class="row rrow" data-open="${esc(r.id)}">${pic(r, 'thumb')}<div class="row-main"><div class="row-title">${esc(r.title)}</div><div class="row-sub">${relDay(lastCooked(r.id))}${cookedCount(r.id) > 1 ? ` · ${cookedCount(r.id)}× gekocht` : ''}${hist[r.id].rating ? ` · <span class="stars">${stars(hist[r.id].rating)}</span>` : ''}</div></div>${icon('chev', 'chev')}</button>`).join('')}</div>` : ''}
      <div class="group-head">Rezepte</div>
      <div class="group">
        <button class="row" data-m="import"><span class="ico-box">${icon('paste')}</span><span class="row-main row-title">Rezept aus Foto oder Text einfügen</span>${icon('chev', 'chev')}</button>
        <button class="row" data-m="new"><span class="ico-box">${icon('edit')}</span><span class="row-main row-title">Neues Rezept von Hand</span>${icon('chev', 'chev')}</button>
        <button class="row" data-m="ingmap"><span class="ico-box">${icon('link')}</span><span class="row-main row-title">Zutaten zuordnen</span><span class="row-trail">${(() => { const n = unknownIngs().length; return n ? `${n} nicht erkannt` : 'Alle erkannt'; })()}</span>${icon('chev', 'chev')}</button>
      </div>
      <div class="group-head">KI-Erkennung</div>
      <div class="group">
        <button class="row" data-m="aikey"><span class="ico-box">${icon('photo')}</span><span class="row-main row-title">Gemini-API-Schlüssel</span><span class="row-trail">${AI.getKey() ? 'Eingerichtet' : 'Fehlt'}</span>${icon('chev', 'chev')}</button>
      </div>
      <p class="group-foot">Damit liest die App Rezepte direkt aus Fotos und Screenshots.</p>
      <div class="group-head">Geräte synchronisieren</div>
      <div class="group">
        <button class="row" data-m="sync"><span class="ico-box">${icon('sync')}</span><span class="row-main row-title">Synchronisierung</span><span class="row-trail">${esc(syncTrail())}</span>${icon('chev', 'chev')}</button>
      </div>
      <p class="group-foot">iPhone und iPad mit demselben Vorrat, denselben Rezepten, demselben Wochenplan und derselben Einkaufsliste.</p>
      <div class="group-head">Daten übertragen</div>
      <div class="group">
        <button class="row" data-m="export"><span class="ico-box">${icon('share')}</span><span class="row-main row-title">Backup exportieren</span>${icon('chev', 'chev')}</button>
        <button class="row" data-m="restore"><span class="ico-box">${icon('download')}</span><span class="row-main row-title">Backup importieren</span>${icon('chev', 'chev')}</button>
      </div>
      <p class="group-foot">Das Backup enthält deine Rezepte mit Fotos und Kategorien, Favoriten, Notizen, Wochenplan, Vorrat und Einkaufsliste. Schick die Datei z. B. per AirDrop vom iPhone aufs iPad und importiere sie dort.</p>
      <div class="group-head">Zurücksetzen</div>
      <div class="group">
        <button class="row tint" data-m="clearpantry">Vorrat leeren</button>
        <button class="row danger" data-m="wipe">Alle eigenen Daten löschen</button>
      </div>
      <div class="group-head">App</div>
      <div class="group">
        <button class="row" data-m="changes"><span class="row-main row-title">Was ist neu</span><span class="row-trail">${esc(APP_VERSION)}</span>${icon('chev', 'chev')}</button>
        <button class="row tint" data-m="update">Nach Updates suchen</button>
      </div>
      <p class="group-foot">${own.length} Rezepte · ${cats.length} ${cats.length === 1 ? 'Kategorie' : 'Kategorien'} · ${fav.size} Favoriten<br>${Sync.state().code ? 'Deine Daten werden über Firebase zwischen deinen Geräten abgeglichen.' : 'Alle Daten bleiben auf diesem Gerät.'}</p>
      <p class="version">Version ${esc(APP_VERSION)} · ${esc(APP_DATE)}</p>`;
  }
  $('#more').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const a = b.dataset.m;
    if (a === 'import') openImport();
    if (a === 'aikey') openKeySheet();
    if (a === 'sync') openSyncSheet();
    if (a === 'new') openEditor();
    if (a === 'export') exportBackup();
    if (a === 'update') checkUpdate(true);
    if (a === 'changes') {
      sheetDirty = false;
      openSheet(`
        <div class="sheet-bar"><span></span><h2>Was ist neu</h2><button class="r" data-chg="close">Fertig</button></div>
        <div class="sheet-body">
          <div class="group" style="margin-top:12px">${APP_CHANGES.map(([v, d, t]) => `<div class="row"><div class="row-main"><div class="row-title"><b>Version ${esc(v)}</b>${v === APP_VERSION ? ' <span class="badge ok">installiert</span>' : ''}</div><div class="row-sub">${esc(d)} · ${esc(t)}</div></div></div>`).join('')}</div>
        </div>`);
    }
    if (a === 'restore') $('#file-backup').click();
    if (a === 'clearpantry') actionSheet('Alle Zutaten aus dem Vorrat entfernen?', [{ label: 'Vorrat leeren', danger: true, fn: () => { pantry.clear(); soon.clear(); save(); toast('Vorrat geleert'); } }]);
    if (a === 'ingmap') return openIngManager();
    if (a === 'wipe') actionSheet('Alle Rezepte, Kategorien, Favoriten, Notizen, Wochenplan, Vorrat und Einkaufsliste werden gelöscht.' + (Sync.state().code ? ' Achtung: Auch auf den verbundenen Geräten wird alles gelöscht.' : '') + ' Tipp: Vorher ein Backup exportieren.', [{
      label: 'Alles löschen', danger: true, fn: async () => {
        for (const r of own) if (r.photo) await photoDel(r.id);
        for (const [id, e] of Object.entries(edits)) if (e.photo) await photoDel(id);
        edits = {}; cats = []; aliases = {}; myIngs = {}; Core.setUser(aliases, myIngs);
        pantry.clear(); own = []; fav.clear(); shop = []; shopFreq = {}; soon.clear(); plan = []; hist = {}; save(); renderView(); updateBadge(); toast('Alle Daten gelöscht');
      }
    }]);
  });

  async function exportBackup() {
    const photos = {};
    for (const r of own) if (r.photo) { const b = await photoGet(r.id); if (b) photos[r.id] = await blobToDataUrl(b); }
    const data = { app: 'was-koche-ich', v: 3, exported: new Date().toISOString(), pantry: [...pantry], own, cats, aliases, myIngs, fav: [...fav], shop, shopFreq, soon: [...soon], plan, planServ, hist, photos };
    const name = `kochen-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Kochen-Backup' }); return; }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Backup gespeichert');
  }
  $('#file-backup').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); } catch { toast('Die Datei ist kein gültiges Backup'); return; }
    if (!d || d.app !== 'was-koche-ich' || !Array.isArray(d.own)) { toast('Die Datei ist kein gültiges Backup'); return; }
    actionSheet(`Backup vom ${new Date(d.exported).toLocaleDateString('de-DE')}: ${d.own.length} Rezepte. Mit deinen Daten zusammenführen?`, [{
      label: 'Importieren', fn: async () => {
        for (const r of d.own) {
          if (!r || !r.id || !r.title || !Array.isArray(r.ings)) continue;
          const rec = { id: String(r.id), title: String(r.title), cats: Array.isArray(r.cats) ? r.cats.map(String) : [], time: +r.time || null, serv: +r.serv || null, ings: r.ings.map(String), steps: (r.steps || []).map(String), desc: String(r.desc || ''), photo: !!(d.photos && d.photos[r.id]), ...(r.sketch ? { sketch: String(r.sketch) } : {}) };
          own = own.filter((x) => x.id !== rec.id).concat(rec);
          if (rec.photo) { try { await photoPut(rec.id, dataUrlToBlob(d.photos[r.id])); photoUrls.delete(rec.id); } catch { rec.photo = false; } }
        }
        for (const c of Array.isArray(d.cats) ? d.cats : []) {
          if (!c || !c.id || !c.name) continue;
          const ex = cats.find((x) => x.id === c.id) || cats.find((x) => norm(x.name) === norm(c.name));
          if (!ex) cats.push({ id: String(c.id), name: String(c.name) });
          else if (ex.id !== c.id) own = own.map((r) => ((r.cats || []).includes(c.id) ? { ...r, cats: [...new Set(r.cats.map((x) => (x === c.id ? ex.id : x)))] } : r));
        }
        if (d.myIngs && typeof d.myIngs === 'object') for (const [k, v] of Object.entries(d.myIngs)) if (k && v && v.cat && !myIngs[k]) myIngs[k] = { cat: String(v.cat) };
        if (d.aliases && typeof d.aliases === 'object') for (const [k, v] of Object.entries(d.aliases)) if (k && v && !aliases[k]) aliases[k] = String(v);
        Core.setUser(aliases, myIngs);
        (d.fav || []).forEach((x) => fav.add(String(x)));
        (d.pantry || []).forEach((x) => pantry.add(String(x)));
        if (d.shopFreq && typeof d.shopFreq === 'object') for (const [k, n] of Object.entries(d.shopFreq)) shopFreq[k] = Math.max(shopFreq[k] || 0, +n || 0);
        (d.soon || []).forEach((x) => { if (pantry.has(String(x))) soon.add(String(x)); });
        for (const p of d.plan || []) if (p && p.id && /^\d{4}-\d\d-\d\d$/.test(p.date) && !plan.some((x) => x.id === p.id)) plan.push({ id: String(p.id), date: p.date, rid: String(p.rid) });
        if (d.hist && typeof d.hist === 'object') {
          for (const [rid, h] of Object.entries(d.hist)) {
            if (!h) continue;
            const cur = hist[rid] || { log: [], rating: 0, note: '' };
            const log = [...new Set([...(cur.log || []), ...(Array.isArray(h.log) ? h.log.map(Number).filter(Boolean) : [])])].sort();
            hist[rid] = { log, rating: cur.rating || +h.rating || 0, note: cur.note || String(h.note || '') };
          }
        }
        for (const s of d.shop || []) if (s && s.id && !shop.some((x) => x.id === s.id)) shop.push({ id: String(s.id), key: String(s.key), known: !!s.known, amounts: (s.amounts || []).map(String), from: (s.from || []).map(String), done: !!s.done });
        save(); renderView(); updateBadge(); toast('Backup importiert');
      }
    }]);
  });

  // =====================================================================
  // Updates: Auf dem Home-Bildschirm lädt iOS die App nicht neu, sondern holt sie nur aus dem Hintergrund.
  // Deshalb prüft die App beim Start, beim Zurückkehren und alle 30 Minuten, ob es eine neue Version gibt.
  // =====================================================================
  let swReg = null, pendingVersion = null;
  const busy = () => stack.length > 0 || cook || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  // Erst alle App-Dateien frisch vom Server holen (überschreibt den Browser-Cache), dann neu laden.
  const APP_FILES = ['./', 'index.html', 'styles.css', 'manifest.json', 'js/version.js', 'js/catalog.js', 'js/core.js', 'js/recipes-family.js', 'js/recipes-fotos-1.js', 'js/recipes-fotos-2.js', 'js/recipes-fotos-3.js', 'js/images.js', 'js/ai.js', 'js/sync-config.js', 'js/sync.js', 'js/vendor/qrcode.js', 'js/app.js'];
  let applying = false;
  async function applyUpdate() {
    if (applying) return; applying = true;
    toast('Update wird geladen …');
    try { await Promise.all(APP_FILES.map((u) => fetch(u, { cache: 'reload' }))); } catch { /* offline: trotzdem neu laden */ }
    location.reload();
  }
  function offerUpdate(v) {
    pendingVersion = v;
    if (!busy()) { applyUpdate(); return; }
    const el = $('#update-banner');
    el.innerHTML = `<span>Version ${esc(v)} ist da</span><button data-update>Aktualisieren</button>`;
    el.hidden = false;
  }
  async function checkUpdate(manual) {
    try {
      const res = await fetch('js/version.js?t=' + Date.now(), { cache: 'no-store' });
      const m = (await res.text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
      if (!m) throw new Error('keine Version');
      if (m[1] !== APP_VERSION) {
        if (swReg) { try { await swReg.update(); } catch { /* egal */ } }
        offerUpdate(m[1]);
      } else if (manual) toast(`Du hast die neueste Version (${APP_VERSION})`);
    } catch { if (manual) toast('Keine Verbindung – später erneut versuchen'); }
  }
  function setupUpdates() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { swReg = r; }).catch(() => {});
    }
    // Nach einem Update kurz Bescheid geben
    const last = localStorage.getItem('wkich.ver');
    if (last && last !== APP_VERSION) setTimeout(() => toast(`Aktualisiert auf Version ${APP_VERSION}`), 600);
    localStorage.setItem('wkich.ver', APP_VERSION);
    setTimeout(checkUpdate, 1500);
    setInterval(checkUpdate, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
    // Wartet ein Update, bis ein Fenster geschlossen ist, wird es danach eingespielt.
    window.addEventListener('popstate', () => setTimeout(() => { if (pendingVersion && !busy()) applyUpdate(); }, 400));
    $('#update-banner').addEventListener('click', (e) => { if (e.target.closest('[data-update]')) applyUpdate(); });
  }

  // =====================================================================
  // Start
  // =====================================================================
  // =====================================================================
  // Synchronisierung (Firebase, per Sync-Code) – siehe js/sync.js
  // =====================================================================
  // Jeder Bereich liefert seine Einträge als Objekt {id: Wert} und übernimmt Änderungen vom anderen Gerät.
  const flagArea = (getSet) => ({
    get: () => Object.fromEntries([...getSet()].filter(Boolean).map((k) => [k, 1])),
    apply: (ch) => { const set = getSet(); for (const { id, value } of ch) value === undefined ? set.delete(id) : set.add(id); }
  });
  const listArea = (getList, setList, newFirst) => ({
    get: () => Object.fromEntries(getList().filter((x) => x && x.id).map((x) => [x.id, x])),
    apply: (ch) => {
      let list = getList();
      for (const { id, value } of ch) {
        const i = list.findIndex((x) => x.id === id);
        if (value === undefined) { if (i >= 0) list = list.filter((x) => x.id !== id); }
        else if (i >= 0) list[i] = value;
        else if (newFirst) list.unshift(value); else list.push(value);
      }
      setList(list);
    }
  });
  const mapArea = (getMap) => ({
    get: () => getMap(),
    apply: (ch) => { const m = getMap(); for (const { id, value } of ch) { if (value === undefined) delete m[id]; else m[id] = value; } }
  });
  const SYNC_AREAS = {
    pantry: flagArea(() => pantry),
    soon: flagArea(() => soon),
    fav: flagArea(() => fav),
    shop: listArea(() => shop, (l) => { shop = l; }),
    plan: listArea(() => plan, (l) => { plan = l; }),
    own: listArea(() => own, (l) => { own = l; }, true),
    shopFreq: mapArea(() => shopFreq),
    hist: mapArea(() => hist),
    edits: mapArea(() => edits),
    aliases: mapArea(() => aliases),
    myIngs: mapArea(() => myIngs),
    cats: {
      get: () => Object.fromEntries(cats.map((c, i) => [c.id, { name: c.name, o: i }])),
      apply: (ch) => {
        const m = Object.fromEntries(cats.map((c, i) => [c.id, { name: c.name, o: i }]));
        for (const { id, value } of ch) { if (value === undefined) delete m[id]; else m[id] = value; }
        cats = Object.entries(m).filter(([, v]) => v && v.name).sort((a, b) => (a[1].o ?? 0) - (b[1].o ?? 0)).map(([id, v]) => ({ id, name: String(v.name) }));
      }
    },
    settings: {
      get: () => ({ planServ }),
      apply: (ch) => { for (const { id, value } of ch) if (id === 'planServ' && value) planServ = +value || 2; }
    }
  };
  // Änderungen vom anderen Gerät sind da: speichern und neu zeichnen (offene Formulare bleiben unberührt).
  function syncApplied() {
    Core.setUser(aliases, myIngs);
    dropOldCollection();
    save();
    updateBadge();
    renderView();
    renderCatPage();
    if (detail) renderDetail();
  }
  async function clearSyncedData() {
    for (const id of await photoIds()) await rawPhotoDel(id);
    pantry.clear(); own = []; fav.clear(); shop = []; shopFreq = {}; soon.clear(); plan = []; hist = {}; edits = {}; cats = [];
    aliases = {}; myIngs = {}; Core.setUser(aliases, myIngs);
    save();
  }
  // Unveränderte Startrezepte zählen nicht als „eigene Daten“ (frisches Gerät soll ohne Rückfrage beitreten können).
  const SEED_SIG = new Map(SEEDS.flatMap(([, prefix, data]) => data.map(([title, , , , ings, steps]) => [prefix + slug(title), JSON.stringify([title, ings, steps])])));
  const untouchedSeed = (r) => SEED_SIG.get(r.id) === JSON.stringify([r.title, r.ings, r.steps]) && !(r.cats || []).length && !r.photo;
  const hasLocalData = () => !!(pantry.size || own.some((r) => !untouchedSeed(r)) || cats.length || fav.size || shop.length || plan.length || soon.size || Object.keys(hist).length || Object.keys(edits).length || Object.keys(aliases).length || Object.keys(myIngs).length);

  function syncTrail() {
    const s = Sync.state();
    if (!s.code) return s.configured ? 'Aus' : 'Nicht eingerichtet';
    return { online: 'Verbunden', sending: 'Sendet …', connecting: 'Verbinde …', offline: 'Offline', error: 'Fehler' }[s.status] || 'Verbunden';
  }
  function syncStatusText(s) {
    if (s.status === 'error') return { cls: 'err', text: s.error || 'Fehler bei der Synchronisierung' };
    if (s.status === 'offline') return { cls: 'off', text: 'Offline – deine Änderungen werden gesendet, sobald wieder Internet da ist.' };
    if (s.status === 'connecting') return { cls: 'busy', text: 'Verbinde mit Firebase …' };
    if (s.status === 'sending') return { cls: 'busy', text: 'Änderungen werden gesendet …' };
    return { cls: 'ok', text: 'Verbunden – alles ist abgeglichen.' + (s.last ? ` Zuletzt ${new Date(s.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.` : '') };
  }

  // ----- Fenster „Synchronisierung“ -----
  let syncView = null; // 'start' | 'join' | 'on'
  function openSyncSheet() {
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar"><span></span><h2>Synchronisierung</h2><button class="r" data-sy="close">Fertig</button></div>
      <div class="sheet-body" id="sy-body"></div>`, () => { stopQrScan(); syncView = null; if (!$('#v-more').hidden) renderMore(); });
    renderSyncSheet(Sync.state().code ? 'on' : 'start');
  }
  function renderSyncSheet(v) {
    syncView = v;
    const body = $('#sy-body'); if (!body) return;
    const s = Sync.state();
    if (!s.configured) {
      body.innerHTML = `<div class="sy-intro"><p>Die Synchronisierung ist eingebaut, aber die Verbindung zu Firebase ist noch nicht eingetragen.</p><p>Sobald das Firebase-Projekt angelegt und in der App hinterlegt ist, kannst du hier iPhone und iPad verbinden.</p></div>`;
      return;
    }
    if (v === 'start') {
      body.innerHTML = `
        <div class="sy-intro"><p>Verbinde iPhone und iPad: Dann haben beide denselben Vorrat, dieselben Rezepte, denselben Wochenplan und dieselbe Einkaufsliste. Änderungen erscheinen nach ein, zwei Sekunden auf dem anderen Gerät.</p></div>
        <div class="group sy-rows">
          <button class="row" data-sy="new"><span class="ico-box">${icon('sync')}</span><span class="row-main"><span class="row-title">Dieses Gerät zuerst verbinden</span><span class="row-sub">Erstellt einen neuen Sync-Code</span></span>${icon('chev', 'chev')}</button>
          <button class="row" data-sy="join"><span class="ico-box">${icon('qr')}</span><span class="row-main"><span class="row-title">Mit einem anderen Gerät verbinden</span><span class="row-sub">Sync-Code scannen oder eingeben</span></span>${icon('chev', 'chev')}</button>
        </div>
        <p class="group-foot">Fang auf dem Gerät an, auf dem schon deine Daten sind, und verbinde danach das andere. Dein Gemini-Schlüssel wird nicht übertragen.</p>
        <div class="ai-status" id="sy-status" hidden></div>`;
      return;
    }
    if (v === 'join') {
      body.innerHTML = `
        <div class="group-head">Code vom anderen Gerät</div>
        <p class="group-foot sy-lead">Öffne auf dem anderen Gerät <b>Einstellungen → Synchronisierung</b>. Dort steht der QR-Code.</p>
        <div class="sy-cam" id="sy-cam" hidden><video id="sy-video" playsinline muted></video><span class="sy-frame"></span></div>
        <div class="d-actions"><button class="btn full" data-sy="scan" id="sy-scanbtn">${icon('qr')}QR-Code scannen</button></div>
        <div class="group-head">Oder Code eingeben</div>
        <div class="group"><div class="field"><input class="left mono" id="sy-code" type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-…"></div></div>
        <div class="d-actions two"><button class="btn plain" data-sy="paste">${icon('paste')}Einfügen</button><button class="btn" data-sy="connect">Verbinden</button></div>
        <div class="ai-status" id="sy-status" hidden></div>
        <div class="d-actions"><button class="btn plain full" data-sy="back">Zurück</button></div>`;
      return;
    }
    // verbunden
    const qr = qrcode(0, 'M'); qr.addData(Sync.PREFIX + s.code); qr.make();
    const st = syncStatusText(s);
    body.innerHTML = `
      <div class="sy-state ${st.cls}" id="sy-state"><span class="dot"></span><span>${esc(st.text)}</span></div>
      <div class="group-head">Weiteres Gerät verbinden</div>
      <div class="sy-qr">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>
      <p class="sy-code mono" aria-label="${esc(s.code)}">${esc(s.code.slice(0, 19))}<br>${esc(s.code.slice(20))}</p>
      <div class="d-actions two"><button class="btn plain" data-sy="copy">${icon('paste')}Kopieren</button><button class="btn plain" data-sy="share">${icon('share')}Teilen</button></div>
      <p class="group-foot">Auf dem anderen Gerät: <b>Einstellungen → Synchronisierung → Mit einem anderen Gerät verbinden</b> und diesen QR-Code scannen.</p>
      <p class="group-foot">Wer diesen Code kennt, sieht eure Rezepte und Listen. Gib ihn nur an Personen weiter, die mitplanen sollen. Dein Gemini-Schlüssel wird nicht übertragen.</p>
      <div class="group" style="margin-top:22px"><button class="row danger" data-sy="off">Dieses Gerät trennen</button></div>`;
  }
  function syncMsg(text, busy) {
    const el = $('#sy-status'); if (!el) return;
    el.hidden = !text; el.className = 'ai-status' + (busy ? ' busy' : ' err');
    el.innerHTML = busy ? `<span class="spin"></span><span>${esc(text)}</span>` : esc(text || '');
  }
  async function syncConnect(code, mode) {
    syncMsg(mode === 'new' ? 'Daten werden hochgeladen …' : 'Verbinde …', true);
    $$('#sy-body button').forEach((b) => { b.disabled = true; });
    try {
      await Sync.connect(code, mode);
      if (mode !== 'new') { updateBadge(); renderView(); }
      renderSyncSheet('on');
      toast(mode === 'new' ? 'Sync-Code erstellt' : 'Geräte verbunden');
    } catch (e) {
      $$('#sy-body button').forEach((b) => { b.disabled = false; });
      syncMsg((e && e.message) || 'Verbinden hat nicht geklappt.');
    }
  }
  function syncJoin(raw) {
    const code = Sync.normCode(raw);
    if (!code) { syncMsg('Der Code ist unvollständig. Er hat 32 Zeichen (8 Vierergruppen).'); return; }
    if (!hasLocalData()) return syncConnect(code, 'replace');
    actionSheet('Auf diesem Gerät sind schon Daten. Was soll damit passieren?', [
      { label: 'Durch die Daten des anderen Geräts ersetzen', fn: () => syncConnect(code, 'replace') },
      { label: 'Mit den Daten des anderen Geräts zusammenführen', fn: () => syncConnect(code, 'merge') }
    ]);
  }

  // QR-Code mit der Kamera lesen (jsQR wird erst bei Bedarf geladen).
  let qrScan = null;
  const loadScript = (src) => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = no; document.head.appendChild(el); });
  async function startQrScan() {
    syncMsg('');
    try {
      if (!window.jsQR) await loadScript('js/vendor/jsqr.js');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error(), { name: 'NoCamera' });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (syncView !== 'join') { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = $('#sy-video'); v.srcObject = stream; $('#sy-cam').hidden = false; $('#sy-scanbtn').hidden = true;
      await v.play().catch(() => {});
      const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
      qrScan = { stream, t: 0 };
      const tick = () => {
        if (!qrScan) return;
        if (v.readyState >= 2 && v.videoWidth) {
          const sc = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
          ctx.drawImage(v, 0, 0, c.width, c.height);
          const r = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
          const code = r && Sync.normCode(r.data);
          if (code) { stopQrScan(); $('#sy-code').value = code; syncJoin(code); return; }
        }
        qrScan.t = setTimeout(tick, 150);
      };
      tick();
    } catch (e) {
      stopQrScan();
      const n = e && e.name;
      syncMsg(n === 'NotAllowedError' ? 'Die Kamera wurde nicht erlaubt. Gib den Code unten ein oder erlaube die Kamera für Safari in den iOS-Einstellungen.'
        : n === 'NotFoundError' || n === 'NoCamera' ? 'Keine Kamera gefunden. Gib den Code unten ein.'
          : 'Die Kamera ließ sich nicht starten. Gib den Code unten ein.');
    }
  }
  function stopQrScan() {
    if (!qrScan) return;
    clearTimeout(qrScan.t); qrScan.stream.getTracks().forEach((t) => t.stop()); qrScan = null;
    const cam = $('#sy-cam'); if (cam) cam.hidden = true;
    const b = $('#sy-scanbtn'); if (b) b.hidden = false;
  }

  $('#sheet-panel').addEventListener('input', (e) => { if (e.target.id === 'sy-code') syncMsg(''); });
  $('#sheet-panel').addEventListener('change', (e) => { if (e.target.id === 'sy-code') { const c = Sync.normCode(e.target.value); if (c) e.target.value = c; } });
  $('#sheet-panel').addEventListener('keydown', (e) => { if (e.target.id === 'sy-code' && e.key === 'Enter') { e.preventDefault(); syncJoin(e.target.value); } });
  $('#sheet-panel').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sy]'); if (!b) return;
    const a = b.dataset.sy;
    if (a === 'close') return closeTop();
    if (a === 'new') return syncConnect(Sync.newCode(), 'new');
    if (a === 'join') return renderSyncSheet('join');
    if (a === 'back') { stopQrScan(); return renderSyncSheet('start'); }
    if (a === 'scan') return startQrScan();
    if (a === 'connect') { stopQrScan(); return syncJoin($('#sy-code').value); }
    if (a === 'paste') {
      try { const t = (await navigator.clipboard.readText()).trim(); if (t) { $('#sy-code').value = Sync.normCode(t) || t; syncMsg(''); } else toast('Die Zwischenablage ist leer'); }
      catch { $('#sy-code').focus(); toast('Halte ins Feld und tippe auf „Einfügen“'); }
      return;
    }
    const code = Sync.state().code;
    if (a === 'copy') { try { await navigator.clipboard.writeText(code); toast('Code kopiert'); } catch { toast('Kopieren nicht möglich'); } return; }
    if (a === 'share') {
      if (navigator.share) { try { await navigator.share({ text: `Sync-Code für „Was koche ich?“: ${code}` }); } catch { /* abgebrochen */ } }
      else { try { await navigator.clipboard.writeText(code); toast('Code kopiert'); } catch { toast('Teilen nicht möglich'); } }
      return;
    }
    if (a === 'off') {
      return actionSheet('Dieses Gerät trennen? Deine Daten bleiben hier, werden aber nicht mehr mit den anderen Geräten abgeglichen.', [{
        label: 'Trennen', danger: true, fn: () => { Sync.disconnect(); renderSyncSheet('start'); toast('Synchronisierung beendet'); }
      }]);
    }
  });
  function syncStatusChanged(s) {
    if (!$('#v-more').hidden) renderMore();
    const el = $('#sy-state');
    if (el && syncView === 'on') { const st = syncStatusText(s); el.className = 'sy-state ' + st.cls; el.lastElementChild.textContent = st.text; }
  }

  load();
  migrateV1();
  if (dropOldCollection()) save();
  // Startrezepte: ohne Sync sofort, mit Sync nach dem ersten Abgleich mit dem Server
  if (!Sync.state().code) seedRecipes();
  else Sync.whenSynced(() => { if (seedRecipes()) { renderView(); renderCatPage(); } });
  updateBadge();
  renderTimers(); tick();
  showView('v-today');
  setupUpdates();
  Sync.init({
    areas: SYNC_AREAS, onApplied: syncApplied, clearLocal: clearSyncedData, onStatus: syncStatusChanged,
    photos: { get: photoGet, put: rawPhotoPut, del: rawPhotoDel, ids: photoIds }
  });
})();
