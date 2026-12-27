// Systematischer Layout-Prüfer für die App (Playwright).
// Prüft in ~50 Zuständen (alle Tabs, Rezeptseite, Kochmodus, alle Fenster und Menüs) auf iPhone, iPhone SE,
// iPad und im Dunkelmodus: Abstände zwischen Flächen (< 8 px), Überlappungen, zu eng stehende Texte,
// umbrechende/gekürzte Knopftexte und Titel, abgeschnittenen Text, zu kleine Tippflächen (< 28 px),
// waagerechtes Überlaufen und Knöpfe, die ganz unten von schwebenden Leisten (Tab-Leiste, Timer) verdeckt werden.
//
// Aufruf (im Repository-Ordner):
//   python3 -m http.server 8765 &                 # App lokal ausliefern
//   node tools/layout-audit.js /tmp/audit [phone,dark,se,ipad]
// Ergebnis: Befunde in der Konsole, Screenshots + report.json im Ausgabeordner. Ziel: „Zustände mit Befund: 0“.
//
// Für die Synchronisierungs-Fenster (Zustand „verbunden“) optional:
//   - Firestore-Emulator auf 127.0.0.1:8085 (npx firebase-tools emulators:start --only firestore --project demo-koch)
//   - Firebase-SDK lokal: tools/.sdk/firebase-app.js und tools/.sdk/firebase-firestore.js
//     (von https://www.gstatic.com/firebasejs/13.5.1/…, der Test-Browser hat keinen Proxy)
// Fehlt eins davon, werden diese Zustände übersprungen.
const { chromium, devices } = require('playwright');
const fs = require('fs'); const path = require('path');
const OUT = (process.argv[2] || '/tmp/layout-audit') + '/'; fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.argv[3] || '';
const SDK_DIR = path.join(__dirname, '.sdk');
const SDK = fs.existsSync(path.join(SDK_DIR, 'firebase-firestore.js')) ? { 'firebase-app.js': fs.readFileSync(path.join(SDK_DIR, 'firebase-app.js')), 'firebase-firestore.js': fs.readFileSync(path.join(SDK_DIR, 'firebase-firestore.js')) } : null;
const IMG = path.join(__dirname, '..', 'icon-192.png');

