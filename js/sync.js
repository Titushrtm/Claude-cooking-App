// Synchronisierung zwischen Geräten über Google Firebase (Cloud Firestore), gekoppelt per Sync-Code.
//
// Aufbau in Firestore:  sync/{CODE}/data/{bereich}   Feld e: { eintragId: { v: JSON-Text | null, t: Zeitstempel } }
//                       sync/{CODE}/photos/{rezeptId} Felder d: Daten-URL | null, t: Zeitstempel
// Jeder Eintrag (eine Zutat im Vorrat, ein Artikel auf der Einkaufsliste, ein Rezept …) wird einzeln
// abgeglichen: Die jüngste Änderung gewinnt. So gehen gleichzeitige Änderungen an verschiedenen
// Einträgen auf zwei Geräten nicht verloren. Gelöschte Einträge bleiben als „v: null“ stehen.
// Die App-Daten selbst bleiben in localStorage; dieses Modul vergleicht und überträgt nur.
(function (g) {
  'use strict';

  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
  const STORE = 'wkich.sync';
  const PREFIX = 'wkich-sync:';
  // Crockford-Base32: ohne I, L, O, U – Verwechsler (O/0, I/L/1) werden beim Eingeben korrigiert.
  // 32 Zeichen à 5 Bit = 160 Bit Zufall.
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  let opt = null;            // Anbindung an die App (Bereiche, Fotos, Rückrufe)
  let st = read();           // {code, meta: {bereich: {id: {h, t}}}, pmeta: {id: t}, pdirty: {id: 1}, last}
  let fs = null, db = null;  // Firestore-Modul und -Instanz
  let unsubs = [];
  let status = 'off', error = '';
  let scanTimer = 0, photoBusy = false;
  let synced = false, waiters = []; // erster Abgleich mit dem Server in dieser Sitzung

  function read() {
    try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && s.code) return s; } catch { /* leer */ }
    return { code: null, meta: {}, pmeta: {}, pdirty: {}, last: 0 };
  }
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch { /* voll */ } };

  function config() {
    if (g.FIREBASE_CONFIG && g.FIREBASE_CONFIG.projectId) return g.FIREBASE_CONFIG;
    try { const c = JSON.parse(localStorage.getItem('wkich.sync.cfg')); if (c && c.projectId) return c; } catch { /* leer */ }
    return null;
  }

  // Kurzer, schneller Prüfwert (FNV-1a) – nur zum Erkennen von Änderungen.
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + '.' + s.length.toString(36);
  }

  // ---------- Sync-Code ----------
  function newCode() {
    const b = new Uint8Array(32); crypto.getRandomValues(b);
    const s = [...b].map((x) => ALPHA[x & 31]).join('');
    return s.match(/.{4}/g).join('-');
  }
  // Eingaben wie „abcd efgh…“, mit Tippfehlern bei O/0, I/1 oder aus dem QR-Code vereinheitlichen.
  function normCode(input) {
    let s = String(input || '').trim();
    if (s.toLowerCase().startsWith(PREFIX)) s = s.slice(PREFIX.length);
    s = s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V').replace(/[^A-Z0-9]/g, '');
    if (s.length !== 32 || [...s].some((c) => !ALPHA.includes(c))) return null;
    return s.match(/.{4}/g).join('-');
  }

  // ---------- Status ----------
  function setStatus(s, e = '') {
    if (s === status && e === error) return;
    status = s; error = e;
    if (opt && opt.onStatus) opt.onStatus(state());
  }
  function state() {
    return { configured: !!config(), code: st.code, status: st.code ? status : 'off', error, last: st.last };
  }
  function fail(e) {
    const c = e && e.code;
    if (c === 'permission-denied') setStatus('error', 'Firebase hat den Zugriff verweigert. Sind die Schutzregeln eingetragen?');
    else if (c === 'unavailable' || c === 'deadline-exceeded') setStatus('offline');
    else setStatus('error', (e && e.message) || 'Unbekannter Fehler');
  }

  // ---------- Firebase laden ----------
  async function boot() {
    if (db) return db;
    const cfg = config();
    if (!cfg) throw new Error('Firebase ist noch nicht eingerichtet.');
    const [appMod, fsMod] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore.js')]);
    const app = appMod.initializeApp(cfg, 'wkich');
    let d;
    try {
      d = fsMod.initializeFirestore(app, { localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }) });
    } catch {
      d = fsMod.getFirestore(app);
    }
    const emu = localStorage.getItem('wkich.sync.emu'); // nur für Tests
    if (emu) { const [h, p] = emu.split(':'); fsMod.connectFirestoreEmulator(d, h, +p); }
    fs = fsMod; db = d;
    return db;
  }

  // ---------- Lokale Änderungen senden ----------
  function scanNow() {
    clearTimeout(scanTimer);
    if (!db || !st.code || !opt || st.first) return; // beim Beitreten erst den Stand vom Server übernehmen
    const now = Date.now();
    let dirty = false;
    for (const [name, area] of Object.entries(opt.areas)) {
      const cur = area.get();
      const meta = st.meta[name] || (st.meta[name] = {});
      const e = {};
      for (const [id, v] of Object.entries(cur)) {
        if (!id || v === undefined) continue;
        const j = JSON.stringify(v), h = hash(j);
        if (!meta[id] || meta[id].h !== h) { e[id] = { v: j, t: now }; meta[id] = { h, t: now }; }
      }
      for (const id of Object.keys(meta)) {
        if (!(id in cur) && meta[id].h !== 'x') { e[id] = { v: null, t: now }; meta[id] = { h: 'x', t: now }; }
      }
      if (Object.keys(e).length) {
        dirty = true;
        fs.setDoc(fs.doc(db, 'sync', st.code, 'data', name), { e }, { merge: true }).catch(fail);
      }
    }
    if (dirty) persist();
    if (Object.keys(st.pdirty).length) flushPhotos();
  }
  const changed = () => { clearTimeout(scanTimer); scanTimer = setTimeout(scanNow, 400); };

  // ---------- Entfernte Änderungen übernehmen ----------
  function onData(snap) {
    // Beim Beitreten (st.first) zählt zuerst der Stand vom Server. Erst danach werden eigene Einträge gesendet.
    if (st.first && snap.metadata.fromCache) return;
    const first = !!st.first;
    scanNow(); // eigene, noch nicht gesendete Änderungen zuerst festhalten
    const touched = new Set();
    for (const doc of snap.docs) {
      const name = doc.id, area = opt.areas[name];
      if (!area) continue;
      const e = (doc.data() || {}).e || {};
      const meta = st.meta[name] || (st.meta[name] = {});
      const local = first ? area.get() : null;
      const changes = [];
      for (const [id, x] of Object.entries(e)) {
        if (!x || typeof x.t !== 'number') continue;
        // Zusammenführen: Was hier vorhanden ist, wird nicht durch eine alte Löschung vom anderen Gerät entfernt.
        if (first && x.v == null && local && id in local) continue;
        const m = meta[id];
        if (m && m.t >= x.t) continue; // haben wir schon (oder unsere Änderung ist neuer)
        const h = x.v == null ? 'x' : hash(x.v);
        meta[id] = { h, t: x.t };
        if (m && m.h === h) continue;
        let value;
        if (x.v != null) { try { value = JSON.parse(x.v); } catch { continue; } }
        changes.push({ id, value }); // value undefined = gelöscht
      }
      if (changes.length) { area.apply(changes); touched.add(name); }
    }
    const m = snap.metadata;
    if (m.fromCache) setStatus(navigator.onLine === false ? 'offline' : 'connecting');
    else {
      if (!m.hasPendingWrites) st.last = Date.now();
      setStatus(m.hasPendingWrites ? 'sending' : 'online');
      if (!synced) { synced = true; const w = waiters; waiters = []; setTimeout(() => w.forEach((f) => { try { f(); } catch (e) { console.error(e); } }), 0); }
    }
    if (first) { delete st.first; persist(); scanNow(); }
    persist();
    if (touched.size) opt.onApplied(touched);
  }

  // ---------- Fotos ----------
  // Fotos liegen verkleinert als Daten-URL in einem eigenen Dokument (max. 1 MB pro Dokument).
  async function shrink(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      for (const [max, q] of [[1000, 0.74], [800, 0.66], [600, 0.6]]) {
        const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', q);
        if (d.length < 900000) return d;
      }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }
  async function flushPhotos() {
    if (photoBusy || !db || !st.code) return;
    photoBusy = true;
    try {
      for (const id of Object.keys(st.pdirty)) {
        const code = st.code;
        const blob = await opt.photos.get(id);
        if (code !== st.code) return;
        const t = Date.now();
        if (blob) {
          const d = await shrink(blob).catch(() => null);
          if (d) fs.setDoc(fs.doc(db, 'sync', code, 'photos', id), { d, t }).catch(fail);
          st.pmeta[id] = t;
        } else if (st.pmeta[id]) {
          fs.setDoc(fs.doc(db, 'sync', code, 'photos', id), { d: null, t }).catch(fail);
          st.pmeta[id] = t;
        }
        delete st.pdirty[id];
        persist();
      }
    } finally { photoBusy = false; }
  }
  function photoChanged(id) {
    if (!st.code || !id) return;
    st.pdirty[id] = 1; persist();
    if (db) flushPhotos();
  }
  async function onPhotos(snap) {
    const ids = [];
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') continue;
      const id = ch.doc.id, x = ch.doc.data() || {};
      if (typeof x.t !== 'number' || (st.pmeta[id] || 0) >= x.t || st.pdirty[id]) continue;
      st.pmeta[id] = x.t;
      try {
        if (x.d) await opt.photos.put(id, await (await fetch(x.d)).blob());
        else await opt.photos.del(id);
        ids.push(id);
      } catch { /* einzelnes Foto überspringen */ }
    }
    if (ids.length) { persist(); opt.onApplied(new Set(['photos'])); }
  }

  // ---------- Startdaten ----------
  // Wurde der Eintrag schon einmal gelöscht (auf irgendeinem Gerät)? Dann nicht neu anlegen.
  const isGone = (area, id) => !!(st.code && st.meta[area] && st.meta[area][id] && st.meta[area][id].h === 'x');
  // Ruft fn auf, sobald der Stand vom Server da ist (ohne Synchronisierung sofort).
  function whenSynced(fn) { if (!st.code || synced) fn(); else waiters.push(fn); }
  // Neu angelegte Startdaten mit uraltem Zeitstempel senden: Jede echte Änderung oder Löschung
  // eines anderen Geräts ist damit „neuer“ und gewinnt.
  function seeded(area, ids) {
    if (!st.code || !opt || !ids.length) return;
    const cur = opt.areas[area].get();
    const meta = st.meta[area] || (st.meta[area] = {});
    const e = {};
    for (const id of ids) {
      if (meta[id] || cur[id] === undefined) continue;
      const j = JSON.stringify(cur[id]);
      meta[id] = { h: hash(j), t: 1 };
      e[id] = { v: j, t: 1 };
    }
    persist();
    if (db && Object.keys(e).length) fs.setDoc(fs.doc(db, 'sync', st.code, 'data', area), { e }, { merge: true }).catch(fail);
  }

  // ---------- Verbinden / Trennen ----------
  function listen() {
    stop();
    const base = ['sync', st.code];
    setStatus('connecting');
    unsubs.push(fs.onSnapshot(fs.collection(db, ...base, 'data'), { includeMetadataChanges: true }, onData, fail));
    unsubs.push(fs.onSnapshot(fs.collection(db, ...base, 'photos'), onPhotos, fail));
  }
  function stop() { unsubs.forEach((u) => { try { u(); } catch { /* egal */ } }); unsubs = []; }

  // Prüft, ob unter einem Code schon Daten liegen (fragt den Server, nicht den Zwischenspeicher).
  async function exists(code) {
    await boot();
    const q = await fs.getDocsFromServer(fs.query(fs.collection(db, 'sync', code, 'data'), fs.limit(1)));
    return !q.empty;
  }

  // mode: 'new' = dieses Gerät beginnt, 'replace' = Daten des anderen Geräts übernehmen, 'merge' = zusammenführen
  async function connect(input, mode) {
    const code = normCode(input);
    if (!code) throw new Error('Der Code ist unvollständig. Er hat 32 Zeichen (8 Vierergruppen).');
    await boot();
    if (mode !== 'new') {
      let ok;
      try { ok = await exists(code); } catch (e) {
        if (e && e.code === 'permission-denied') throw new Error('Firebase hat den Zugriff verweigert. Sind die Schutzregeln eingetragen?');
        throw new Error('Keine Verbindung zu Firebase. Bist du online?');
      }
      if (!ok) throw new Error('Unter diesem Code sind noch keine Daten. Prüfe den Code oder verbinde zuerst das andere Gerät.');
      if (mode === 'replace') await opt.clearLocal();
    }
    st = { code, meta: {}, pmeta: {}, pdirty: {}, last: 0 };
    if (mode !== 'new') st.first = true;
    for (const id of await opt.photos.ids()) st.pdirty[id] = 1;
    persist();
    listen();
    scanNow();
    return code;
  }
  function disconnect() {
    stop(); clearTimeout(scanTimer);
    st = { code: null, meta: {}, pmeta: {}, pdirty: {}, last: 0 };
    try { localStorage.removeItem(STORE); } catch { /* egal */ }
    setStatus('off');
  }

  // ---------- Start ----------
  async function init(o) {
    opt = o;
    if (!st.code || !config()) return;
    try { await boot(); listen(); scanNow(); } catch (e) { setStatus('offline', String(e && e.message || e)); }
  }
  // Verbindung erneuern: iOS trennt sie, während die App im Hintergrund liegt, oft ohne dass Firebase es merkt.
  // Auch nach einem gescheiterten Start oder einem Fehler (Firestore beendet dann das Zuhören) neu versuchen.
  let waking = false, hiddenAt = 0;
  async function wake() {
    if (waking || !opt || !st.code || !config()) return;
    waking = true;
    try {
      if (!db) await init(opt);
      else {
        await fs.disableNetwork(db);
        await fs.enableNetwork(db);
        if (st.code && status === 'error') listen();
        scanNow();
      }
    } catch (e) { fail(e); } finally { waking = false; }
  }
  g.addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    // Kurzes Wegwischen stört die Verbindung nicht, solange alles in Ordnung war.
    if (Date.now() - hiddenAt > 15000 || (status !== 'online' && status !== 'sending')) wake();
  });

  g.Sync = { init, changed, photoChanged, connect, disconnect, state, newCode, normCode, exists, isGone, whenSynced, seeded, PREFIX };
})(window);
