(() => {
  'use strict';

  // ---------- Hilfsfunktionen ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').toLowerCase().trim();
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Speicher voll – Foto wird nicht gespeichert'); return false; } }
  };
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Katalog / Übersetzung ----------
  const ALL_DE = [];                // alle bekannten deutschen Zutaten
  const EN_TO_DE = new Map();       // englischer Alias (lowercase) -> deutsch
  const DE_TERMS = [];              // [Suchbegriff, deutsch] für eigene Rezepte
  for (const [, items] of Object.entries(CATALOG)) {
    for (const [de, aliases] of Object.entries(items)) {
      ALL_DE.push(de);
      DE_TERMS.push([norm(de), de]);
      for (const a of aliases) EN_TO_DE.set(norm(a), de);
      for (const syn of (SYNONYMS_DE[de] || [])) DE_TERMS.push([norm(syn), de]);
    }
  }
  DE_TERMS.sort((a, b) => b[0].length - a[0].length); // längste zuerst
  const EN_KEYS = [...EN_TO_DE.keys()].sort((a, b) => b.length - a.length);
  const SPICES_DE = new Set(Object.keys(CATALOG['Kräuter & Gewürze']));
  const SPICE_EN_RE = /(powder|seeds?|ground|masala|cardamom|clove|fenugreek|flakes|saffron|turmeric|allspice|spice|herbs|mint|dill|chives|sage|tarragon|star anise|sumac|zest|extract|cayenne|seasoning|nutmeg|thyme|bay lea|oregano|parsley|coriander|basil|rosemary|cinnamon|paprika|cumin)/i;
  const isSpiceDe = (de) => SPICES_DE.has(de);
  const isSpiceEn = (en, de) => (de ? isSpiceDe(de) : SPICE_EN_RE.test(en)) || /(powder|seeds|flakes|masala)\b/i.test(en);
  const BASICS_DE_N = BASICS_DE.map(norm);
  const BASICS_EN_N = new Set(BASICS_EN.map(norm));

  const singular = (w) => w.replace(/(ies)$/, 'y').replace(/(oes|ses)$/, (m) => m.slice(0, -2)).replace(/s$/, '');

  function enToDe(name) {
    const n = norm(name);
    if (EN_TO_DE.has(n)) return EN_TO_DE.get(n);
    const sn = singular(n);
    for (const k of EN_KEYS) {
      const sk = singular(k);
      if (sn === sk || new RegExp(`\\b${sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(sn)) return EN_TO_DE.get(k);
    }
    return null;
  }

  const UNIT_RE = /^[\d\s.,/½¼¾⅓-]*(?:(?:g|kg|mg|ml|l|cl|dl|el|tl|tasse[n]?|prise[n]?|pck\.?|päckchen|packung(?:en)?|dose[n]?|bund|stk\.?|stück|scheibe[n]?|zehe[n]?|becher|msp\.?|etwas|n\.?\s?b\.?|evtl\.?|ca\.?|große?n?|kleine?n?|mittelgroße?n?|frische?n?|gehackte?n?)\b\.?\s*)*/i;
  function cleanIngredient(line) {
    return String(line).replace(UNIT_RE, '').replace(/\(.*?\)/g, '').replace(/,.*$/, '').trim();
  }
  // Kurze Begriffe (z. B. "ei") nur als ganzes Wort zählen.
  const termIn = (n, t) => t.length > 3 ? n.includes(t) : new RegExp(`(^|[^a-zäöüß])${t}($|[^a-zäöüß])`).test(n);
  // Ordnet eine Zutatenzeile eines eigenen Rezepts einer bekannten Zutat zu.
  function resolveDe(line) {
    const n = norm(line);
    for (const b of BASICS_DE_N) if (new RegExp(`(^|[^a-zäöüß])${b}($|[^a-zäöüß])`).test(n) && n.length < b.length + 25 && !DE_TERMS.some(([t]) => t !== b && termIn(n, t))) return { name: BASICS_DE[BASICS_DE_N.indexOf(b)], basic: true };
    for (const [term, de] of DE_TERMS) if (termIn(n, term)) return { name: de, basic: false };
    const c = cleanIngredient(line);
    return { name: c ? c.charAt(0).toUpperCase() + c.slice(1) : line, basic: false };
  }

  // ---------- Zustand ----------
  let selected = new Set(store.get('selected', []));
  let custom = store.get('customIngredients', []);
  let recipes = store.get('recipes', null);
  if (!recipes) { recipes = SAMPLE_RECIPES.map((r) => ({ ...r })); store.set('recipes', recipes); }
  const saveSel = () => { store.set('selected', [...selected]); };
  const saveRecipes = () => store.set('recipes', recipes);
  const has = (deName) => selected.has(deName) || [...selected].some((s) => norm(s) === norm(deName));

  // ---------- Tabs ----------
  document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === b.dataset.view));
    $('#subtitle').textContent = b.dataset.view === 'view-cook' ? 'Wähle deine Zutaten aus' : 'Eigene Rezepte verwalten';
    if (b.dataset.view === 'view-recipes') renderRecipeList();
    window.scrollTo(0, 0);
  }));

  // ---------- Zutatenauswahl ----------
  const openCats = new Set(store.get('openCats', ['Gemüse']));
  function renderPantry() {
    const cats = { ...Object.fromEntries(Object.entries(CATALOG).map(([c, items]) => [c, Object.keys(items)])) };
    if (custom.length) cats['Eigene Zutaten'] = custom;
    $('#categories').innerHTML = Object.entries(cats).map(([cat, items]) => {
      const n = items.filter((i) => selected.has(i)).length;
      return `<details class="cat" data-cat="${esc(cat)}" ${openCats.has(cat) ? 'open' : ''}>
        <summary><span>${esc(cat)}${n ? `<span class="count">${n}</span>` : ''}</span></summary>
        <div class="chips">${items.map((i) => `<button class="chip ${selected.has(i) ? 'on' : ''}" data-ing="${esc(i)}">${esc(i)}</button>`).join('')}</div>
      </details>`;
    }).join('');
    $('#selected').innerHTML = [...selected].map((i) => `<button class="chip on" data-ing="${esc(i)}" aria-label="${esc(i)} entfernen">${esc(i)} ✕</button>`).join('');
  }
  function toggle(ing) {
    selected.has(ing) ? selected.delete(ing) : selected.add(ing);
    saveSel(); renderPantry(); scheduleResults();
  }
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-ing]');
    if (chip && chip.closest('.pantry')) toggle(chip.dataset.ing);
  });
  $('#categories').addEventListener('toggle', (e) => {
    const d = e.target; if (!d.dataset || !d.dataset.cat) return;
    d.open ? openCats.add(d.dataset.cat) : openCats.delete(d.dataset.cat);
    store.set('openCats', [...openCats]);
  }, true);
  $('#clear-sel').addEventListener('click', () => { selected.clear(); saveSel(); renderPantry(); scheduleResults(); });
  $('#custom-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#custom-input').value.trim(); if (!v) return;
    const known = resolveDe(v);
    const name = ALL_DE.includes(known.name) ? known.name : v.charAt(0).toUpperCase() + v.slice(1);
    if (!ALL_DE.includes(name) && !custom.includes(name)) { custom.push(name); store.set('customIngredients', custom); }
    selected.add(name); saveSel();
    $('#custom-input').value = ''; renderPantry(); scheduleResults();
  });

  // ---------- Matching eigene Rezepte ----------
  function matchOwn(r) {
    const items = r.ingredients.filter((l) => l.trim()).map((line) => {
      const res = resolveDe(line);
      return { line, name: res.name, have: res.basic || has(res.name), basic: res.basic, spice: isSpiceDe(res.name) };
    });
    const missing = items.filter((i) => !i.have && !i.spice);
    const used = items.filter((i) => i.have && !i.basic).length;
    return { recipe: r, items, missing, used };
  }

  // ---------- TheMealDB ----------
  const API = 'https://www.themealdb.com/api/json/v1/1/';
  const cache = store.get('mealCache', {});
  async function apiGet(path) {
    if (cache[path] && Date.now() - cache[path].t < 7 * 864e5) return cache[path].d;
    const res = await fetch(API + path);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    cache[path] = { t: Date.now(), d };
    const keys = Object.keys(cache);
    if (keys.length > 400) keys.slice(0, 100).forEach((k) => delete cache[k]);
    store.set('mealCache', cache);
    return d;
  }
  function mealIngredients(m) {
    const out = [];
    for (let i = 1; i <= 20; i++) {
      const name = (m['strIngredient' + i] || '').trim();
      if (!name) continue;
      out.push({ en: name, measure: (m['strMeasure' + i] || '').trim(), de: enToDe(name), basic: BASICS_EN_N.has(norm(name)) });
    }
    return out;
  }
  async function searchDb(sel) {
    const queries = sel.map((de) => {
      for (const items of Object.values(CATALOG)) if (items[de]) return [de, items[de][0]];
      return null;
    }).filter(Boolean).slice(0, 8);
    if (!queries.length) return [];
    const hits = new Map();
    await Promise.all(queries.map(async ([, en]) => {
      const d = await apiGet('filter.php?i=' + encodeURIComponent(en.replace(/ /g, '_')));
      for (const m of d.meals || []) hits.set(m.idMeal, (hits.get(m.idMeal) || 0) + 1);
    }));
    const top = [...hits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([id]) => id);
    const meals = await Promise.all(top.map((id) => apiGet('lookup.php?i=' + id).then((d) => (d.meals || [])[0]).catch(() => null)));
    return meals.filter(Boolean).map((m) => {
      const items = mealIngredients(m).map((i) => ({ ...i, have: i.basic || (i.de && has(i.de)), spice: isSpiceEn(i.en, i.de) }));
      const missing = items.filter((i) => !i.have && !i.spice);
      return { meal: m, items, missing, used: items.filter((i) => i.have && !i.basic).length };
    });
  }

  // ---------- Ergebnisse ----------
  let resultTimer, resultRun = 0, lastDb = [];
  function scheduleResults() { clearTimeout(resultTimer); resultTimer = setTimeout(renderResults, 350); }

  const sortMatches = (a, b) => a.missing.length - b.missing.length || b.used - a.used;
  const spiceNote = (m, label) => { const sp = m.items.filter((i) => !i.have && i.spice); return sp.length ? `<div class="missing">Gewürze: ${esc(sp.map(label).join(', '))}</div>` : ''; };
  function ownCard(m) {
    const r = m.recipe;
    return `<button class="card" data-own="${esc(r.id)}">
      ${r.image ? `<img src="${esc(r.image)}" alt="">` : '<div class="ph">🍲</div>'}
      <div class="body"><div class="title">${esc(r.title)}</div>
      ${m.missing.length ? `<span class="badge miss">Es fehlen ${m.missing.length}</span><div class="missing">Fehlt: ${esc(m.missing.map((i) => i.name).join(', '))}</div>` : '<span class="badge ok">Komplett kochbar</span>'}
      ${spiceNote(m, (i) => i.name)}</div></button>`;
  }
  function dbCard(m) {
    const meal = m.meal;
    return `<button class="card" data-meal="${esc(meal.idMeal)}">
      <img src="${esc(meal.strMealThumb)}/preview" alt="" loading="lazy">
      <div class="body"><div class="title">${esc(meal.strMeal)}</div>
      ${m.missing.length ? `<span class="badge miss">Es fehlen ${m.missing.length}</span><div class="missing">Fehlt: ${esc(m.missing.map((i) => i.de || i.en).join(', '))}</div>` : '<span class="badge ok">Komplett kochbar</span>'}
      ${spiceNote(m, (i) => i.de || i.en)}</div></button>`;
  }
  function group(title, list, card) {
    const full = list.filter((m) => !m.missing.length), almost = list.filter((m) => m.missing.length);
    return `<div class="block"><h2>${title}</h2>
      ${full.length ? `<h3>Komplett kochbar (${full.length})</h3><div class="cards">${full.map(card).join('')}</div>` : ''}
      ${almost.length ? `<h3>Fast – es fehlen 1–2 Zutaten (${almost.length})</h3><div class="cards">${almost.map(card).join('')}</div>` : ''}
      ${!list.length ? '<div class="empty">Keine passenden Rezepte gefunden. Wähle noch ein paar Zutaten mehr aus.</div>' : ''}</div>`;
  }

  // Mobil: schwebender Button, der zu den Ergebnissen springt.
  const jump = $('#jump');
  function updateJump() {
    const cards = document.querySelectorAll('#results .card').length;
    const r = $('#results').getBoundingClientRect();
    const cookActive = $('#view-cook').classList.contains('active');
    jump.hidden = !cookActive || !selected.size || r.top < window.innerHeight * 0.6;
    jump.textContent = cards ? `${cards} Rezepte ansehen ↓` : 'Ergebnisse ansehen ↓';
  }
  jump.addEventListener('click', () => $('#results').scrollIntoView({ behavior: 'smooth' }));
  window.addEventListener('scroll', updateJump, { passive: true });
  new MutationObserver(updateJump).observe($('#results'), { childList: true, subtree: true });
  document.querySelector('.tabbar').addEventListener('click', () => setTimeout(updateJump));

  async function renderResults() {
    const run = ++resultRun;
    const el = $('#results');
    if (!selected.size) {
      el.innerHTML = `<div class="empty"><strong>Los geht's!</strong><br>Tippe links bzw. oben auf die Zutaten, die du zu Hause hast. Passende Rezepte erscheinen dann hier.</div>`;
      return;
    }
    const own = recipes.map(matchOwn).filter((m) => m.used > 0 && m.missing.length <= 2).sort(sortMatches);
    const ownHtml = group('Meine Rezepte', own, ownCard);
    el.innerHTML = ownHtml + `<div class="block"><h2>Aus der Rezept-Datenbank</h2><p class="hint"><span class="spinner"></span>Suche passende Rezepte …</p></div>`;
    try {
      const db = (await searchDb([...selected])).filter((m) => m.used > 0 && m.missing.length <= 2).sort(sortMatches);
      if (run !== resultRun) return;
      lastDb = db;
      el.innerHTML = ownHtml + group('Aus der Rezept-Datenbank', db, dbCard) +
        '<p class="hint">Datenbank: TheMealDB (Rezepte auf Englisch).</p>';
    } catch (err) {
      if (run !== resultRun) return;
      el.innerHTML = ownHtml + `<div class="block"><h2>Aus der Rezept-Datenbank</h2><div class="empty">Die Datenbank ist gerade nicht erreichbar (offline?). Deine eigenen Rezepte funktionieren trotzdem.</div></div>`;
    }
  }

  $('#results').addEventListener('click', (e) => {
    const c = e.target.closest('.card'); if (!c) return;
    if (c.dataset.own) showOwn(c.dataset.own);
    if (c.dataset.meal) showMeal(c.dataset.meal);
  });

  // ---------- Sheet ----------
  const sheet = $('#sheet');
  function openSheet(html) { $('#sheet-body').innerHTML = html; sheet.hidden = false; document.body.style.overflow = 'hidden'; $('.sheet-panel').scrollTop = 0; }
  function closeSheet() { sheet.hidden = true; document.body.style.overflow = ''; }
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  function showOwn(id) {
    const r = recipes.find((x) => x.id === id); if (!r) return;
    const m = matchOwn(r);
    openSheet(`
      <h2>${esc(r.title)}</h2>
      ${r.sample ? '<span class="badge src">Beispielrezept</span>' : '<span class="badge src">Eigenes Rezept</span>'}
      ${r.image ? `<img class="detail-img" src="${esc(r.image)}" alt="">` : ''}
      <h3>Zutaten</h3>
      <p class="hint">✓ vorhanden · ✗ fehlt · ○ Gewürz/Kraut (zählt nicht als fehlend)</p>
      <ul class="ing-list">${m.items.map((i) => `<li class="${i.have ? 'have' : 'lack'}"><span class="mark">${i.have ? '✓' : i.spice ? '○' : '✗'}</span><span>${esc(i.line)}</span></li>`).join('')}</ul>
      <h3>Zubereitung</h3>
      <div class="steps">${esc(r.steps || '–')}</div>
      <div class="row">
        <button class="btn alt" data-edit="${esc(r.id)}">Bearbeiten</button>
        <button class="btn ghost" data-del="${esc(r.id)}">Löschen</button>
      </div>`);
  }

  async function showMeal(id) {
    let m = lastDb.find((x) => x.meal.idMeal === id);
    if (!m) return;
    const meal = m.meal;
    openSheet(`
      <h2>${esc(meal.strMeal)}</h2>
      <span class="badge src">Rezept-Datenbank</span>
      ${meal.strArea ? `<span class="badge src">${esc(meal.strArea)}</span>` : ''}
      <img class="detail-img" src="${esc(meal.strMealThumb)}" alt="">
      <h3>Zutaten</h3>
      <p class="hint">✓ vorhanden · ✗ fehlt · ○ Gewürz/Kraut (zählt nicht als fehlend)</p>
      <ul class="ing-list">${m.items.map((i) => `<li class="${i.have ? 'have' : 'lack'}"><span class="mark">${i.have ? '✓' : i.spice ? '○' : '✗'}</span>
        <span>${esc(i.measure)} ${i.de ? `<strong>${esc(i.de)}</strong> <span class="en">(${esc(i.en)})</span>` : esc(i.en)}</span></li>`).join('')}</ul>
      <h3>Zubereitung <small class="en">(englisch)</small></h3>
      <div class="steps">${esc(meal.strInstructions)}</div>
      ${meal.strYoutube ? `<p><a href="${esc(meal.strYoutube)}" target="_blank" rel="noopener">Video ansehen</a></p>` : ''}
      <div class="row"><button class="btn" data-import="${esc(meal.idMeal)}">Zu meinen Rezepten hinzufügen</button></div>`);
  }

  $('#sheet-body').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.edit) openForm(recipes.find((r) => r.id === t.dataset.edit));
    if (t.dataset.del) {
      if (t.dataset.confirm) {
        recipes = recipes.filter((r) => r.id !== t.dataset.del); saveRecipes();
        closeSheet(); renderRecipeList(); scheduleResults(); toast('Rezept gelöscht');
      } else { t.dataset.confirm = '1'; t.textContent = 'Wirklich löschen?'; t.classList.remove('ghost'); }
    }
    if (t.dataset.import) {
      const m = lastDb.find((x) => x.meal.idMeal === t.dataset.import); if (!m) return;
      recipes.unshift({
        id: 'r' + Date.now(), title: m.meal.strMeal,
        ingredients: m.items.map((i) => `${i.measure} ${i.de || i.en}`.trim()),
        steps: m.meal.strInstructions, image: m.meal.strMealThumb + '/preview'
      });
      saveRecipes(); toast('Gespeichert in „Meine Rezepte"'); closeSheet(); scheduleResults();
    }
  });

  // ---------- Rezeptliste ----------
  function renderRecipeList() {
    const el = $('#recipe-list');
    if (!recipes.length) { el.innerHTML = '<div class="empty">Noch keine Rezepte. Lege eins an oder fotografiere ein Rezept ab.</div>'; return; }
    el.innerHTML = recipes.map((r) => `<button class="card" data-own="${esc(r.id)}">
      ${r.image ? `<img src="${esc(r.image)}" alt="">` : '<div class="ph">🍲</div>'}
      <div class="body"><div class="title">${esc(r.title)}</div>
      <div class="missing">${r.ingredients.length} Zutaten${r.sample ? ' · Beispiel' : ''}</div></div></button>`).join('');
  }
  $('#recipe-list').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) showOwn(c.dataset.own); });
  $('#new-recipe').addEventListener('click', () => openForm(null));
  $('#photo-input-list').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) { openForm(null); runOcr(f); }
  });

  // ---------- Formular ----------
  let formImage = null;
  function openForm(r) {
    formImage = r ? r.image || null : null;
    openSheet(`
      <h2>${r ? 'Rezept bearbeiten' : 'Neues Rezept'}</h2>
      <div class="ocr-box">
        <strong>Rezept aus Foto übernehmen</strong>
        <p class="hint" style="margin:4px 0 10px">Fotografiere ein Rezept (Kochbuch, Zettel). Der Text wird erkannt und unten eingetragen – bitte danach kurz prüfen.</p>
        <label class="btn alt small" for="photo-input-form">📷 Foto wählen / aufnehmen</label>
        <input type="file" id="photo-input-form" accept="image/*" hidden>
        <div id="ocr-status"></div>
      </div>
      <form id="recipe-form">
        <label class="field" for="f-title">Titel</label>
        <input type="text" id="f-title" required value="${esc(r ? r.title : '')}">
        <label class="field" for="f-ing">Zutaten <small>(eine pro Zeile, z. B. „200 g Nudeln")</small></label>
        <textarea id="f-ing" required>${esc(r ? r.ingredients.join('\n') : '')}</textarea>
        <label class="field" for="f-steps">Zubereitung</label>
        <textarea id="f-steps">${esc(r ? r.steps : '')}</textarea>
        <div id="f-thumb">${formImage ? `<img class="thumb" src="${esc(formImage)}" alt="">` : ''}</div>
        <div class="row">
          <button class="btn" type="submit">Speichern</button>
          <button class="btn ghost" type="button" data-close>Abbrechen</button>
        </div>
      </form>`);
    $('#photo-input-form').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) runOcr(f); });
    $('#recipe-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const data = {
        title: $('#f-title').value.trim(),
        ingredients: $('#f-ing').value.split('\n').map((l) => l.replace(/^[-•*·]\s*/, '').trim()).filter(Boolean),
        steps: $('#f-steps').value.trim(),
        image: formImage
      };
      if (!data.title || !data.ingredients.length) return;
      if (r) Object.assign(r, data, { sample: false }); else recipes.unshift({ id: 'r' + Date.now(), ...data });
      if (!saveRecipes()) { data.image = null; if (r) r.image = null; else recipes[0].image = null; saveRecipes(); }
      closeSheet(); renderRecipeList(); scheduleResults(); toast('Rezept gespeichert');
    });
  }

  // ---------- Foto-Texterkennung (Tesseract.js) ----------
  let tesseractLoading;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    tesseractLoading = tesseractLoading || new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = ok; s.onerror = () => { tesseractLoading = null; fail(new Error('Laden fehlgeschlagen')); };
      document.head.appendChild(s);
    });
    return tesseractLoading;
  }
  function loadImage(file) {
    return new Promise((ok, fail) => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => ok(img); img.onerror = fail; img.src = url;
    });
  }
  function toCanvas(img, max, gray) {
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    if (gray) ctx.filter = 'grayscale(1) contrast(1.4)';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  async function runOcr(file) {
    const status = $('#ocr-status'); if (!status) return;
    const bar = (p, txt) => { status.innerHTML = `<p class="hint" style="margin:10px 0 0"><span class="spinner"></span>${esc(txt)}</p><div class="progress"><div style="width:${Math.round(p * 100)}%"></div></div>`; };
    try {
      bar(0, 'Foto wird vorbereitet …');
      const img = await loadImage(file);
      formImage = toCanvas(img, 480, false).toDataURL('image/jpeg', 0.7);
      $('#f-thumb').innerHTML = `<img class="thumb" src="${formImage}" alt="">`;
      const canvas = toCanvas(img, 2000, true);
      bar(0.05, 'Texterkennung wird geladen (beim ersten Mal ca. 10 MB) …');
      await loadTesseract();
      const { data } = await Tesseract.recognize(canvas, 'deu', {
        logger: (m) => { if (m.status === 'recognizing text') bar(m.progress, `Text wird erkannt … ${Math.round(m.progress * 100)} %`); }
      });
      const parsed = parseRecipeText(data.text || '');
      if (parsed.title && !$('#f-title').value.trim()) $('#f-title').value = parsed.title;
      if (parsed.ingredients.length) $('#f-ing').value = parsed.ingredients.join('\n');
      if (parsed.steps) $('#f-steps').value = parsed.steps;
      status.innerHTML = parsed.ingredients.length || parsed.steps
        ? '<div class="notice">✓ Text erkannt und eingetragen. Bitte prüfe Titel, Zutaten und Zubereitung, bevor du speicherst.</div>'
        : '<div class="notice">Es konnte kaum Text erkannt werden. Tipp: Foto gerade, scharf und gut beleuchtet aufnehmen.</div>';
    } catch (err) {
      status.innerHTML = `<div class="notice">Texterkennung fehlgeschlagen (${esc(err.message || err)}). Bist du online?</div>`;
    }
  }

  // Zerlegt erkannten Text in Titel, Zutaten und Zubereitung.
  function parseRecipeText(text) {
    const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').replace(/^[-•*·|»]\s*/, '').trim()).filter((l) => l.length > 1 && /[a-zäöüß]/i.test(l));
    const ingHead = lines.findIndex((l) => /^(zutaten|einkaufsliste|für \d+ (personen|portionen))/i.test(l));
    const stepHead = lines.findIndex((l) => /^(zubereitung|so geht'?s|anleitung|schritte|und so geht'?s|zubereiten)/i.test(l));
    const isIng = (l) => l.length <= 45 && (/^[\d½¼¾⅓]/.test(l) || /^(etwas|prise|salz|pfeffer|evtl)/i.test(l) || DE_TERMS.some(([t]) => termIn(norm(l), t)));
    let title = '', ingredients = [], steps = [];
    if (ingHead >= 0) {
      title = lines.slice(0, ingHead).find((l) => l.length > 3 && !/^\d/.test(l)) || '';
      const end = stepHead > ingHead ? stepHead : lines.length;
      const block = lines.slice(ingHead + 1, end);
      if (stepHead > ingHead) { ingredients = block; steps = lines.slice(stepHead + 1); }
      else { ingredients = block.filter(isIng); steps = block.filter((l) => !isIng(l)); }
    } else {
      const firstIng = lines.findIndex(isIng);
      title = lines.slice(0, firstIng > 0 ? firstIng : 1).find((l) => l.length > 3 && !isIng(l)) || '';
      for (const l of lines) { if (l === title) continue; (isIng(l) ? ingredients : steps).push(l); }
      if (stepHead >= 0) steps = steps.filter((l) => l !== lines[stepHead]);
    }
    // Zubereitungszeilen zu Absätzen zusammenfügen (neue Zeile bei Satzende oder Nummer).
    const para = [];
    for (const l of steps) {
      if (!para.length || /^\d+[.)]/.test(l) || /[.!:]$/.test(para[para.length - 1])) para.push(l);
      else para[para.length - 1] += ' ' + l;
    }
    return { title, ingredients, steps: para.join('\n') };
  }

  // ---------- Start ----------
  renderPantry();
  renderResults();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