function check() {
  const issues = [];
  const W = innerWidth;
  const vis = (e) => {
    if (e.closest('[hidden]')) return false;
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false; }
    // weggescrollt (außerhalb des sichtbaren Bereichs eines scrollenden/abschneidenden Vorfahren)?
    for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (/(auto|scroll|hidden)/.test(cs.overflowY) && x.scrollHeight > x.clientHeight + 2) { const q = x.getBoundingClientRect(); if (r.bottom <= q.top + 1 || r.top >= q.bottom - 1) return false; }
    }
    return true;
  };
  const name = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; if (typeof e.className === 'string' && e.className.trim()) s += '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.'); const t = (e.innerText || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 24); return s + (t ? ` "${t}"` : ''); };
  // Ebene = nächster fixed/sticky-Vorfahr (Inhalte verschiedener Ebenen dürfen sich überlagern)
  const layer = (e) => { for (let x = e; x; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return x; } return document.body; };
  const isSurface = (e) => {
    const t = e.tagName;
    if (['BUTTON', 'TEXTAREA', 'SELECT'].includes(t)) return true;
    if (t === 'INPUT' && !['hidden', 'file'].includes(e.type)) return false; // Eingabefelder stecken in Feldern/Gruppen
    const cs = getComputedStyle(e);
    const bg = cs.backgroundColor; const hasBg = bg && !/rgba\(.*,\s*0\)$/.test(bg) && bg !== 'transparent';
    const hasBorder = parseFloat(cs.borderTopWidth) > 0 && !/rgba\(.*,\s*0\)$/.test(cs.borderTopColor);
    const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
    return hasBg || hasBorder || hasShadow;
  };
  const open = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e : null; };
  const root = open('ring') || (open('actions') && document.getElementById('actions-panel')) || (open('sheet') && document.getElementById('sheet-panel')) || open('cookmode') || open('detail') || open('catpage') || document.getElementById('main');
  const all = [...root.querySelectorAll('*')].filter((e) => !(e instanceof SVGElement) && !['SCRIPT', 'STYLE'].includes(e.tagName) && !e.closest('#toast') && vis(e));
  // horizontaler Überlauf
  if (document.documentElement.scrollWidth > W + 1) issues.push(`Seite läuft waagerecht über (${document.documentElement.scrollWidth}px)`);
  const scrollerOf = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const cs = getComputedStyle(x); if (/(auto|scroll)/.test(cs.overflowX) && x.scrollWidth > x.clientWidth + 2) return x; } return null; };
  for (const e of all) {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if (cs.position !== 'fixed' && !scrollerOf(e) && (r.right > W + 1 || r.left < -1) && !e.closest('.sheet-wrap') ) issues.push(`außerhalb des Bildschirms: ${name(e)} (${Math.round(r.left)}–${Math.round(r.right)})`);
    if (e.closest('.sheet-wrap') && !scrollerOf(e)) { const pr = e.closest('.sheet-panel, .actions-panel, #sheet-panel, #actions-panel'); if (pr) { const q = pr.getBoundingClientRect(); if (r.right > q.right + 1 || r.left < q.left - 1) issues.push(`ragt aus dem Fenster: ${name(e)}`); } }
    // abgeschnittener Text
    if (e.matches('.sheet-bar h2, .sheet-bar button, .btn') && e.scrollWidth > e.clientWidth + 1) issues.push(`Titel/Knopf gekürzt: ${name(e)}`);
    if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 2 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis' && !['INPUT', 'TEXTAREA'].includes(e.tagName)) issues.push(`Text abgeschnitten: ${name(e)}`);
  }
  for (const e of all.filter((x) => x.matches('.rate-txt, .row-trail, .badge, .tag, .chip'))) { const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const tops = new Set(); let tn; while ((tn = tw.nextNode())) { if (!tn.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(tn); for (const x of rg.getClientRects()) if (x.width > 2) tops.add(Math.round(x.top / 6)); } if (tops.size > 1) issues.push(`Kurztext bricht um: ${name(e)}`); }
  // Knöpfe: Text umgebrochen / zu klein
  for (const b of all.filter((e) => e.tagName === 'BUTTON')) {
    const r = b.getBoundingClientRect();
    const after = getComputedStyle(b, '::after'); const ext = after.content !== 'none' && after.position === 'absolute' ? Math.max(0, -parseFloat(after.top) || 0) : 0;
    if ((r.height + 2 * ext < 28 || r.width + 2 * ext < 28) && !b.closest('.chips, .chip-row') && !b.classList.contains('chip')) issues.push(`Tippfläche klein (${Math.round(r.width)}×${Math.round(r.height)}): ${name(b)}`);
    if (b.classList.contains('btn') || b.classList.contains('chip')) {
      const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); const tops = new Set(); let tn;
      while ((tn = tw.nextNode())) { if (!tn.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(tn); for (const x of rg.getClientRects()) if (x.width > 2) tops.add(Math.round(x.top / 6)); }
      if (tops.size > 1) issues.push(`Knopftext bricht um: ${name(b)}`);
    }
  }
  // Abstände zwischen Flächen derselben Ebene
  // sichtbares Rechteck: bei reinen Textknöpfen ohne Innenabstand, zugeschnitten auf scrollende Vorfahren
  const visRect = (e) => {
    let r = e.getBoundingClientRect(); r = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    const cs = getComputedStyle(e);
    const plain = e.tagName === 'BUTTON' && /rgba\(.*,\s*0\)$|transparent/.test(cs.backgroundColor) && !(parseFloat(cs.borderTopWidth) > 0) && cs.boxShadow === 'none';
    if (plain) { r.left += parseFloat(cs.paddingLeft); r.right -= parseFloat(cs.paddingRight); r.top += parseFloat(cs.paddingTop); r.bottom -= parseFloat(cs.paddingBottom); }
    for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) {
      const xs = getComputedStyle(x);
      if (/(auto|scroll|hidden)/.test(xs.overflowY) && x.scrollHeight > x.clientHeight + 2) { const q = x.getBoundingClientRect(); r.top = Math.max(r.top, q.top); r.bottom = Math.min(r.bottom, q.bottom); }
    }
    r.width = r.right - r.left; r.height = r.bottom - r.top; return r;
  };
  const surf = all.filter(isSurface).map((e) => ({ e, r: visRect(e), L: layer(e) })).filter((s) => s.r.width >= 16 && s.r.height >= 16 && s.r.width < W * 1.5);
  const contains = (a, b) => a.e.contains(b.e) || (b.r.left >= a.r.left - 1 && b.r.right <= a.r.right + 1 && b.r.top >= a.r.top - 1 && b.r.bottom <= a.r.bottom + 1);
  const seen = new Set();
  for (let i = 0; i < surf.length; i++) for (let j = i + 1; j < surf.length; j++) {
    const a = surf[i], b = surf[j];
    if (a.L !== b.L || contains(a, b) || contains(b, a)) continue;
    // Zeilen derselben Gruppe liegen absichtlich direkt untereinander
    if (a.e.parentElement === b.e.parentElement && a.e.classList.contains('row') && b.e.classList.contains('row')) continue;
    if (a.e.parentElement === b.e.parentElement && a.e.parentElement.matches('.seg, .stepper, .tabbar, .segmented')) continue;
    if (a.e.closest('.ct-pics') && a.e.closest('.ct-pics') === b.e.closest('.ct-pics')) continue; // Bild-Mosaik in Kategorie-Kacheln
    if (a.e.closest('.group') && a.e.closest('.group') === b.e.closest('.group') && (a.e.closest('.row') || b.e.closest('.row'))) { /* innerhalb einer Zeile prüfen */ if (a.e.closest('.row') !== b.e.closest('.row')) continue; }
    const hOv = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const vOv = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    let msg = null;
    if (hOv > 20 && vOv > 2) msg = `überlappen (${Math.round(vOv)}px)`;
    else if (hOv > 20) { const gap = Math.max(a.r.top, b.r.top) - Math.min(a.r.bottom, b.r.bottom); const small = a.r.height < 34 && b.r.height < 34; if (gap < (small ? 6 : 8)) msg = `untereinander nur ${Math.round(gap)}px Abstand`; }
    else if (vOv > 10) { const gap = Math.max(a.r.left, b.r.left) - Math.min(a.r.right, b.r.right); if (gap < 4) msg = `nebeneinander nur ${Math.round(gap)}px Abstand`; }
    if (msg) { const k = name(a.e) + '|' + name(b.e) + msg; if (!seen.has(k)) { seen.add(k); issues.push(`${msg}: ${name(a.e)} ↔ ${name(b.e)}`); } }
  }
  // Texte nebeneinander (Kinder von Flex/Grid-Containern): Abstand zwischen den sichtbaren Textzeilen
  const textBox = (el) => { const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, box = null; while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width < 1) continue; box = box ? { left: Math.min(box.left, q.left), right: Math.max(box.right, q.right), top: Math.min(box.top, q.top), bottom: Math.max(box.bottom, q.bottom) } : { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; } } return box; };
  for (const c of all) {
    const d = getComputedStyle(c).display; if (!/flex|grid/.test(d)) continue;
    const clipBox = (k, t) => { if (!t) return null; const r = k.getBoundingClientRect(); const x = { left: Math.max(t.left, r.left), right: Math.min(t.right, r.right), top: Math.max(t.top, r.top), bottom: Math.min(t.bottom, r.bottom) }; return x.right > x.left && x.bottom > x.top ? x : null; };
    const kids = [...c.children].filter((k) => vis(k)).map((k) => ({ k, t: clipBox(k, textBox(k)) })).filter((x) => x.t);
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].t, b2 = kids[j].t; const vOv = Math.min(a.bottom, b2.bottom) - Math.max(a.top, b2.top); if (vOv < 6) continue;
      const gap = Math.max(a.left, b2.left) - Math.min(a.right, b2.right);
      if (gap < 6) issues.push(`Texte nebeneinander nur ${Math.round(gap)}px: ${name(kids[i].k)} ↔ ${name(kids[j].k)}`);
    }
  }
  // Ganz unten gescrollt: Schwebende Leisten dürfen keine Bedienelemente verdecken
  const scroller = root.id === 'main' ? document.scrollingElement : root;
  if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
    const bars = ['tabbar', 'timer-dock', 'pi-pill', 'update-banner'].map((id) => document.getElementById(id)).filter((x) => x && !x.hidden && vis(x) && !(root.id !== 'main' && x.id === 'tabbar' && getComputedStyle(x).zIndex < 50));
    for (const el of all.filter((x) => x.matches('button, input, textarea, select, a'))) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
      const top = document.elementFromPoint(x, y);
      for (const bar of bars) if (top && bar.contains(top)) issues.push(`verdeckt von #${bar.id}: ${name(el)}`);
    }
  }
  return [...new Set(issues)];
}

