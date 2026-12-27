// Rezept-Erkennung aus Fotos mit Google Gemini.
// Der API-Schlüssel liegt nur im localStorage dieses Geräts und wird direkt an Google geschickt
// (Header x-goog-api-key, nicht in der URL). Er ist nicht Teil des Backups.
(function (g) {
  'use strict';

  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const KEY_STORE = 'wkich.gemini';
  // Ersatzliste, falls die Modellliste von Google nicht abrufbar ist.
  const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest'];
  const MAX_MODELS = 6;
  // Runden über alle Modelle; vor Runde 2 und 3 wird gewartet (Überlastung ist meist nach Sekunden vorbei).
  const ROUND_WAIT = [0, 6000, 15000];
  const MODEL_CACHE = 'wkich.gemini.models';
  const MAX_IMAGES = 8;

  const getKey = () => { try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; } };
  const setKey = (k) => { try { k ? localStorage.setItem(KEY_STORE, k) : localStorage.removeItem(KEY_STORE); } catch { /* ignorieren */ } };

  class AIError extends Error {
    constructor(msg, code) { super(msg); this.code = code; }
  }

  // Bild für die Erkennung vorbereiten: lange Seite max. 2048 px, JPEG.
  // Screenshots bleiben so gut lesbar, die Anfrage bleibt klein.
  async function prepImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
      const max = 2048, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86).split(',')[1];
    } finally { URL.revokeObjectURL(url); }
  }

  function promptText(cats, n, paraphrase) {
    return [
      `Auf ${n > 1 ? `den ${n} Bildern (in dieser Reihenfolge, Teile EINES Rezepts, z. B. mehrere Screenshots untereinander)` : 'dem Bild'} ist ein Kochrezept, z. B. ein Screenshot einer Rezept-Webseite wie Chefkoch, eine Kochbuchseite oder ein Zettel.`,
      'Übertrage das Rezept vollständig und genau. Erfinde nichts dazu und lass nichts weg.',
      '',
      ...rules(cats, paraphrase, 'den Bildern')
    ].join('\n');
  }

  // Für einen Link: Gemini ruft die Seite selbst ab (Werkzeug „URL-Kontext“).
  function urlPrompt(cats, url, paraphrase, plain) {
    return [
      `Rufe diese Webseite auf und übertrage das Kochrezept, das dort steht: ${url}`,
      'Nutze ausschließlich den Inhalt dieser Seite, kein Wissen aus anderen Quellen. Übertrage das Rezept vollständig und genau. Erfinde nichts dazu und lass nichts weg.',
      'Kannst du die Seite nicht abrufen oder steht dort kein Rezept, setze found auf false.',
      '',
      ...rules(cats, paraphrase, 'der Seite'),
      ...(plain ? ['', 'Antworte nur mit einem JSON-Objekt mit den Feldern found (true/false), title, servings, minutes, category, ingredients (Liste), steps (Liste). Kein weiterer Text.'] : [])
    ].join('\n');
  }

  function rules(cats, paraphrase, where) {
    return [
      'Regeln:',
      '- title: der Name des Rezepts.',
      '- servings: Anzahl Portionen als ganze Zahl, 0 wenn nicht angegeben.',
      '- minutes: Gesamtzeit in Minuten (Gesamtzeit, sonst Arbeitszeit + Koch-/Back-/Ruhezeit addiert), 0 wenn nicht angegeben.',
      `- category: die passendste aus dieser Liste: ${cats.join(', ')}.`,
      '- ingredients: jede Zutat als eigene Zeile im Format "Menge Einheit Zutat", z. B. "200 g Nudeln", "1 EL Olivenöl", "2 Zwiebeln", "1 Prise Salz". Mengen genau wie im Rezept (Brüche wie ½ oder 1,5 übernehmen). Zusätze in Klammern ans Ende, z. B. "1 Zwiebel (fein gewürfelt)". Zutaten ohne Menge nur mit Namen, z. B. "Salz". Zwischenüberschriften wie "Für den Teig:" weglassen, die Zutaten darunter aber übernehmen.',
      paraphrase
        ? '- steps: die Zubereitung in einzelnen, kurzen Arbeitsschritten in eigenen Worten (sinngemäß, aber mit allen Mengen, Zeiten und Temperaturen). Keine Nummerierung.'
        : '- steps: die Zubereitung als einzelne Arbeitsschritte in der richtigen Reihenfolge. Lange Absätze sinnvoll in mehrere Schritte teilen. Alle Zeiten, Temperaturen und Mengen behalten. Keine Nummerierung.',
      '- Ignoriere alles, was nicht zum Rezept gehört: Werbung, Bewertungen, Kommentare, Nährwerte, Menüs, Buttons, Uhrzeit/Akku der Statusleiste.',
      '- Schreibe auf Deutsch. Ist das Rezept in einer anderen Sprache, übersetze es ins Deutsche.',
      `- found: false, wenn auf ${where} kein Rezept zu erkennen ist (dann die übrigen Felder leer bzw. 0).`
    ];
  }

  function schema(cats) {
    return {
      type: 'object',
      properties: {
        found: { type: 'boolean' },
        title: { type: 'string' },
        servings: { type: 'integer' },
        minutes: { type: 'integer' },
        category: { type: 'string', enum: cats },
        ingredients: { type: 'array', items: { type: 'string' } },
        steps: { type: 'array', items: { type: 'string' } }
      },
      required: ['found', 'title', 'servings', 'minutes', 'category', 'ingredients', 'steps']
    };
  }

  // Fehlermeldungen von Google in verständliches Deutsch übersetzen.
  async function toError(res) {
    let msg = '', status = '';
    try { const j = await res.json(); msg = (j.error && j.error.message) || ''; status = (j.error && j.error.status) || ''; } catch { /* ignorieren */ }
    const s = res.status;
    if (s === 400 && /api key|API_KEY/i.test(msg)) return new AIError('Der API-Schlüssel ist ungültig. Prüfe ihn in den Einstellungen.', 'key');
    if (s === 401) return new AIError('Google hat den Schlüssel noch nicht freigeschaltet. Neue Schlüssel brauchen etwa eine Minute – versuch es gleich noch einmal.', 'key-new');
    if (s === 403) return new AIError('Dieser Schlüssel darf die Gemini-API nicht nutzen. Erstelle in Google AI Studio einen neuen Schlüssel.', 'key');
    if (s === 404) return new AIError('Modell nicht gefunden.', 'model');
    if (s === 429) return new AIError('Das kostenlose Kontingent ist für den Moment aufgebraucht. Versuch es in ein paar Minuten (oder morgen) noch einmal.', 'quota');
    if (s >= 500) return new AIError(`Googles Server sind gerade überlastet (Code ${s}). Versuch es in ein, zwei Minuten noch einmal.`, 'busy');
    if (s === 400) return new AIError('Die Anfrage wurde abgelehnt: ' + (msg || status || 'unbekannter Fehler'), 'bad');
    return new AIError('Fehler ' + s + (msg ? ': ' + msg : ''), 'other');
  }

  const sleep = (ms, signal) => new Promise((ok, fail) => {
    const t = setTimeout(ok, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); fail(new DOMException('Abgebrochen', 'AbortError')); }, { once: true });
  });

  // Jede Anfrage hat ein Zeitlimit: Hängt Google, wartet die App nicht endlos, sondern probiert das nächste Modell.
  async function call(path, key, body, signal, limit) {
    const ctl = new AbortController();
    let timedOut = false;
    const onAbort = () => ctl.abort();
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, limit || 60000);
    try {
      let res;
      try {
        res = await fetch(BASE + path, {
          method: body ? 'POST' : 'GET',
          headers: Object.assign({ 'x-goog-api-key': key }, body ? { 'Content-Type': 'application/json' } : {}),
          body: body ? JSON.stringify(body) : undefined,
          signal: ctl.signal
        });
        if (!res.ok) throw await toError(res);
        return await res.json();
      } catch (e) {
        if (e instanceof AIError) throw e;
        if (timedOut) throw new AIError('Google hat zu lange nicht geantwortet.', 'slow');
        if (e && e.name === 'AbortError') throw e;
        throw new AIError('Keine Verbindung zu Google. Bist du online?', 'net');
      }
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  // Schlüssel prüfen, ohne Kontingent zu verbrauchen.
  async function testKey(key) {
    await call('/models?pageSize=1', key, null);
    return true;
  }

  function readText(data) {
    const c = (data.candidates || [])[0];
    if (!c) {
      const why = data.promptFeedback && data.promptFeedback.blockReason;
      throw new AIError(why ? 'Google hat die Bilder abgelehnt (' + why + ').' : 'Google hat keine Antwort geliefert.', 'blocked');
    }
    const text = ((c.content && c.content.parts) || []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
    return { text, finish: c.finishReason || '' };
  }

  function parseResult(text) {
    let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    let j;
    try { j = JSON.parse(s); } catch {
      const a = s.indexOf('{'), b = s.lastIndexOf('}');
      try { j = JSON.parse(s.slice(a, b + 1)); } catch { throw new AIError('Die Antwort der KI war unvollständig. Versuch es noch einmal.', 'parse'); }
    }
    const lines = (v) => (Array.isArray(v) ? v : []).map((x) => String(x).replace(/^\s*(?:[-•·*–]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean);
    const int = (v) => { const n = Math.round(+v); return n > 0 && n < 10000 ? n : null; };
    return {
      found: j.found !== false,
      title: String(j.title || '').trim(),
      serv: int(j.servings),
      time: int(j.minutes),
      cat: String(j.category || ''),
      ings: lines(j.ingredients),
      steps: lines(j.steps)
    };
  }

  // Verfügbare Flash-Modelle für diesen Schlüssel abfragen (kostet kein Kontingent), 1 Tag merken.
  // Reihenfolge: neueste Flash, neueste Flash-Lite, dann ältere – so gibt es bei Überlastung Ausweichmodelle.
  function rankModels(names) {
    const ver = (n) => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
    const ok = names.filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n) && ver(n) >= 2);
    const flash = ok.filter((n) => !n.endsWith('-lite')).sort((a, b) => ver(b) - ver(a));
    const lite = ok.filter((n) => n.endsWith('-lite')).sort((a, b) => ver(b) - ver(a));
    const out = [];
    for (let i = 0; out.length < MAX_MODELS && (i < flash.length || i < lite.length); i++) {
      if (flash[i]) out.push(flash[i]);
      if (lite[i] && out.length < MAX_MODELS) out.push(lite[i]);
    }
    return out;
  }
  async function models(key, signal) {
    try {
      const c = JSON.parse(localStorage.getItem(MODEL_CACHE) || 'null');
      if (c && c.k === key.slice(-6) && Date.now() - c.t < 864e5 && c.m.length) return c.m;
    } catch { /* ignorieren */ }
    try {
      const d = await call('/models?pageSize=1000', key, null, signal, 15000);
      const names = (d.models || [])
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''));
      const m = rankModels(names);
      if (m.length) {
        try { localStorage.setItem(MODEL_CACHE, JSON.stringify({ k: key.slice(-6), t: Date.now(), m })); } catch { /* ignorieren */ }
        return m;
      }
    } catch (e) { if (e && e.name === 'AbortError') throw e; }
    return FALLBACK_MODELS;
  }

  const SHORT = { slow: 'keine Antwort', fetch: 'Seite nicht abrufbar', busy: 'überlastet', net: 'keine Verbindung', quota: 'Limit erreicht', model: 'nicht verfügbar', bad: 'abgelehnt', recitation: 'wörtlich blockiert', empty: 'leer', long: 'zu lang', parse: 'unvollständig' };

  // Hauptfunktion: Fotos -> {title, serv, time, cat, ings, steps, model}
  async function extract(files, opts) {
    const o = opts || {};
    const key = o.key || getKey();
    if (!key) throw new AIError('Noch kein API-Schlüssel eingerichtet.', 'nokey');
    const list = [...files].slice(0, MAX_IMAGES);
    if (!list.length) throw new AIError('Bitte mindestens ein Foto auswählen.', 'noimg');
    (o.onStatus || (() => {}))('prep');
    const imgs = [];
    for (const f of list) {
      try { imgs.push(await prepImage(f)); } catch { throw new AIError('Ein Foto konnte nicht gelesen werden.', 'img'); }
    }
    const cats = o.cats && o.cats.length ? o.cats : ['Eigene Rezepte'];
    return run(key, o, (model, simple, paraphrase) => {
      const contents = [{ parts: [{ text: promptText(cats, imgs.length, paraphrase) }, ...imgs.map((d) => ({ inline_data: { mime_type: 'image/jpeg', data: d } }))] }];
      return simple
        ? { contents, generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } }
        : { contents, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema(cats), temperature: 0.1, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'LOW' } } };
    }, null, 'Auf den Fotos wurde kein Rezept erkannt.');
  }

  // Link einer Rezeptseite prüfen und vereinheitlichen. Gibt null zurück, wenn es kein Link ist.
  function normUrl(text) {
    const t = String(text || '').trim();
    // Mit https:// oder ohne (z. B. „chefkoch.de/rezepte/…“), auch mitten in einem geteilten Text.
    const m = t.match(/https?:\/\/[^\s<>"']+/i) || t.match(/(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)?)(?=\s|$)/i);
    if (!m) return null;
    const raw = m[1] || m[0];
    let u;
    try { u = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.href.replace(/[).,;]+$/, '');
  }

  // Link -> Rezept. Gemini ruft die Seite über das Werkzeug „URL-Kontext“ ab.
  async function extractUrl(link, opts) {
    const o = opts || {};
    const key = o.key || getKey();
    if (!key) throw new AIError('Noch kein API-Schlüssel eingerichtet.', 'nokey');
    const url = normUrl(link);
    if (!url) throw new AIError('Das ist kein gültiger Link. Er sollte mit https:// beginnen.', 'nourl');
    const cats = o.cats && o.cats.length ? o.cats : ['Eigene Rezepte'];
    const r = await run(key, o, (model, simple, paraphrase) => {
      const contents = [{ parts: [{ text: urlPrompt(cats, url, paraphrase, simple) }] }];
      const tools = [{ urlContext: {} }];
      // Strukturierte Antwort zusammen mit Werkzeugen kennen nur neuere Modelle; sonst schlicht anfragen.
      return simple
        ? { contents, tools }
        : { contents, tools, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema(cats), temperature: 0.1, maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'LOW' } } };
    }, checkUrl, 'Auf dieser Seite wurde kein Rezept gefunden.');
    r.url = url;
    return r;
  }

  // Hat Gemini die Seite wirklich abrufen können? Sonst nicht weitermachen (sonst würde die KI womöglich raten).
  function checkUrl(data) {
    const c = (data.candidates || [])[0] || {};
    const meta = c.urlContextMetadata || c.url_context_metadata;
    const list = (meta && (meta.urlMetadata || meta.url_metadata)) || [];
    const st = list.map((m) => String(m.urlRetrievalStatus || m.url_retrieval_status || ''));
    if (!st.length || st.some((x) => /SUCCESS/.test(x))) return;
    if (st.some((x) => /PAYWALL/.test(x))) throw new AIError('Die Seite liegt hinter einer Bezahlschranke oder Anmeldung. Kopier den Rezepttext stattdessen und füge ihn unten ein.', 'paywall');
    if (st.some((x) => /UNSAFE/.test(x))) throw new AIError('Google hat die Seite als unsicher eingestuft und nicht geöffnet.', 'blocked');
    return new AIError('Google konnte die Seite nicht abrufen. Manche Seiten sperren das. Kopier den Rezepttext stattdessen und füge ihn unten ein.', 'fetch');
  }

  // Gemeinsamer Ablauf: Modelle der Reihe nach, bei Überlastung bis zu 3 Runden.
  async function run(key, o, makeBody, check, noRecipeMsg) {
    const status = o.onStatus || (() => {});
    let pool = await models(key, o.signal);
    const log = [];           // für die Fehleranzeige: welches Modell hat was geantwortet
    let lastErr = null;
    let paraphrase = false;   // nach einer „Rezitations“-Sperre die Zubereitung in eigenen Worten anfordern
    const simple = new Set(); // Modelle, die eine Einstellung nicht kennen -> schlichte Anfrage
    const body = (model) => makeBody(model, simple.has(model), paraphrase);
    let checkFails = 0, slowFails = 0;
    const limit = o.timeout || 60000;

    for (let round = 0; round < ROUND_WAIT.length && pool.length; round++) {
      if (ROUND_WAIT[round]) { status('wait', null, round + 1, ROUND_WAIT.length, ROUND_WAIT[round]); await sleep(ROUND_WAIT[round], o.signal); }
      const next = [];
      for (let i = 0; i < pool.length; i++) {
        const model = pool[i];
        status(round === 0 && i === 0 ? 'ai' : 'try', model, round + 1, ROUND_WAIT.length);
        let data = null, keep = false;
        for (let attempt = 0; attempt < 3 && !data; attempt++) {
          // Dauert es auffällig lange, sagt die App Bescheid (ohne Zeitangabe).
          const slowHint = setTimeout(() => status('slow', model, round + 1, ROUND_WAIT.length), 20000);
          try { data = await call(`/models/${model}:generateContent`, key, body(model), o.signal, limit); }
          catch (e) {
            if (e && e.name === 'AbortError') throw e;
            lastErr = e; log.push(model + ': ' + (SHORT[e.code] || e.code));
            if (e.code === 'slow' && ++slowFails >= 2) {
              const err = new AIError('Google antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.', 'slow');
              err.details = log.join(' · '); throw err;
            }
            if (e.code === 'bad' && !simple.has(model) && /thinking|schema|generation_?config|response|tool|mime/i.test(e.message)) { simple.add(model); continue; }
            if (e.code === 'key' || e.code === 'key-new') { e.details = log.join(' · '); throw e; }
            keep = e.code === 'busy' || e.code === 'net'; // später nochmal probieren
            break;
          } finally { clearTimeout(slowHint); }
          const { text, finish } = readText(data);
          if (check) {
            const ce = check(data);
            if (ce) {
              lastErr = ce; log.push(model + ': ' + (SHORT[ce.code] || ce.code)); data = null;
              if (++checkFails >= 2) { ce.details = log.join(' · '); throw ce; } // Seite sperrt Google – nicht alle Modelle durchprobieren
              break;
            }
          }
          if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') throw new AIError('Google hat die Bilder abgelehnt.', 'blocked');
          if (finish === 'RECITATION' && !paraphrase) { paraphrase = true; data = null; log.push(model + ': ' + SHORT.recitation); continue; }
          if (!text) { lastErr = new AIError('Die KI hat keine Antwort geliefert.', 'empty'); log.push(model + ': ' + SHORT.empty); keep = true; data = null; break; }
          let r;
          try { r = parseResult(text); } catch (e) { lastErr = e; log.push(model + ': ' + SHORT.parse); keep = true; data = null; break; }
          if (finish === 'MAX_TOKENS' && !r.steps.length) { lastErr = new AIError('Das Rezept war zu lang für eine Antwort. Versuch es mit weniger Fotos auf einmal.', 'long'); log.push(model + ': ' + SHORT.long); data = null; break; }
          if (!r.found || (!r.ings.length && !r.steps.length)) throw new AIError(noRecipeMsg, 'norecipe');
          r.model = model; r.paraphrased = paraphrase; r.log = log;
          return r;
        }
        if (keep) next.push(model);
      }
      pool = next;
    }
    const err = lastErr || new AIError('Die Erkennung hat nicht geklappt.', 'other');
    err.details = log.join(' · ');
    throw err;
  }

  g.AI = { getKey, setKey, testKey, extract, extractUrl, normUrl, parseResult, rankModels, MAX_IMAGES, AIError };
})(window);
