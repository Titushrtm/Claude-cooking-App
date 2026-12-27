# Projektgedächtnis: „Was koche ich?“ (Rezept-App)

Diese Datei ist das gemeinsame Gedächtnis aller Chats zu dieser App. Jeder neue Chat liest sie automatisch.
**Pflicht für jeden Chat:** Wenn sich etwas Wichtiges ändert, also eine neue Funktion, eine Entscheidung, ein Wunsch
des Nutzers, eine neue Einrichtung oder ein bekanntes Problem, dann wird es **im selben Commit** hier eingetragen:
- Betroffene Abschnitte aktualisieren.
- Unten unter „Chronik“ eine Zeile ergänzen.
- Knapp halten und Veraltetes löschen statt nur anhängen.

## Der Nutzer und die Zusammenarbeit
- **Immer auf Deutsch** antworten, einfach und ohne Fachchinesisch. Der Nutzer ist kein Entwickler.
- **Versionsnummer:** Jede veröffentlichte Änderung bekommt eine neue Versionsnummer, und **die Version wird im Chat
  genannt**, z. B. „Version 3.12 ist online“. Das ist eine feste Bitte des Nutzers. Siehe „Versionen“.
- Der Nutzer will **alles kostenlos**: keine Bezahldienste und keine kostenpflichtigen Stufen.
- Er achtet sehr auf **saubere Abstände und Knöpfe**.
- **Nicht nach jedem Auftrag alle Tests laufen lassen.** Das dauert dem Nutzer viel zu lange. Siehe „Testen“: nur gezielt prüfen,
  was geändert wurde. Bei **großen Updates** den Nutzer **fragen**, ob die vollständige Prüfung laufen soll. Er entscheidet.
- **Rezepte von Fotos/Dokumenten:** Alles Weggelassene, Unsichere oder Vereinheitlichte wird in **`REZEPTE-PRUEFEN.md`**
  eingetragen. Wenn der Nutzer sagt, dass er mit dem Schicken fertig ist, gehen wir die Liste gemeinsam durch.
- Bei größeren neuen Funktionen nutzt er gern `/grill-me`. Dann Fragen mit kurzen Antwortoptionen A/B/C stellen.
- Er testet auf **iPhone und iPad** und nutzt die App vom Home-Bildschirm, oft im **Dunkelmodus**.
- Er hat einen eigenen **Gemini-API-Schlüssel** (aistudio.google.com/apikey). Den Schlüssel **nie** im Chat
  erfragen und **nie** in Code, Repo oder Backup schreiben. Er liegt nur auf dem Gerät (`localStorage 'wkich.gemini'`).
- Persönliche Daten des Nutzers (E-Mail usw.) nie in Code, Commits oder Anfragen an fremde Dienste.

## Live, Repository, Veröffentlichen
- Live-App (GitHub Pages): **https://titushrtm.github.io/Claude-cooking-App/**. Groß-/Kleinschreibung beachten!
- Repository: `titushrtm/claude-cooking-app` (öffentlich).
- **GitHub Pages veröffentlicht den Zweig `claude/practical-curie-ex2mlq`.** Das ist auch der Standard-Zweig. Ein `main` gibt es nicht.
- Ein neuer Chat arbeitet meist auf einem eigenen Zweig. Zum Veröffentlichen einen **Pull Request nach
  `claude/practical-curie-ex2mlq`** erstellen und den Nutzer bitten, ihn auf GitHub zu mergen. Direkt pushen nur, wenn der Nutzer das erlaubt.
- Prüfen, ob die neue Version live ist (Pages braucht 1–3 Minuten):
  `curl -s "https://titushrtm.github.io/Claude-cooking-App/js/version.js?t=$RANDOM" | grep APP_VERSION`

## Versionen
- Datei `js/version.js`: `APP_VERSION`, `APP_DATE` (TT.MM.JJJJ) und **oben** in `APP_CHANGES` einen neuen Eintrag
  `['3.12', 'TT.MM.JJJJ', 'Kurzbeschreibung für den Nutzer']`. Die Liste erscheint in der App unter „Was ist neu“.
