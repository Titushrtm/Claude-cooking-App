// Rezept-Erkennung aus Fotos mit Google Gemini.
// Der API-Schlüssel liegt nur im localStorage dieses Geräts und wird direkt an Google geschickt
// (Header x-goog-api-key, nicht in der URL). Er ist nicht Teil des Backups.
(function (g) {
  'use strict';

  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const KEY_STORE = 'wkich.gemini';
  // Erst das genauere Flash-Modell; bei Überlastung/Limit die nächsten.
  const MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
  // Bei Überlastung (503) dasselbe Modell nach kurzer Pause erneut fragen.
  const RETRY_WAIT = [2000, 5000];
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
      '- found: false, wenn auf den Bildern kein Rezept zu erkennen ist (dann die übrigen Felder leer bzw. 0).'
    ].join('\n');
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

  // Eine Anfrage mit Wiederholung bei Überlastung / Verbindungsabbruch.
  async function callRetry(path, key, body, signal, onRetry) {
    for (let i = 0; ; i++) {
      try { return await call(path, key, body, signal); }
      catch (e) {
        if (e && e.name === 'AbortError') throw e;
        if (!(e.code === 'busy' || e.code === 'net') || i >= RETRY_WAIT.length) throw e;
        if (onRetry) onRetry(i + 2, RETRY_WAIT.length + 1);
        await sleep(RETRY_WAIT[i], signal);
      }
    }
  }

  async function call(path, key, body, signal) {
    let res;
    try {
      res = await fetch(BASE + path, {
        method: body ? 'POST' : 'GET',
        headers: Object.assign({ 'x-goog-api-key': key }, body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
        signal
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw new AIError('Keine Verbindung zu Google. Bist du online?', 'net');
    }
    if (!res.ok) throw await toError(res);
    return res.json();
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

  // Hauptfunktion: Fotos -> {title, serv, time, cat, ings, steps, model}
  async function extract(files, opts) {
    const o = opts || {};
    const key = o.key || getKey();
    if (!key) throw new AIError('Noch kein API-Schlüssel eingerichtet.', 'nokey');
    const list = [...files].slice(0, MAX_IMAGES);
    if (!list.length) throw new AIError('Bitte mindestens ein Foto auswählen.', 'noimg');
    const status = o.onStatus || (() => {});
    status('prep');
    const imgs = [];
    for (const f of list) {
      try { imgs.push(await prepImage(f)); } catch { throw new AIError('Ein Foto konnte nicht gelesen werden.', 'img'); }
    }
    const cats = o.cats && o.cats.length ? o.cats : ['Eigene Rezepte'];
    let lastErr = null;
    for (const model of MODELS) {
      // Variante 1: genaue Übertragung. Blockt Google wegen „Rezitation“ (wörtlicher Text),
      // wird die Zubereitung in eigenen Worten neu angefordert.
      for (const paraphrase of [false, true]) {
        status('ai', model);
        const body = {
          contents: [{ parts: [{ text: promptText(cats, imgs.length, paraphrase) }, ...imgs.map((d) => ({ inline_data: { mime_type: 'image/jpeg', data: d } }))] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: schema(cats),
            temperature: 0.1,
            maxOutputTokens: 8192,
            thinkingConfig: { thinkingLevel: 'LOW' }
          }
        };
        let data;
        try {
          data = await callRetry(`/models/${model}:generateContent`, key, body, o.signal, (n, of) => status('retry', model, n, of));
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
          lastErr = e;
          // Falls das Modell eine Einstellung nicht kennt: einmal ganz schlicht nachfragen.
          if (e.code === 'bad' && /thinking|schema|generation_config|generationConfig/i.test(e.message)) {
            try {
              data = await call(`/models/${model}:generateContent`, key, { contents: body.contents, generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } }, o.signal);
            } catch (e2) { if (e2 && e2.name === 'AbortError') throw e2; lastErr = e2; }
          }
          if (!data) {
            if (['model', 'quota', 'busy', 'net', 'bad'].includes(lastErr.code)) { status('next', model); break; } // nächstes Modell
            throw lastErr;
          }
        }
        const { text, finish } = readText(data);
        if (finish === 'RECITATION' && !paraphrase) { lastErr = new AIError('Google hat die wörtliche Übernahme blockiert.', 'recitation'); continue; }
        if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') throw new AIError('Google hat die Bilder abgelehnt.', 'blocked');
        if (!text) { lastErr = new AIError('Die KI hat keine Antwort geliefert.', 'empty'); continue; }
        const r = parseResult(text);
        if (finish === 'MAX_TOKENS' && !r.steps.length) { lastErr = new AIError('Das Rezept war zu lang für eine Antwort.', 'long'); break; }
        if (!r.found || (!r.ings.length && !r.steps.length)) throw new AIError('Auf den Fotos wurde kein Rezept erkannt.', 'norecipe');
        r.model = model;
        r.paraphrased = paraphrase;
        return r;
      }
    }
    throw lastErr || new AIError('Die Erkennung hat nicht geklappt.', 'other');
  }

  g.AI = { getKey, setKey, testKey, extract, parseResult, MAX_IMAGES, AIError };
})(window);