(async () => {
  const emuUp = await fetch('http://127.0.0.1:8085/').then(() => true).catch(() => false);
  const SYNC = !!(SDK && emuUp);
  if (!SYNC) console.log('Hinweis: Emulator oder SDK fehlt – Sync-Zustand „verbunden“ wird übersprungen.');
  const b = await chromium.launch();
  const confs = [['phone', devices['iPhone 15'], 'light'], ['dark', devices['iPhone 15'], 'dark'], ['se', devices['iPhone SE'], 'light'], ['ipad', devices['iPad Pro 11'], 'light']].filter(([n]) => !ONLY || ONLY.split(',').includes(n));
  const report = {};
  for (const [cname, dev, scheme] of confs) {
    const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1, colorScheme: scheme, permissions: [] });
    if (SYNC) await ctx.route('https://www.gstatic.com/firebasejs/**', (r) => r.fulfill({ status: 200, headers: { 'content-type': 'application/javascript', 'access-control-allow-origin': '*' }, body: SDK[r.request().url().split('/').pop()] }));
    await ctx.addInitScript(() => { localStorage.setItem('wkich.sync.emu', '127.0.0.1:8085'); });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('http://localhost:8765/'); await p.evaluate(() => { const k = Object.keys(localStorage).filter((x) => x !== 'wkich.sync.emu'); k.forEach((x) => localStorage.removeItem(x)); }); await p.reload(); await p.waitForTimeout(600);
    const shot = async (tag, opts = {}) => {
      await p.waitForTimeout(opts.wait || 300);
      const is = await p.evaluate(check);
      if (is.length) report[cname + ' ' + tag] = is;
      await p.screenshot({ path: `${OUT}${cname}-${tag}.png` });
    };
    const ringOff = async () => { for (let i = 0; i < 5 && await p.locator('#ring:not([hidden]) [data-ring-ok]').count(); i++) await p.click('#ring [data-ring-ok]').catch(() => {}); };
    const tab = async (v) => { await ringOff(); await p.click(`#tabbar [data-view="${v}"]`); await p.evaluate(() => scrollTo(0, 0)); };
    const scrollSheet = async (y) => { await p.evaluate((y) => { const s = document.querySelector('#sheet-panel .sheet-body') || document.querySelector('#sheet-panel'); s.scrollTop = y; }, y); };
    const close = async () => { await p.evaluate(() => history.back()); await p.waitForTimeout(350); };

    await shot('today-empty');
    await tab('v-pantry'); await shot('pantry-empty');
    for (const k of ['Eier', 'Kartoffeln', 'Zwiebeln', 'Nudeln', 'Butter', 'Milch', 'Mehl', 'Käse', 'Speck', 'Tomaten', 'Sahne', 'Hähnchen', 'Reis', 'Knoblauch', 'Zucchini']) await p.click(`#pantry .chip[data-k="${k}"]`).catch(() => {});
    await p.evaluate(() => scrollTo(0, 0)); await shot('pantry');
    await p.click('[data-markmode]').catch(() => {}); await shot('pantry-markmode'); await p.click('[data-markmode]').catch(() => {});
    await p.fill('#pantry-search', 'tom'); await shot('pantry-search'); await p.fill('#pantry-search', '');
    await p.evaluate(() => scrollTo(0, 99999)); await shot('pantry-bottom');
    await tab('v-today'); await shot('today'); await p.evaluate(() => scrollTo(0, 99999)); await shot('today-bottom');
    await p.evaluate(() => scrollTo(0, 0)); await p.click('#btn-settings'); await shot('settings'); await p.evaluate(() => scrollTo(0, 99999)); await shot('settings-bottom');
    await p.click('[data-m="changes"]'); await shot('changes'); await close();
    await p.click('[data-m="aikey"]'); await shot('keysheet'); await close();
    await p.click('[data-m="import"]'); await shot('import-nokey'); await scrollSheet(9999); await shot('import-nokey-bottom'); await close();
    await p.click('[data-m="sync"]'); await shot('sync-start');
    await p.click('[data-sy="join"]'); await shot('sync-join'); await p.fill('#sy-code', 'abc'); await p.click('[data-sy="connect"]'); await shot('sync-join-err');
    await p.click('[data-sy="back"]');
    if (SYNC) {
      await p.click('[data-sy="new"]'); await p.waitForSelector('.sy-qr', { timeout: 15000 }).catch(() => {}); await shot('sync-on', { wait: 1500 }); await scrollSheet(9999); await shot('sync-on-bottom');
      await p.click('[data-sy="off"]'); await shot('sync-off-confirm'); await p.click('#actions-panel button.row.danger'); await p.waitForTimeout(300);
    }
    await close();
    await p.click('[data-m="wipe"]'); await shot('wipe-confirm'); await close();
    await p.click('#topbar-back button'); await p.waitForTimeout(200);
    await tab('v-recipes'); await shot('recipes'); await p.evaluate(() => scrollTo(0, 900)); await shot('recipes-scrolled');
    await p.evaluate(() => scrollTo(0, 0)); await p.click('#recipe-filter [data-f="veg"]'); await shot('recipes-filter'); await p.click('#recipe-filter [data-f="veg"]');
    await p.fill('#recipe-search', 'nudel'); await shot('recipes-search'); await p.fill('#recipe-search', ''); await p.waitForTimeout(200);
    // Eigene Kategorien: anlegen, Seite, Rezepte zuordnen, verwalten
    await p.click('[data-catnew]'); await shot('cat-name'); await p.fill('#nm-in', 'Pasta'); await p.click('[data-nm="save"]'); await p.waitForTimeout(300);
    await p.click('[data-catnew]'); await p.fill('#nm-in', 'Schnelle Gerichte für den Feierabend'); await p.click('[data-nm="save"]'); await p.waitForTimeout(300);
    await p.click('.ctile[data-cat] >> nth=0'); await shot('catpage-empty');
    await p.click('#catpage [data-catadd]'); await p.fill('#ca-q', 'spaghetti'); await p.waitForTimeout(300);
    for (let i = 0, n = await p.locator('.ca-row').count(); i < n; i++) await p.click(`.ca-row >> nth=${i}`);
    await p.fill('#ca-q', ''); await shot('cat-add'); await p.click('[data-ca="save"]'); await p.waitForTimeout(400);
    await shot('catpage'); await p.click('#catpage [data-catmenu]'); await shot('catpage-menu'); await close();
    await p.click('#catpage [data-back]'); await p.waitForTimeout(300); await shot('recipes-cats');
    await p.click('[data-catmanage]'); await shot('cat-manage'); await p.click('[data-cm2="close"]'); await p.waitForTimeout(300);
    await p.click('#btn-add'); await shot('addmenu'); await close();
    await p.click('#btn-add'); await p.click('#actions-panel .row >> nth=1'); await shot('editor-new'); await scrollSheet(9999); await shot('editor-new-bottom'); await close();
    // Rezeptdetail (Familie mit Zwischenüberschriften)
    await p.evaluate(() => (() => { const b = document.createElement('button'); b.dataset.open = 'f-klein-gebratenes-huhn-zigong'; document.body.appendChild(b); b.click(); b.remove(); })()); await shot('detail-family');
    await p.evaluate(() => document.querySelector('#detail').scrollTo(0, 99999)); await shot('detail-family-bottom');
    await ringOff(); await p.click('#detail [data-back]'); await p.waitForTimeout(300);
    await p.evaluate(() => (() => { const b = document.createElement('button'); b.dataset.open = 'f-spaghetti-carbonara'; document.body.appendChild(b); b.click(); b.remove(); })()); await shot('detail');
    await p.evaluate(() => document.querySelector('#detail').scrollTo(0, 700)); await shot('detail-mid');
    await p.evaluate(() => document.querySelector('#detail').scrollTo(0, 99999)); await shot('detail-bottom');
    await p.click('#detail [data-dcats]'); await shot('cat-picker'); await p.click('[data-cpc-new]'); await shot('cat-picker-new'); await p.click('[data-cp="close"]'); await p.waitForTimeout(300);
    await p.click('#detail [data-menu]'); await shot('detail-menu'); await p.click('#actions-panel .row >> nth=0'); await shot('editor-builtin'); await scrollSheet(9999); await shot('editor-builtin-bottom'); await close();
    const tb = p.locator('#detail .t-btn').first(); if (await tb.count()) { await tb.click(); await shot('detail-timer'); await p.evaluate(() => document.querySelector('#detail').scrollTo(0, 1e6)); await shot('detail-timer-bottom'); }
    await ringOff(); await p.click('#detail [data-cook]'); await shot('cook'); await p.click('[data-cm="timer"]'); await shot('cook-timer-menu'); await close();
    for (let i = 0; i < 8; i++) await p.click('[data-cm="next"]').then(() => p.waitForTimeout(80)).catch(() => {});
    await shot('cooked-sheet'); await scrollSheet(9999); await shot('cooked-sheet-bottom'); await close();
    await ringOff(); await p.click('#detail [data-plan]').catch(() => {}); await shot('plan-menu'); await p.click('#actions-panel .row[data-i="1"]').catch(() => {}); await p.waitForTimeout(300);
    await ringOff(); await p.click('#detail [data-back]').catch(() => {}); await p.waitForTimeout(300);
    await tab('v-plan'); await shot('plan');
    await p.click('#plan [data-padd] >> nth=-1').catch(() => {}); await shot('plan-picker'); await close();
    await p.click('[data-pshop]').catch(() => {}); await p.waitForTimeout(300);
    await tab('v-shop'); await shot('shop');
    await p.click('#shop-input'); await p.fill('#shop-input', 'dos'); await shot('shop-suggest'); await p.keyboard.press('Enter'); await p.fill('#shop-input', ''); await p.click('#main'); await p.waitForTimeout(200);
    await p.click('#shop-list [data-act="toggle"] >> nth=0').catch(() => {}); await p.click('#shop-list [data-act="toggle"] >> nth=0').catch(() => {}); await p.evaluate(() => scrollTo(0, 99999)); await shot('shop-done');
    // Alle Tabs ganz unten, während ein Timer läuft
    await tab('v-recipes');
    await p.evaluate(() => (() => { const b = document.createElement('button'); b.dataset.open = 'f-spaghetti-bolognese-la-mama'; document.body.appendChild(b); b.click(); b.remove(); })()); await p.waitForTimeout(300);
    await p.evaluate(() => { const bs = [...document.querySelectorAll('#detail .t-btn')]; bs.sort((a, b) => b.dataset.timer - a.dataset.timer); bs[0] && bs[0].click(); });
    await p.waitForTimeout(300); await ringOff(); await p.click('#detail [data-back]'); await p.waitForTimeout(300);
    for (const v of ['v-today', 'v-pantry', 'v-recipes', 'v-plan', 'v-shop']) { await ringOff(); await tab(v); await p.evaluate(() => scrollTo(0, 1e6)); await shot(v.slice(2) + '-bottom-timer'); }
    await p.evaluate(() => scrollTo(0, 0));
    // Import mit Schlüssel
    await ringOff(); await p.evaluate(() => localStorage.setItem('wkich.gemini', 'TEST')); await tab('v-today'); await p.click('#btn-settings'); await p.click('[data-m="import"]'); await shot('import-key');
    await p.setInputFiles('#file-ai', [IMG, IMG]).catch(() => {}); await shot('import-key-photos'); await scrollSheet(9999); await shot('import-key-bottom'); await close();
    await p.evaluate(() => localStorage.removeItem('wkich.gemini'));
    if (errs.length) report[cname + ' JS-FEHLER'] = errs;
    await ctx.close();
  }
  fs.writeFileSync(OUT + 'report.json', JSON.stringify(report, null, 1));
  for (const [k, v] of Object.entries(report)) { console.log('##', k); for (const x of v.slice(0, 12)) console.log('   ', x); if (v.length > 12) console.log('    …', v.length - 12, 'weitere'); }
  console.log('Zustände mit Befund:', Object.keys(report).length);
  await b.close();
})();