- Zählweise: 3.9 → 3.10 → 3.11 → … Die App vergleicht nur auf Gleichheit, Sortierung spielt keine Rolle.
- Der Cache-Name des Service Workers hängt an der Version. Ohne neue Version bekommen Geräte das Update nicht.
- Auto-Update: Die App prüft beim Start, bei Rückkehr in den Vordergrund und alle 30 Minuten, ob es eine neue Version gibt.
  Ist ein Fenster offen (`busy()`), wartet sie und zeigt einen Hinweis.
- **Aktuelle Version: 3.20** (siehe Chronik).

## Technik in Kürze
- Reine **PWA** ohne Build-Schritt: HTML/CSS/JavaScript, keine Frameworks. Keine native App, weil der Nutzer keinen Mac hat.
- Dateien:
  - `index.html`: Grundgerüst, SVG-Icons (`<symbol id="i-…">`), Skript-Reihenfolge.
  - `styles.css`: alles Design. Neue Regeln **unten anhängen**, später Gesetztes gewinnt.
  - `js/app.js`: die ganze App-Logik in einer IIFE: Zustand, Ansichten, Fenster, Timer, Wochenplan, Einkauf, Sync-Oberfläche.
  - `js/core.js`: Zutaten erkennen (`resolve`), Abgleich mit dem Vorrat (`match`), Mengen umrechnen,
    Text-Import (`parseRecipeText`), Zeitangaben finden (`findDurations`), `isHead` für Zwischenüberschriften.
  - `js/catalog.js`: Zutatenkatalog nach Kategorien mit Synonymen, Format `'Name|synonym,synonym'`.
  - `js/recipes-family.js` (18 Rezepte aus dem Word-Dokument „Familienrezeptbuch“), `js/recipes-fotos-1.js`
    (18 Rezepte von Fotos), `js/recipes-fotos-2.js` (8) und `js/recipes-fotos-3.js` (30): **Startrezepte**. Format `[Titel, _, Minuten|null, Portionen|null, [Zutaten], [Schritte], Hinweis]`.
    Zutatenzeilen mit Doppelpunkt am Ende (z. B. `Für die Sauce:`) sind Zwischenüberschriften.
    Sie werden **einmalig** als normale Rezepte in `own` übernommen (`SEEDS` und `seedRecipes()` in app.js, Merker `localStorage 'wkich.seeded'`).
    Neue Rezepte von Fotos kommen in eine **neue** Datei/Charge (z. B. `fotos-2`, ID-Präfix wählen) und werden in `SEEDS` ergänzt.
    Bestehende Chargen nie nachträglich ändern, denn Geräte, die sie schon übernommen haben, bekommen die Änderung nicht.
  - `js/ai.js`: Rezept aus Fotos oder einem Link per **Google Gemini** (siehe unten).
  - `js/sync.js` und `js/sync-config.js`: Synchronisierung über **Firebase** (siehe unten).
  - `js/images.js`: von `tools/build-images.py` erzeugt, listet `img/r/<slug>.webp`. Zurzeit nur `spaghetti-carbonara`.
  - `js/vendor/`: `qrcode.js` (MIT) und `jsqr.js` (Apache-2.0, wird erst beim Scannen geladen).
  - `sw.js`: Service Worker. Er fragt zuerst das Netz und nimmt offline den Cache. Die `SHELL`-Liste muss alle Dateien
    enthalten, ebenso `APP_FILES` in `app.js`. Die Firebase-Bibliothek von gstatic wird in einem eigenen Cache gehalten.
  - `firestore.rules`: Schutzregeln (Kopie dessen, was in der Firebase-Konsole eingetragen ist).
  - `tools/layout-audit.js`: der Layout-Prüfer.
