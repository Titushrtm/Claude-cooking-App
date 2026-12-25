# Was koche ich?

Web-App (PWA) für iPhone & iPad im warmen Kochbuch-Look: Du wählst aus, welche Zutaten du zu Hause hast, und die App zeigt dir passende Rezepte.

**App öffnen:** https://titushrtm.github.io/Claude-cooking-App/ (Groß-/Kleinschreibung beachten!)
In Safari öffnen → Teilen → **Zum Home-Bildschirm**.

## Funktionen
- **Heute (Startseite):** Begrüßung, ein Vorschlag für heute (geplantes Rezept, sonst das Beste aus deinem Vorrat, sonst ein Rezept des Tages), Überblick über Vorrat, Woche und Einkaufsliste, „Muss bald weg“ und alle Vorschläge als Bildkarten. Einstellungen über das Zahnrad oben rechts.
- **Rezeptbilder:** Gezeichnete Skizzen (Tusche mit Aquarell) in `img/r/`. Rezepte ohne Skizze zeigen eine Kachel mit Anfangsbuchstaben, eigene Rezepte ihr Foto.
- **Vorrat:** Zutaten nach Kategorien (zuklappbar) oder per Suche auswählen. Die Auswahl bleibt gespeichert. Oben im Vorrat steht „Damit kannst du kochen“ mit den einfachsten passenden Rezepten; beim Scrollen zeigt eine schwebende Anzeige, wie viele sofort kochbar sind. Salz, Pfeffer, Öl und Wasser zählen immer als vorhanden.
- **Was muss weg?** Zutaten im Vorrat gelb markieren. Rezepte, die sie verbrauchen, stehen in den Vorschlägen ganz oben.
- **Vorschläge:** „Jetzt kochbar“, „Es fehlt 1 Zutat“ und „Es fehlen 2 Zutaten“, sortiert nach „am einfachsten“ (wenig fehlt, wenige Zutaten, kurze Zeit), filterbar nach vegetarisch, bis 30 Min, Favoriten und eigenen Rezepten. Kräuter und Gewürze zählen nicht als fehlend.
- **Familienrezeptbuch** mit 18 Rezepten fest eingebaut (offline), direkt bearbeitbar und jederzeit auf das Original zurücksetzbar.
- **Rezeptliste:** nach Kategorien gruppiert und zuklappbar.
- **Rezeptdetail:** Portionen umrechnen, Zutaten mit einem Tipp im Vorrat abhaken, Favoriten, fehlende Zutaten auf die Einkaufsliste setzen.
- **Kochmodus:** Schritt für Schritt mit großer Schrift. Der Bildschirm bleibt an.
- **Timer:** Zeitangaben in Schritten („10 Minuten köcheln“) werden zu Timer-Knöpfen. Mehrere Timer gleichzeitig, mit Ton und Hinweis beim Ablauf.
- **Gekocht!:** Nach dem Kochen aufgebrauchte Zutaten aus dem Vorrat nehmen, Sterne vergeben und Notizen speichern. Verlauf unter „Einstellungen“ und Filter „Schon gekocht“.
- **Wochenplan:** Rezepte auf Tage legen und mit einem Tipp eine Einkaufsliste erstellen, in der gleiche Zutaten zusammengerechnet und Vorhandenes weggelassen wird.
- **Eigene Rezepte:** von Hand anlegen, optional mit Foto, per KI aus Fotos übernehmen oder Text einfügen – wahlweise im Familienrezeptbuch einsortieren.
- **Rezept aus Foto oder Text:** Text mit der iPhone-Texterkennung (Live Text) kopieren und einfügen. Die App teilt ihn in Titel, Portionen, Zeit, Zutaten und Schritte auf, danach prüfst du kurz und sicherst.
- **Einkaufsliste:** Vorschläge schon beim Tippen („dos“ → Dosentomaten, tippfehlertolerant), häufig gekaufte Artikel mit einem Tipp. Nach Kategorien sortiert, abhaken, Erledigtes in den Vorrat übernehmen.
- **Backup:** Export und Import als Datei, z. B. per AirDrop vom iPhone aufs iPad.

## Versionen und Updates
- Die Versionsnummer steht nur in `js/version.js` (dort auch die Änderungsliste „Was ist neu“). Bei jedem Update wird sie erhöht.
- Die App prüft beim Start, beim Zurückkehren aus dem Hintergrund und alle 30 Minuten, ob es eine neue Version gibt, und lädt sie automatisch. Ist gerade ein Rezept, Formular oder der Kochmodus offen, erscheint stattdessen „Aktualisieren“, und das Update wird nach dem Schließen eingespielt.
- Unter „Einstellungen“ (Zahnrad auf „Heute“) stehen die installierte Version, „Was ist neu“ und „Nach Updates suchen“.

## Aufbau
- `js/version.js`: Versionsnummer und Änderungsliste
- `js/catalog.js`: Zutatenkatalog mit Synonymen (z. B. „Hähnchenbrustfilet“ → Hähnchen)
- `js/core.js`: Zutaten erkennen, Mengen umrechnen, eingefügten Text aufteilen, Rezepte abgleichen (ohne DOM, auch in Node testbar)
- `js/recipes-*.js`: Rezeptsammlung
- `img/r/<slug>.webp`, `js/images.js`: Rezeptskizzen und ihre Liste. Nach neuen Bildern `python3 tools/build-images.py` ausführen.
- `js/app.js`: Oberfläche
- Daten liegen lokal: localStorage (Rezepte, Vorrat, Liste) und IndexedDB (Fotos)

## Lokal testen
```bash
python3 -m http.server 8000
# http://localhost:8000
```
