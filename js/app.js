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

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2400);
  }

  // =====================================================================
  // Speicher: Zustand in localStorage, Fotos in IndexedDB
  // =====================================================================
  const KEY = 'wkich.v2';
  let pantry, own, fav, shop;
  function load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
    d = d || {};
    pantry = new Set(d.pantry || []);
    own = Array.isArray(d.own) ? d.own : [];
    fav = new Set(d.fav || []);
    shop = Array.isArray(d.shop) ? d.shop : [];
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 2, pantry: [...pantry], own, fav: [...fav], shop }));
    } catch (e) { toast('Speichern fehlgeschlagen – Speicher voll?'); }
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
  const photoPut = (id, blob) => photoOp('readwrite', (s) => s.put(blob, id));
  const photoGet = (id) => photoOp('readonly', (s) => s.get(id));
  const photoDel = (id) => { photoUrls.delete(id); return photoOp('readwrite', (s) => s.delete(id)); };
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
  const COLL = window.RECIPE_DATA.map(([title, cat, time, serv, ings, steps]) => ({ id: 'c-' + slug(title), title, cat, time, serv, ings, steps, own: false }));
  const CATS = [...new Set(COLL.map((r) => r.cat))];
  const OWN_CAT = 'Eigene Rezepte';
  const all = () => [...own.map((r) => ({ ...r, own: true })), ...COLL];
  const byId = (id) => { const o = own.find((r) => r.id === id); return o ? { ...o, own: true } : COLL.find((r) => r.id === id); };
  const dietCache = new Map();
  const diet = (r) => { const k = r.id + '|' + r.ings.join('|'); if (!dietCache.has(k)) dietCache.set(k, Core.dietOf(r)); return dietCache.get(k); };
  const metaLine = (r) => [r.time ? r.time + ' Min' : '', r.cat, r.own ? 'Eigenes' : ''].filter(Boolean).join(' · ');
  const searchText = new Map();
  const haystack = (r) => { const k = r.id + r.title + r.ings.length; if (!searchText.has(k)) searchText.set(k, norm(r.title + ' ' + r.cat + ' ' + r.ings.map((l) => Core.resolve(l).key).join(' ') + ' ' + r.ings.join(' '))); return searchText.get(k); };

  // =====================================================================
  // Navigation: Tabs, Kopfzeile, Overlays mit Zurück-Geste
  // =====================================================================
  let view = 'v-cook';
  const scrollPos = {};
  function showView(id) {
    scrollPos[view] = window.scrollY;
    view = id;
    $$('.view').forEach((v) => { v.hidden = v.id !== id; });
    $$('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === id));
    renderView();
    window.scrollTo(0, scrollPos[id] || 0);
    onScroll();
  }
  $('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showView(b.dataset.view); });
  function renderView() {
    $('#topbar-title').textContent = $('#' + view).dataset.title;
    const acts = $('#topbar-actions');
    if (view === 'v-recipes') acts.innerHTML = `<button class="btn-glass" id="btn-add" aria-label="Rezept hinzufügen">${icon('plus')}</button>`;
    else acts.innerHTML = '';
    if (view === 'v-cook') { renderPantry(); renderIdeas(); }
    if (view === 'v-recipes') renderRecipes();
    if (view === 'v-shop') renderShop();
    if (view === 'v-more') renderMore();
  }
  function onScroll() { $('#topbar').classList.toggle('scrolled', window.scrollY > 36); }
  window.addEventListener('scroll', onScroll, { passive: true });
  $('#topbar-actions').addEventListener('click', (e) => { if (e.target.closest('#btn-add')) addMenu(); });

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
  const CATALOG_NAMES = new Set(Core.ITEMS.map((i) => i.name));
  function pantryChip(name) { return `<button class="chip ${pantry.has(name) ? 'on' : ''}" data-k="${esc(name)}">${esc(name)}</button>`; }

  function renderPantry() {
    const el = $('#pantry');
    const q = norm(pantryQuery);
    $('#seg-pantry-count').textContent = pantry.size ? `(${pantry.size})` : '';
    if (q) {
      const hits = Core.ITEMS.filter((i) => norm(i.name).includes(q)).map((i) => i.name);
      const r = Core.resolve(pantryQuery);
      if (r.known && !r.basic && !hits.includes(r.key)) hits.unshift(r.key);
      const custom = [...pantry].filter((k) => !CATALOG_NAMES.has(k) && norm(k).includes(q));
      const exact = r.known || hits.concat(custom).some((h) => norm(h) === q);
      const label = pantryQuery.trim().charAt(0).toUpperCase() + pantryQuery.trim().slice(1);
      el.innerHTML = `<div class="group-head">Suchergebnisse</div>
        <div class="chip-box">${[...hits, ...custom].map(pantryChip).join('')}
        ${!exact ? `<button class="chip add" data-add="${esc(label)}">„${esc(label)}“ hinzufügen</button>` : ''}</div>
        ${r.basic ? `<p class="group-foot">${esc(r.key)} hast du immer – das musst du nicht auswählen.</p>` : ''}`;
      return;
    }
    const custom = [...pantry].filter((k) => !CATALOG_NAMES.has(k));
    const cats = Object.keys(CATALOG);
    let html = `<div class="group-head"><span>Im Vorrat · ${pantry.size}</span>${pantry.size ? '<button data-clear>Alle entfernen</button>' : ''}</div>`;
    html += pantry.size
      ? `<div class="chip-box">${[...pantry].map(pantryChip).join('')}</div>`
      : `<div class="chip-box"><span style="color:var(--label-2);font-size:15px;padding:6px 2px">Tippe unten an, was du zu Hause hast.</span></div>`;
    html += '<p class="group-foot">Salz, Pfeffer, Öl und Wasser zählen immer als vorhanden.</p>';
    for (const c of cats) {
      const names = Core.ITEMS.filter((i) => i.cat === c).map((i) => i.name);
      const n = names.filter((x) => pantry.has(x)).length;
      html += `<div class="group-head"><span>${esc(c)}</span>${n ? `<span>${n}</span>` : ''}</div><div class="chip-box">${names.map(pantryChip).join('')}</div>`;
    }
    if (custom.length) html += `<div class="group-head">Eigene Zutaten</div><div class="chip-box">${custom.map(pantryChip).join('')}</div>`;
    el.innerHTML = html;
  }

  function togglePantry(k, on) {
    const want = on ?? !pantry.has(k);
    want ? pantry.add(k) : pantry.delete(k);
    save();
  }
  $('#pantry').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip && chip.dataset.k) { togglePantry(chip.dataset.k); renderPantry(); renderIdeas(); return; }
    if (chip && chip.dataset.add) {
      pantry.add(chip.dataset.add); save();
      pantryQuery = ''; $('#pantry-search').value = '';
      renderPantry(); renderIdeas(); toast(`„${chip.dataset.add}“ hinzugefügt`); return;
    }
    if (e.target.closest('[data-clear]')) {
      actionSheet('Alle Zutaten aus dem Vorrat entfernen?', [{ label: 'Alle entfernen', danger: true, fn: () => { pantry.clear(); save(); renderPantry(); renderIdeas(); } }]);
    }
  });
  $('#pantry-search').addEventListener('input', debounce((e) => { pantryQuery = e.target.value; renderPantry(); }, 120));
  $('#cook-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('#cook-seg button').forEach((x) => x.classList.toggle('on', x === b));
    $('.cook-grid').classList.toggle('ideas', b.dataset.pane === 'ideas');
    window.scrollTo(0, 0);
  });

  // =====================================================================
  // Vorschläge
  // =====================================================================
  const ideaFilter = { veg: false, quick: false, fav: false, own: false };
  const ideaLimit = { 0: 25, 1: 25, 2: 25 };
  const FILTERS = [['veg', 'Vegetarisch'], ['quick', 'Bis 30 Min'], ['fav', 'Favoriten'], ['own', 'Meine Rezepte']];

  function passes(r, f) {
    if (f.veg && !diet(r).veg) return false;
    if (f.vegan && !diet(r).vegan) return false;
    if (f.quick && !(r.time && r.time <= 30)) return false;
    if (f.fav && !fav.has(r.id)) return false;
    if (f.own && !r.own) return false;
    return true;
  }

  function recipeRow(r, m) {
    let trail = '', sub = esc(metaLine(r));
    if (m) {
      if (!m.missing.length) trail = '<span class="badge ok">Alles da</span>';
      else {
        trail = `<span class="badge miss">${m.missing.length === 1 ? '1 fehlt' : m.missing.length + ' fehlen'}</span>`;
        if (m.missing.length <= 3) sub += `<br>Fehlt: ${esc(m.missing.map((i) => i.key).join(', '))}`;
      }
    }
    if (fav.has(r.id)) trail = `<svg style="width:16px;height:16px;color:var(--red);fill:currentColor"><use href="#i-heart"/></svg> ` + trail;
    return `<button class="row" data-open="${esc(r.id)}"><div class="row-main"><div class="row-title">${esc(r.title)}</div><div class="row-sub">${sub}</div></div><div class="row-trail">${trail}</div>${icon('chev', 'chev')}</button>`;
  }

  function computeIdeas() {
    return all().filter((r) => passes(r, ideaFilter)).map((r) => Core.match(r, pantry))
      .filter((m) => m.used > 0 && m.missing.length <= 2)
      .sort((a, b) => a.missing.length - b.missing.length || (b.used / b.total) - (a.used / a.total) || b.used - a.used || (b.recipe.own - a.recipe.own));
  }

  function renderIdeas() {
    $('#ideas-filter').innerHTML = FILTERS.map(([k, l]) => `<button class="chip ${ideaFilter[k] ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
    const el = $('#ideas');
    if (!pantry.size) {
      $('#seg-ideas-count').textContent = '';
      el.innerHTML = `<div class="empty"><strong>Was hast du da?</strong>Wähle unter „Vorrat“ die Zutaten aus, die du zu Hause hast. Hier erscheinen dann passende Rezepte.<br><button class="btn" data-goto-pantry>Zutaten auswählen</button></div>`;
      return;
    }
    const ideas = computeIdeas();
    $('#seg-ideas-count').textContent = `(${ideas.length})`;
    if (!ideas.length) {
      el.innerHTML = `<div class="empty"><strong>Noch nichts Passendes</strong>Wähle ein paar Zutaten mehr aus${Object.values(ideaFilter).some(Boolean) ? ' oder entferne Filter' : ''}. Angezeigt werden Rezepte, bei denen höchstens 2 Zutaten fehlen.</div>`;
      return;
    }
    const groups = [[0, 'Jetzt kochbar'], [1, 'Es fehlt 1 Zutat'], [2, 'Es fehlen 2 Zutaten']];
    el.innerHTML = groups.map(([n, label]) => {
      const list = ideas.filter((m) => m.missing.length === n);
      if (!list.length) return '';
      const shown = list.slice(0, ideaLimit[n]);
      return `<div class="group-head"><span>${label}</span><span>${list.length}</span></div>
        <div class="group">${shown.map((m) => recipeRow(m.recipe, m)).join('')}</div>
        ${list.length > shown.length ? `<button class="more-btn" data-more="${n}">${list.length - shown.length} weitere anzeigen</button>` : ''}`;
    }).join('') + '<p class="group-foot">Kräuter und Gewürze zählen nicht als fehlend – sie stehen aber im Rezept.</p>';
  }
  $('#ideas-filter').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { ideaFilter[b.dataset.f] = !ideaFilter[b.dataset.f]; renderIdeas(); } });
  $('#ideas').addEventListener('click', (e) => {
    const more = e.target.closest('[data-more]'); if (more) { ideaLimit[more.dataset.more] += 50; renderIdeas(); return; }
    if (e.target.closest('[data-goto-pantry]')) { $('#cook-seg button[data-pane="pantry"]').click(); return; }
  });

  // =====================================================================
  // Rezeptliste
  // =====================================================================
  let recipeQuery = '';
  const recFilter = { fav: false, own: false, veg: false, vegan: false, quick: false, cat: null };
  const REC_TOGGLES = [['fav', 'Favoriten'], ['own', 'Meine Rezepte'], ['veg', 'Vegetarisch'], ['vegan', 'Vegan'], ['quick', 'Bis 30 Min']];

  function renderRecipes() {
    $('#recipe-filter').innerHTML = REC_TOGGLES.map(([k, l]) => `<button class="chip ${recFilter[k] ? 'on' : ''}" data-f="${k}">${l}</button>`).join('') +
      '<span class="divider"></span>' + CATS.map((c) => `<button class="chip ${recFilter.cat === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
    const q = norm(recipeQuery);
    const words = q.split(/\s+/).filter(Boolean);
    const list = all().filter((r) => passes(r, recFilter) && (!recFilter.cat || r.cat === recFilter.cat) && words.every((w) => haystack(r).includes(w)));
    const match = pantry.size ? (r) => Core.match(r, pantry) : () => null;
    const el = $('#recipe-list');
    if (!list.length) {
      el.innerHTML = `<div class="empty"><strong>Keine Rezepte gefunden</strong>${recFilter.own && !own.length ? 'Du hast noch keine eigenen Rezepte.<br><button class="btn" data-add-recipe>Rezept hinzufügen</button>' : 'Versuche einen anderen Suchbegriff oder Filter.'}</div>`;
      return;
    }
    const filtered = q || recFilter.cat || REC_TOGGLES.some(([k]) => recFilter[k]);
    if (filtered) {
      el.innerHTML = `<div class="group-head"><span>${list.length} ${list.length === 1 ? 'Rezept' : 'Rezepte'}</span></div><div class="group">${list.map((r) => recipeRow(r, match(r))).join('')}</div>`;
      return;
    }
    const sections = [];
    if (own.length) sections.push([OWN_CAT, list.filter((r) => r.own)]);
    for (const c of CATS) sections.push([c, list.filter((r) => !r.own && r.cat === c)]);
    el.innerHTML = sections.filter(([, l]) => l.length).map(([c, l]) => `<div class="group-head"><span>${esc(c)}</span><span>${l.length}</span></div><div class="group">${l.map((r) => recipeRow(r, match(r))).join('')}</div>`).join('');
  }
  $('#recipe-search').addEventListener('input', debounce((e) => { recipeQuery = e.target.value; renderRecipes(); }, 150));
  $('#recipe-filter').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.f) recFilter[b.dataset.f] = !recFilter[b.dataset.f];
    if (b.dataset.c) recFilter.cat = recFilter.cat === b.dataset.c ? null : b.dataset.c;
    renderRecipes();
  });
  $('#recipe-list').addEventListener('click', (e) => { if (e.target.closest('[data-add-recipe]')) addMenu(); });

  // Rezept öffnen (aus allen Listen)
  document.addEventListener('click', (e) => {
    const row = e.target.closest('[data-open]');
    if (row) openDetail(row.dataset.open);
  });

  // =====================================================================
  // Rezeptdetail
  // =====================================================================
  let detail = null; // {id, serv}
  function openDetail(id) {
    const r = byId(id); if (!r) return;
    detail = { id, serv: r.serv || null };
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
    const tag = (i) => i.basic ? 'immer da' : i.optional ? 'optional' : i.spice ? 'Gewürz' : '';
    $('#detail').innerHTML = `
      <div class="page-bar">
        <button class="btn-glass" data-back aria-label="Zurück">${icon('back')}</button>
        <div class="right">
          <button class="btn-glass ${fav.has(r.id) ? 'on' : ''}" data-fav aria-label="Favorit">${icon('heart')}</button>
          <button class="btn-glass" data-menu aria-label="Mehr">${icon('more')}</button>
        </div>
      </div>
      <div class="page-body">
        ${r.photo ? '<img class="hero" id="hero" alt="">' : ''}
        <h1 class="d-title">${esc(r.title)}</h1>
        <div class="d-meta">
          ${r.time ? `<span>${icon('clock')}${r.time} Min</span>` : ''}
          <span>${esc(r.cat)}</span>
          ${d.vegan ? '<span>vegan</span>' : d.veg ? '<span>vegetarisch</span>' : ''}
          ${r.own ? '<span>Eigenes Rezept</span>' : ''}
        </div>
        ${status}
        <div class="group-head"><span>Zutaten</span>
          ${detail.serv ? `<div class="stepper" style="text-transform:none"><button data-serv="-1" aria-label="Weniger">${icon('minus')}</button><b>${detail.serv}</b><button data-serv="1" aria-label="Mehr">${icon('plus')}</button></div>` : ''}
        </div>
        <div class="group">${m.items.map((i) => `
          <button class="row ing ${i.basic ? 'basic' : i.have ? 'have' : ''}" data-ing="${esc(i.key)}" ${i.basic ? 'disabled' : ''}>
            <span class="mark">${icon('check')}</span>
            <span class="row-main"><span class="row-title">${esc(Core.scaleLine(i.line, factor))}</span></span>
            <span class="tag">${tag(i)}</span>
          </button>`).join('')}</div>
        <p class="group-foot">${detail.serv ? `Mengen für ${detail.serv} ${detail.serv === 1 ? 'Portion' : 'Portionen'}. ` : ''}Tippe auf eine Zutat, um sie im Vorrat an- oder abzuhaken.</p>
        ${m.missing.length || spicesMissing.length ? `<div class="d-actions"><button class="btn plain full" data-shop>${icon('cart')}Fehlende auf die Einkaufsliste</button></div>` : ''}
        <div class="group-head">Zubereitung</div>
        ${r.steps.length ? `<ol class="steps">${r.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ol>` : '<p class="group-foot">Keine Zubereitung eingetragen.</p>'}
        ${r.steps.length ? `<div class="d-actions"><button class="btn full" data-cook>${icon('play')}Kochmodus starten</button></div>` : ''}
      </div>`;
    if (r.photo) photoUrl(r.id).then((u) => { const h = $('#hero'); if (h && u) h.src = u; else if (h) h.remove(); });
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
    if (t.matches('[data-menu]')) {
      const items = r.own
        ? [{ label: 'Bearbeiten', fn: () => openEditor(r) }, { label: 'Rezept löschen', danger: true, fn: () => confirmDelete(r) }]
        : [{ label: 'Als eigenes Rezept kopieren und bearbeiten', fn: () => openEditor({ ...r, id: null, own: true, title: r.title, photo: false }) }];
      items.push({ label: 'Rezept als Text kopieren', fn: () => copyRecipe(r) });
      actionSheet(r.title, items);
    }
  });

  function confirmDelete(r) {
    actionSheet(`„${r.title}“ wirklich löschen?`, [{
      label: 'Löschen', danger: true, fn: () => {
        own = own.filter((x) => x.id !== r.id); fav.delete(r.id); photoDel(r.id); save();
        closeTop(); toast('Rezept gelöscht');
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
    renderCook(); keepAwake(true);
    pushOverlay(() => { $('#cookmode').hidden = true; cook = null; keepAwake(false); });
  }
  function renderCook() {
    const { r, i, factor } = cook; const n = r.steps.length;
    const step = r.steps[i];
    // Zutaten, die in diesem Schritt erwähnt werden
    const lower = norm(step);
    const used = r.ings.filter((l) => {
      const p = Core.parseLine(l); const res = Core.resolve(l);
      const words = [res.key, p.name.split(/[ ,(]/)[0]].map(norm).filter((w) => w.length > 2);
      return !res.basic && words.some((w) => lower.includes(w.slice(0, Math.max(4, w.length - 2))));
    }).map((l) => Core.scaleLine(l, factor));
    $('#cookmode').innerHTML = `
      <div class="cm-top">
        <button class="btn-glass" data-cm="close" aria-label="Schließen">${icon('x')}</button>
        <div class="cm-title">${esc(r.title)}</div>
        <span style="width:40px"></span>
      </div>
      <div class="cm-progress"><div style="width:${((i + 1) / n) * 100}%"></div></div>
      <div class="cm-step">
        <div class="n">Schritt ${i + 1} von ${n}</div>
        <p>${esc(step)}</p>
        ${used.length ? `<div class="cm-ings">${used.map(esc).join(' · ')}</div>` : ''}
      </div>
      <div class="cm-nav">
        <button class="btn plain" data-cm="prev" ${i === 0 ? 'disabled' : ''}>Zurück</button>
        <button class="btn" data-cm="next">${i === n - 1 ? 'Fertig' : 'Weiter'}</button>
      </div>`;
  }
  $('#cookmode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cm]'); if (!b || !cook) return;
    if (b.dataset.cm === 'close') return closeTop();
    if (b.dataset.cm === 'prev' && cook.i > 0) cook.i--;
    else if (b.dataset.cm === 'next') { if (cook.i >= cook.r.steps.length - 1) { closeTop(); toast('Guten Appetit!'); return; } cook.i++; }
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
  $('#sheet').addEventListener('click', (e) => { if (e.target.matches('[data-dismiss]')) requestCloseSheet(); });
  let sheetDirty = false;
  function requestCloseSheet() {
    if (!sheetDirty) return closeTop();
    actionSheet('Änderungen verwerfen?', [{ label: 'Verwerfen', danger: true, fn: () => { sheetDirty = false; closeTop(); } }]);
  }

  // ----- Editor -----
  let edit = null; // {base, photoBlob, photoRemoved}
  function openEditor(base = null, notice = '') {
    const r = base || { id: null, title: '', cat: OWN_CAT, time: null, serv: 2, ings: [], steps: [], photo: false };
    edit = { base: r, photoBlob: null, photoRemoved: false };
    sheetDirty = !!notice;
    const catOpts = [OWN_CAT, ...CATS].map((c) => `<option ${c === r.cat ? 'selected' : ''}>${esc(c)}</option>`).join('');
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
          <div class="field"><label for="ed-cat">Kategorie</label><select id="ed-cat">${catOpts}</select></div>
          <div class="field"><label for="ed-time">Zeit (Min)</label><input id="ed-time" type="number" inputmode="numeric" min="0" placeholder="–" value="${r.time ?? ''}"></div>
          <div class="field"><label for="ed-serv">Portionen</label><input id="ed-serv" type="number" inputmode="numeric" min="1" placeholder="–" value="${r.serv ?? ''}"></div>
        </div>
        <div class="group-head">Zutaten</div>
        <textarea class="area" id="ed-ings" placeholder="Eine Zutat pro Zeile, z. B.&#10;200 g Nudeln&#10;1 Zwiebel&#10;100 ml Sahne">${esc(r.ings.join('\n'))}</textarea>
        <div class="recog" id="ed-recog"></div>
        <div class="group-head">Zubereitung</div>
        <textarea class="area" id="ed-steps" placeholder="Ein Schritt pro Zeile">${esc(r.steps.join('\n'))}</textarea>
        <p class="group-foot">Jede Zeile wird ein Schritt im Kochmodus.</p>
        <div class="group-head">Foto (optional)</div>
        <div class="group"><div class="row photo-pick" id="ed-photo"></div></div>
      </div>`, () => { edit = null; });
    renderRecog(); renderEdPhoto();
  }
  function renderRecog() {
    const lines = $('#ed-ings').value.split('\n').map((l) => l.trim()).filter(Boolean);
    $('#ed-recog').innerHTML = lines.length
      ? lines.map((l) => { const r = Core.resolve(l); return `<span class="${r.known ? '' : 'unk'}">${esc(r.key)}</span>`; }).join('') + '<span class="unk" style="background:none">Grün = für die Suche erkannt</span>'
      : '';
  }
  async function renderEdPhoto() {
    const box = $('#ed-photo'); if (!box || !edit) return;
    let url = null;
    if (edit.photoBlob) url = URL.createObjectURL(edit.photoBlob);
    else if (edit.base.photo && edit.base.id && !edit.photoRemoved) url = await photoUrl(edit.base.id);
    box.innerHTML = url
      ? `<img src="${url}" alt=""><span class="row-main"></span><button class="btn plain" data-ed="photo" style="min-height:38px;font-size:15px">Ändern</button><button class="btn plain" data-ed="nophoto" style="min-height:38px;font-size:15px;color:var(--red)">Entfernen</button>`
      : `<span class="ico-box">${icon('photo')}</span><span class="row-main row-title">Kein Foto</span><button class="btn plain" data-ed="photo" style="min-height:38px;font-size:15px">Foto wählen</button>`;
  }
  $('#sheet-panel').addEventListener('input', (e) => {
    sheetDirty = true;
    if (e.target.id === 'ed-ings') renderRecogDebounced();
  });
  const renderRecogDebounced = debounce(renderRecog, 250);
  $('#sheet-panel').addEventListener('click', (e) => {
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
    const rec = { id, title, cat: $('#ed-cat').value, time: num($('#ed-time').value), serv: num($('#ed-serv').value), ings, steps, photo };
    if (isNew) own.unshift(rec); else own = own.map((x) => (x.id === id ? rec : x));
    save();
    sheetDirty = false;
    closeTop(() => {
      toast('Rezept gesichert');
      if (detail) { detail = { id, serv: rec.serv }; renderDetail(); $('#detail').scrollTop = 0; }
      else if (isNew) openDetail(id);
      renderView();
    });
  }

  // ----- Import (Live Text / Einfügen) -----
  function openImport() {
    sheetDirty = false;
    openSheet(`
      <div class="sheet-bar">
        <button class="l" data-im="cancel">Abbrechen</button>
        <h2>Rezept einfügen</h2>
        <button class="r" data-im="next">Weiter</button>
      </div>
      <div class="sheet-body">
        <div class="group-head">So geht’s mit einem Foto</div>
        <ol class="howto">
          <li><span>Öffne das Foto des Rezepts in der <b>Fotos</b>-App oder richte die <b>Kamera</b> darauf.</span></li>
          <li><span>Halte den Finger auf den Text, tippe auf <b>Alle auswählen</b> und dann auf <b>Kopieren</b>. Wird nichts markiert, tippe zuerst auf das Live-Text-Symbol unten rechts.</span></li>
          <li><span>Komm zurück und tippe auf <b>Einfügen</b>. Die App teilt den Text in Zutaten und Schritte auf.</span></li>
        </ol>
        <p class="group-foot">Das klappt genauso mit Text von Rezept-Webseiten oder aus Nachrichten.</p>
        <div class="d-actions"><button class="btn full" data-im="paste">${icon('paste')}Einfügen</button></div>
        <div class="group-head">Text</div>
        <textarea class="area" id="im-text" placeholder="Oder hier hineintippen bzw. einfügen …" style="min-height:220px"></textarea>
      </div>`);
  }
  $('#sheet-panel').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-im]'); if (!b) return;
    const a = b.dataset.im;
    if (a === 'cancel') return requestCloseSheet();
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
  function importNext() {
    const text = $('#im-text').value;
    if (!text.trim()) { toast('Bitte zuerst Text einfügen'); return; }
    const p = Core.parseRecipeText(text);
    if (!p.ings.length && !p.steps.length) { toast('Darin wurde kein Rezept erkannt'); return; }
    const known = p.ings.filter((l) => Core.resolve(l).known).length;
    const notice = `<b>Erkannt:</b> ${p.ings.length} Zutaten (${known} davon für die Suche), ${p.steps.length} Schritte. Bitte kurz prüfen und dann sichern.`;
    sheetDirty = false;
    closeTop(() => openEditor({ id: null, title: p.title, cat: OWN_CAT, time: p.time, serv: p.serv, ings: p.ings, steps: p.steps, photo: false }, notice));
  }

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
        <div class="d-actions"><button class="btn plain full" data-act="topantry">Erledigte in den Vorrat übernehmen</button></div>`;
    }
    el.innerHTML = html;
  }
  $('#shop-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#shop-input').value.trim(); if (!v) return;
    const r = Core.resolve(v);
    if (r.known) addToShop([v], '');
    else { shop.push({ id: uid(), key: v, known: false, amounts: [], from: [], done: false }); save(); }
    $('#shop-input').value = ''; renderShop();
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
    $('#more').innerHTML = `
      <div class="group-head">Rezepte</div>
      <div class="group">
        <button class="row" data-m="import"><span class="ico-box">${icon('paste')}</span><span class="row-main row-title">Rezept aus Foto oder Text einfügen</span>${icon('chev', 'chev')}</button>
        <button class="row" data-m="new"><span class="ico-box">${icon('edit')}</span><span class="row-main row-title">Neues Rezept von Hand</span>${icon('chev', 'chev')}</button>
      </div>
      <div class="group-head">Daten übertragen</div>
      <div class="group">
        <button class="row" data-m="export"><span class="ico-box">${icon('share')}</span><span class="row-main row-title">Backup exportieren</span>${icon('chev', 'chev')}</button>
        <button class="row" data-m="restore"><span class="ico-box">${icon('download')}</span><span class="row-main row-title">Backup importieren</span>${icon('chev', 'chev')}</button>
      </div>
      <p class="group-foot">Das Backup enthält deine eigenen Rezepte mit Fotos, Favoriten, Vorrat und Einkaufsliste. Schick die Datei z. B. per AirDrop vom iPhone aufs iPad und importiere sie dort.</p>
      <div class="group-head">Zurücksetzen</div>
      <div class="group">
        <button class="row tint" data-m="clearpantry">Vorrat leeren</button>
        <button class="row danger" data-m="wipe">Alle eigenen Daten löschen</button>
      </div>
      <p class="group-foot">${COLL.length} Rezepte in der Sammlung · ${own.length} eigene · ${fav.size} Favoriten<br>Alle Daten bleiben auf diesem Gerät.</p>`;
  }
  $('#more').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const a = b.dataset.m;
    if (a === 'import') openImport();
    if (a === 'new') openEditor();
    if (a === 'export') exportBackup();
    if (a === 'restore') $('#file-backup').click();
    if (a === 'clearpantry') actionSheet('Alle Zutaten aus dem Vorrat entfernen?', [{ label: 'Vorrat leeren', danger: true, fn: () => { pantry.clear(); save(); toast('Vorrat geleert'); } }]);
    if (a === 'wipe') actionSheet('Eigene Rezepte, Favoriten, Vorrat und Einkaufsliste werden gelöscht. Tipp: Vorher ein Backup exportieren.', [{
      label: 'Alles löschen', danger: true, fn: async () => {
        for (const r of own) if (r.photo) await photoDel(r.id);
        pantry.clear(); own = []; fav.clear(); shop = []; save(); renderMore(); updateBadge(); toast('Alle Daten gelöscht');
      }
    }]);
  });

  async function exportBackup() {
    const photos = {};
    for (const r of own) if (r.photo) { const b = await photoGet(r.id); if (b) photos[r.id] = await blobToDataUrl(b); }
    const data = { app: 'was-koche-ich', v: 2, exported: new Date().toISOString(), pantry: [...pantry], own, fav: [...fav], shop, photos };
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
          const rec = { id: String(r.id), title: String(r.title), cat: String(r.cat || OWN_CAT), time: +r.time || null, serv: +r.serv || null, ings: r.ings.map(String), steps: (r.steps || []).map(String), photo: !!(d.photos && d.photos[r.id]) };
          own = own.filter((x) => x.id !== rec.id).concat(rec);
          if (rec.photo) { try { await photoPut(rec.id, dataUrlToBlob(d.photos[r.id])); photoUrls.delete(rec.id); } catch { rec.photo = false; } }
        }
        (d.fav || []).forEach((x) => fav.add(String(x)));
        (d.pantry || []).forEach((x) => pantry.add(String(x)));
        for (const s of d.shop || []) if (s && s.id && !shop.some((x) => x.id === s.id)) shop.push({ id: String(s.id), key: String(s.key), known: !!s.known, amounts: (s.amounts || []).map(String), from: (s.from || []).map(String), done: !!s.done });
        save(); renderView(); updateBadge(); toast('Backup importiert');
      }
    }]);
  });

  // =====================================================================
  // Start
  // =====================================================================
  load();
  migrateV1();
  updateBadge();
  showView('v-cook');
  if (pantry.size) $('#cook-seg button[data-pane="ideas"]').click();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