- Zustand: `localStorage 'wkich.v2'`. Felder: `pantry, own, cats, fav, shop, shopFreq, soon, plan, planServ, hist, folded, timers, edits, aliases, myIngs` (`edits` ist veraltet und leer).
  Fotos liegen in IndexedDB `wkich` / Store `photos`, Schlüssel ist die Rezept-ID.
- Weitere Schlüssel: `wkich.gemini` (Schlüssel, nur auf dem Gerät), `wkich.gemini.models`, `wkich.sync` (Sync-Code und Abgleich-Stand),
  `wkich.ver`, `wkich.seeded`. Nur für Tests: `wkich.sync.cfg`, `wkich.sync.emu`.
- **Alle Rezepte sind gleichwertig** und liegen in `own`. Es gibt keine eingebaute Sammlung und kein „Zurücksetzen“ mehr (seit 3.12).
- **Kategorien** legt der Nutzer selbst an: `cats = [{id, name}]` in Reihenfolge, die Rezepte tragen `r.cats = [ids]` (mehrere möglich).
  - Rezepte-Tab: Kacheln je Kategorie mit Vorschaubildern, darunter „Alle Rezepte“ und „Ohne Kategorie“.
  - Antippen öffnet die Kategorie-Seite (`#catpage`).
  - Verwalten (umbenennen, Reihenfolge, löschen): Fenster „Kategorien“.
  - Zuordnen geht an drei Stellen: im Editor (Chips), schnell auf der Rezeptseite (Chips unter dem Bild) und als Mehrfachauswahl auf der Kategorie-Seite.
  - Beim Löschen einer Kategorie bleiben die Rezepte erhalten.
  - Auf „Heute“ und im Wochenplan spielen Kategorien bewusst keine Rolle (Wunsch des Nutzers).
- Rezept-IDs:
  - `f-<slug>` sind die Familienrezepte, `p-<slug>` die Rezepte von Fotos (Charge `fotos-1`), `p2-<slug>` Charge `fotos-2`, `p3-<slug>` Charge `fotos-3`.
  - **Jede Zutat muss im Katalog stehen** (Wunsch des Nutzers): Fehlt eine Zutat (z. B. Zitronengras), wird sie in `js/catalog.js`
    in der passenden Kategorie ergänzt bzw. als Synonym eingetragen. Dann erscheint sie im Vorrat und in der Einkaufsliste.
    Prüfen mit `Core.resolve`: Am Ende darf keine Zutat „unbekannt“ sein, und keine darf falsch zugeordnet sein (z. B. Zitronengras ≠ Zitronen).
  - Vor dem Übernehmen neuer Rezepte prüfen, ob es sie schon gibt (gleicher oder ähnlicher Titel). Doppelte überspringen und in `REZEPTE-PRUEFEN.md` vermerken.
  - Namen von Personen (Unterschriften, Rezeptnamen wie „Auflauf ‚Inge Anderson‘“) kommen nicht in den öffentlichen Code: neutraler Titel, Original in der Prüfliste.
  - `u…` sind selbst angelegte Rezepte.
  - `u-c-<slug>` sind frühere Sammlungsrezepte, die der Nutzer bearbeitet hatte und die beim Entfernen der Sammlung zu eigenen wurden.
  - `c-…` gibt es nicht mehr. `dropOldCollection()` räumt alte Verweise darauf auf.
- **Zutaten zuordnen** (seit 3.19): Nicht erkannte Zutaten ordnet der Nutzer zu, entweder einer vorhandenen Zutat (`aliases`: kleingeschriebener
  Name → Zielname) oder als eigene Zutat mit Vorrat-Kategorie (`myIngs`: Name → `{cat}`). `Core.setUser(aliases, myIngs)` muss nach jeder Änderung
  laufen (leert den Erkennungs-Zwischenspeicher). Greift nur, wenn der Katalog die Zutat nicht kennt. Eigene Zutaten stehen im Vorrat in ihrer Kategorie.
  Zugänge: graue Chips im Editor, Zeilen „zuordnen“ auf der Rezeptseite, Einstellungen → „Zutaten zuordnen“ (Liste aller nicht erkannten Zutaten
  aus allen Rezepten plus vorhandene Zuordnungen). Das Zuordnen-Fenster ist ein zweites Blatt (`#sheet2`, `openSheet2`) über dem Editor.
  Zusätzlich „Für die Suche ignorieren“ (`aliases[name] = '-'`, Zutat zählt wie optional) und „Aus dem Rezept entfernen“
  (aus dem Editor nur im Textfeld, von der Rezeptseite aus diesem Rezept, aus der Übersicht aus allen Rezepten, jeweils mit Rückfrage).
  Beides wird synchronisiert und steckt im Backup.
