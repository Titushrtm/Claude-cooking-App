# Was koche ich? – Prototyp

Web-App (PWA) für iPhone & iPad: Du wählst aus, welche Zutaten du hast, und die App zeigt dir, was du kochen kannst.

## Funktionen
- **Zutaten nach Kategorien** auswählen (plus eigene Zutaten). Salz, Pfeffer, Öl und Wasser gelten immer als vorhanden.
- **Ergebnisse:** zuerst **deine eigenen Rezepte**, danach Rezepte aus der **TheMealDB-Datenbank**. Jeweils kommt „Komplett kochbar“ zuerst, dann „Es fehlen 1–2 Zutaten“. Kräuter und Gewürze zählen nicht als fehlend, werden aber angezeigt.
- **Eigene Rezepte** anlegen, bearbeiten und löschen. Datenbank-Rezepte lassen sich mit einem Tipp übernehmen.
- **Rezept aus Foto:** Die Texterkennung läuft direkt im Browser (Tesseract.js, Deutsch). Titel, Zutaten und Zubereitung werden ins Formular eingetragen und lassen sich vor dem Speichern prüfen.
- Daten werden lokal auf dem Gerät gespeichert (localStorage), ohne Login.

## Auf dem iPhone/iPad öffnen (GitHub Pages)
1. Auf GitHub im Repo: **Settings → General → ganz unten „Danger Zone“ → Change visibility → Public**.
2. **Settings → Pages**: unter „Build and deployment“ Source **Deploy from a branch** wählen, Branch `claude/practical-curie-ex2mlq` (oder `main` nach dem Mergen), Ordner `/ (root)`, dann **Save**.
3. Nach 1–2 Minuten ist die App unter `https://titushrtm.github.io/Claude-cooking-App/` erreichbar (Groß-/Kleinschreibung beachten!).
4. In **Safari** öffnen → Teilen-Symbol → **Zum Home-Bildschirm**. Danach startet die App wie eine normale App.

## Lokal testen
```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## Bekannte Grenzen des Prototyps
- Die Datenbank-Rezepte sind auf Englisch, nur die Zutaten werden über eine Tabelle übersetzt.
- Die Texterkennung lädt beim ersten Mal etwa 10 MB und braucht eine Internetverbindung. Handschrift wird kaum erkannt.
- Die Daten liegen nur auf dem jeweiligen Gerät. Es gibt keine Synchronisierung zwischen iPhone und iPad.