- Bilder: eigenes Foto (`r.photo`, IndexedDB), sonst Zeichnung (`r.sketch` = Dateiname in `img/r/`), sonst Anfangsbuchstabe.
- Grundzutaten (Salz, Pfeffer, Öl, Wasser) gelten immer als vorhanden. Fehlende Gewürze zählen nicht als „fehlt“,
  werden aber angezeigt. Vorschläge zeigen Rezepte mit höchstens 2 fehlenden Zutaten, die einfachsten zuerst.

## KI-Erkennung (Gemini)
- Der Nutzer wählt Screenshots oder Fotos, z. B. von Chefkoch. `AI.extract` schickt sie direkt aus dem Browser an
  `generativelanguage.googleapis.com` (der Schlüssel steht im Header `x-goog-api-key`, nicht in der URL).
  Die Antwort ist JSON nach Schema und füllt den Editor zum Prüfen.
- Die Modelle holt `GET /v1beta/models` (bis zu 6 Flash- und Flash-Lite-Modelle, 1 Tag zwischengespeichert). Bei 503 (Überlastung) wechselt die App
  sofort zum nächsten Modell, insgesamt 3 Runden mit Pausen von 6 bzw. 15 s. Die Fehlermeldung zeigt, was jedes Modell geantwortet hat.
- Bekannt: Googles kostenlose Stufe ist öfter überlastet (503). Das liegt an Google, nicht an der App.
- **Zeitlimit** (seit 3.18): Jede Anfrage bricht nach 60 s (Fotos) bzw. 75 s (Link) ab, dann kommt das nächste Modell. Nach 2 Zeitüberschreitungen
  gibt die App auf („Google antwortet gerade nicht“). Nach 20 s zeigt sie „Google braucht gerade länger als sonst …“. **Keine geschätzten Zeiten anzeigen** (Wunsch des Nutzers).
- **Rezept per Link** (seit 3.16): `AI.extractUrl` schickt den Link mit dem Werkzeug `tools: [{ urlContext: {} }]` an `generateContent`,
  Gemini ruft die Seite selbst ab (der Browser darf fremde Seiten wegen CORS nicht laden). `checkUrl` prüft `candidates[0].urlContextMetadata`:
  PAYWALL/UNSAFE bricht sofort ab, ERROR bei 2 Modellen hintereinander auch (Seite sperrt Google). Lehnt ein Modell Werkzeug + JSON-Schema ab,
  geht dieselbe Anfrage ohne `generationConfig` raus (JSON nur per Anweisung). Der Link landet als „Quelle: …“ in der Beschreibung.
  `AI.normUrl` erkennt Links auch ohne https:// und mitten in geteiltem Text. Nur ein Link im Feld „Text einfügen“ startet ebenfalls den Link-Import.
  Mit echtem Schlüssel und echter Chefkoch-Seite ist das noch nicht getestet (nur mit simulierten Antworten).
- Ohne Schlüssel gibt es „Text einfügen“: iOS Live Text kopieren und einfügen, `Core.parseRecipeText` teilt ihn auf.

## Synchronisierung (Firebase)
- Firebase-Projekt des Nutzers: **`koch-app-b8954`**, kostenlose Spark-Stufe, Firestore Standard, Standort europe-west3.
  Die Konfiguration in `js/sync-config.js` ist kein Geheimnis. Geschützt wird über die Regeln und den Sync-Code.
- Die Geräte koppeln sich per **Sync-Code**: 32 Zeichen Crockford-Base32 in 8 Vierergruppen, als QR-Code `wkich-sync:CODE`.
  Kein Login. Fenster: Einstellungen → Synchronisierung. Das erste Gerät erzeugt den Code, das zweite scannt ihn oder tippt ihn ein.
- Daten: `sync/{CODE}/data/{bereich}` mit dem Feld `e: {id: {v: JSON-Text|null, t: ms}}`. Jeder Eintrag wird einzeln abgeglichen,
  die letzte Änderung gewinnt, Löschungen bleiben als `v: null` stehen. Fotos liegen verkleinert unter `sync/{CODE}/photos/{rezeptId}`
  (`d`: Daten-URL, max. ca. 900 KB). Für Cloud Storage bräuchte man die Bezahlstufe.
- Bereiche (`SYNC_AREAS` in app.js): pantry, soon, fav, shop, plan, own, cats, shopFreq, hist, edits (veraltet), aliases, myIngs, settings(planServ).
- Startrezepte und Sync: Mit Verbindung werden sie erst nach dem ersten Server-Abgleich übernommen (`Sync.whenSynced`).
  Was schon einmal gelöscht wurde, wird übersprungen (`Sync.isGone`). Gesendet wird mit Zeitstempel 1 (`Sync.seeded`), damit jede echte Änderung gewinnt.
  Unveränderte Startrezepte zählen beim Beitreten nicht als eigene Daten, ein frisches Gerät wird also nicht nach Ersetzen/Zusammenführen gefragt.
  Nicht synchronisiert werden Timer, zugeklappte Kategorien und der Gemini-Schlüssel.
- Beim Beitreten (`st.first`) wird zuerst der Server-Stand übernommen und erst danach gesendet. Modi: ersetzen oder zusammenführen.
- `wake()` in sync.js erneuert die Verbindung bei Rückkehr in die App (nach > 15 s oder wenn nicht verbunden) und bei wieder vorhandenem Netz.
- Regeln: Lesen und Schreiben ist nur unter `sync/{code}/(data|photos)/{id}` erlaubt, mit Code-Länge ≥ 32. Auflisten und Abfragen über alle Codes sind verboten.
- Testen mit dem Firestore-Emulator (`npx firebase-tools@14 emulators:start --only firestore --project demo-koch`, Java ist vorhanden, neuere firebase-tools brauchen Java 25)
  und `localStorage 'wkich.sync.emu' = '127.0.0.1:8085'`.
  **Keine Testdaten im echten Projekt liegen lassen.** Falls doch nötig, danach per REST löschen.

## Design-Regeln
- Stil „**warmes Kochbuch**“: cremiges Papier (`--bg`), Terrakotta als Akzent (`--tint`), Überschriften in
  Apples Serifenschrift New York (`--serif`), sonst SF. Dunkelmodus in warmem Espresso-Braun, nicht Schwarz.
- „Liquid Glass“ nur für die schwebende Tab-Leiste, Kopfleisten und runde Knöpfe darüber. Inhalte bleiben klar.
- **Kein KI-Slop:** keine Emojis in der Oberfläche, keine Verläufe oder Effekthascherei. Schlicht und hochwertig wie eine iOS-App.
- Tabs: Heute · Vorrat · Rezepte · Woche · Einkauf. Die Einstellungen liegen hinter dem Zahnrad auf „Heute“.
- Fenster-Kopfleiste `.sheet-bar`: Abbrechen links, Titel mittig, Aktion rechts. Bei fehlender Aktion ein leeres `<span>`.
- Abstände: Flächen ≥ 8 px auseinander, Tippflächen ≥ 28 px (Textknöpfe in Überschriften haben unsichtbar vergrößerte Tippflächen).
  Knopftexte dürfen auch auf dem iPhone SE nicht umbrechen. Schwebende Leisten (Tab-Leiste, Timer) dürfen ganz unten nichts verdecken.
- App-Icon: weißer Topf auf Terrakotta.
- Rezeptbilder (falls neue gewünscht): lockere Tuschezeichnung mit leichter Aquarellfarbe, kräftige schwarze Linie, weißer Grund,
  keine Schrift. `img/r/<slug>.webp`, 560 px. Danach `python3 tools/build-images.py` ausführen.

## Testen
- **Grundsatz (Wunsch des Nutzers):** Nicht nach jedem Auftrag alles durchtesten.
  - **Normal:** nur das prüfen, was geändert wurde. Also Syntax (`node --check`), bei Rezepten der Zutaten-Check mit `Core.resolve` und `Core.dietOf`, bei Oberflächen ein kurzer Blick auf die betroffene Ansicht.
  - **Große Updates** (neue Funktionen, Umbauten an Datenmodell oder Sync): vorher kurz fragen, ob die vollständige Prüfung laufen soll (Layout-Prüfer auf allen Geräten, Funktionstests, Sync mit Emulator). Ohne Zustimmung nicht.
  - Dem Nutzer immer ehrlich sagen, was geprüft wurde und was nicht.
- Chromium und Playwright sind in Cloud-Sitzungen vorinstalliert. Die App lokal ausliefern mit `python3 -m http.server 8765` im Repo-Ordner.
- **Layout-Prüfer** (Teil der vollständigen Prüfung): `node tools/layout-audit.js /tmp/audit`, einzelne Geräte mit z. B. `… /tmp/audit phone`.
  Ziel ist „Zustände mit Befund: 0“. Wer neue Fenster oder Ansichten baut, nimmt sie dort auf.
  Für die Sync-Fenster das Firebase-SDK nach `tools/.sdk/` legen (steht in .gitignore) und den Emulator starten (siehe Kopf der Datei).
- Funktionen in beiden Größen testen (iPhone 15 und iPad), in Hell und Dunkel, und die Browser-Konsole auf Fehler prüfen.
- Dem Nutzer ehrlich sagen, was getestet wurde. Getestet wird im Browser, nicht auf echten Geräten.

## Bekannte Grenzen
- Timer klingeln nur bei geöffneter App. iOS pausiert Web-Apps im Hintergrund.
- iOS erlaubt nicht, eine Webseite automatisch zum Home-Bildschirm hinzuzufügen. Der Nutzer macht das in Safari über Teilen → „Zum Home-Bildschirm“.
- Gemini kostenlos: gelegentlich 503 (Überlastung) und ein Tageslimit.
- Bei der Synchronisierung gewinnt die letzte Änderung, wenn derselbe Eintrag auf zwei Geräten gleichzeitig geändert wird.

## Offene Ideen (vom Nutzer noch nicht beauftragt)
- Skizzen für die Rezepte, die noch den Anfangsbuchstaben zeigen.
- „Klassische Pfannkuchen“ (Familienrezeptbuch) endet mitten in der Zubereitung. Das vollständige Grundrezept steht jetzt als „Pfannkuchen (Grundrezept)“ in der App.
- Ersatz-Zutaten, „Plan mir die Woche“, Einkaufsliste teilen, feste Lieblingsartikel, Rückgängig-Knopf, „Überrasch mich“, Rezept per Link teilen.
- Abgelehnt: Ein Installations-Hinweis in der App. Der Nutzer will keinen.

## Chronik
Pro Chat bzw. Veröffentlichung eine kurze Zeile, neueste unten.
- 1.0–2.3: Prototyp, iOS-Look, Zutatenauswahl, Vorschläge, Wochenplan, „Gekocht“, Timer, „Muss weg“, Einkaufsliste mit Vorschlägen, Auto-Update.
- 3.0–3.3: Kochbuch-Design, Startseite „Heute“, gezeichnete Rezeptbilder für die (inzwischen entfernte) 150er-Sammlung.
- 3.4–3.6: KI-Foto-Import mit Gemini (eigener Schlüssel), Ausweichen bei Überlastung.
- 3.7: Familienrezeptbuch aus dem Word-Dokument, Rezepte direkt bearbeiten und zurücksetzen, Knöpfe im Kochmodus repariert, kein Doppeltipp-Zoom.
- 3.8–3.9: Synchronisierung über Firebase mit Sync-Code und QR-Code, Projekt `koch-app-b8954` eingetragen und echt getestet.
- 3.10: Layout systematisch geprüft und korrigiert (Abstände, Kopfleisten, Tippflächen, iPhone SE).
- 3.11: Die 150 mitgelieferten Rezepte entfernt, nur das Familienrezeptbuch bleibt. Bearbeitete Sammlungsrezepte wurden zu eigenen. Die Timer-Anzeige verdeckt keine Knöpfe mehr.
- Außerhalb der App: QR-Zettel zum Ausdrucken ohne Spoiler (ohne App-Namen oder Adresse), schwarz-weiß, A4 mit Schnittlinie.
- 27.12.2026: CLAUDE.md als gemeinsames Gedächtnis angelegt, `tools/layout-audit.js` ins Repository aufgenommen.
- 27.12.2026: `REZEPTE-PRUEFEN.md` angelegt (Prüfliste für Rezept-Importe). Neue Test-Regel: nur gezielt prüfen, große Prüfung nur nach Rückfrage.
- 3.12: Eigene Kategorien (mehrere pro Rezept, Kacheln mit Vorschau, Verwalten, Mehrfach-Zuordnung). „Eigene Rezepte“ und „Familienrezeptbuch“ sind als Kategorien entfallen, alle Rezepte sind gleich. 18 Rezepte von Fotos übernommen (`recipes-fotos-1.js`), Katalog um Kalbfleisch, Sardinen, Wermut, Marsala, Zitronengras u. a. ergänzt.
- 3.13: 8 weitere Rezepte von Fotos (`recipes-fotos-2.js`, Charge `fotos-2`). Rindfleischsalat übersprungen (schon da). Katalog um Galgant, Kerbel, Rotbarben, Sherry, Pfirsiche, Fondor u. a. ergänzt. Prüfpunkte in `REZEPTE-PRUEFEN.md`.
- 27.12.2026: Regel ergänzt: Fehlende Zutaten aus neuen Rezepten immer in den Katalog aufnehmen.
- 3.14: 30 weitere Rezepte von Fotos (`recipes-fotos-3.js`, Charge `fotos-3`, darunter jetzt auch der Eiersalat). 17 doppelte übersprungen. Katalog um Steckrüben, Kasseler, Schmelzkäse, Tahin, Sternanis u. a. ergänzt.
- 3.15: Sync-Anzeige blieb seit 3.12 auf „Verbinde“ stehen (falsches `else` in `onData`), behoben. Verbindung wird bei Rückkehr in die App erneuert, auch nach gescheitertem Start.
- 3.16: Rezept per Link übernehmen (Gemini ruft die Seite über URL-Kontext ab). Foto- und Link-Import teilen sich den Ablauf `run()` in ai.js.
- 3.17: Zeitschätzungen („das dauert meist …“) aus den Hinweisen beim KI-Import entfernt (Wunsch des Nutzers: keine Dauer anzeigen).
- 3.18: Zeitlimit pro KI-Anfrage (vorher konnte der Link-Import minutenlang hängen), Hinweis bei langer Wartezeit.
- 3.19: Nicht erkannte Zutaten zuordnen (Editor, Rezeptseite, Einstellungen), eigene Zutaten mit Kategorie im Vorrat. Neue Zustandsfelder `aliases`, `myIngs` (synchronisiert). Vollständige Prüfung nicht gelaufen.
- 3.20: Zuordnen-Fenster: Ignorieren und Entfernen ergänzt, Zeilen der Übersicht korrigiert (Text klebte zusammen). Katalog: Kalbsgeschnetzeltes → Kalbfleisch.
