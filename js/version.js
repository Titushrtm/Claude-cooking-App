// Einzige Stelle für die Versionsnummer. Wird von der App und vom Service Worker gelesen.
// Bei jedem Update: Nummer erhöhen und oben in APP_CHANGES einen Eintrag ergänzen.
(function (g) {
  g.APP_VERSION = '3.20';
  g.APP_DATE = '27.12.2026';
  g.APP_CHANGES = [
    ['3.20', '27.12.2026', 'Zutaten zuordnen: Zutaten lassen sich jetzt für die Suche ignorieren oder aus dem Rezept entfernen. Kleine Korrektur in der Liste'],
    ['3.19', '27.12.2026', 'Nicht erkannte Zutaten zuordnen: im Editor, auf der Rezeptseite oder gesammelt unter Einstellungen → Zutaten zuordnen. Eigene neue Zutaten erscheinen im Vorrat'],
    ['3.18', '27.12.2026', 'KI-Import hängt nicht mehr endlos: Antwortet Google nicht, probiert die App ein anderes Modell und gibt nach zwei Versuchen eine klare Meldung'],
    ['3.17', '27.12.2026', 'Beim Erkennen von Fotos und Links steht keine geschätzte Dauer mehr'],
    ['3.16', '27.12.2026', 'Rezept per Link übernehmen: Link einer Rezeptseite (z. B. Chefkoch) einfügen, die KI holt das Rezept heraus'],
    ['3.15', '27.12.2026', 'Synchronisierung: Die Anzeige bleibt nicht mehr auf „Verbinde“ stehen, und beim Zurückkehren in die App wird die Verbindung erneuert'],
    ['3.14', '27.12.2026', '30 weitere Rezepte von deinen Fotos, dazu neue Zutaten im Vorrat wie Steckrüben, Kasseler, Bohnenkraut und Sternanis'],
    ['3.13', '27.12.2026', '8 weitere Rezepte von deinen Fotos'],
    ['3.12', '27.12.2026', 'Eigene Kategorien: selbst anlegen, umbenennen, sortieren und löschen, ein Rezept kann in mehreren stehen. 18 neue Rezepte von deinen Fotos'],
    ['3.11', '25.12.2026', 'Mitgelieferte Sammlung (150 Rezepte) entfernt – es bleibt das Familienrezeptbuch; bearbeitete Sammlungsrezepte wurden zu eigenen Rezepten. Eigene Rezepte lassen sich ins Familienrezeptbuch einsortieren. Timer-Anzeige verdeckt keine Knöpfe mehr'],
    ['3.10', '24.12.2026', 'Abstände, Kopfleisten und Tippflächen auf iPhone, iPhone SE und iPad systematisch geprüft und korrigiert'],
    ['3.9', '24.12.2026', 'Synchronisierung ist aktiv: iPhone und iPad unter Einstellungen → Synchronisierung verbinden'],
    ['3.8', '24.12.2026', 'Synchronisierung zwischen Geräten über Firebase mit Sync-Code und QR-Code (wird aktiv, sobald das Firebase-Projekt eingetragen ist)'],
    ['3.7', '24.12.2026', 'Neue Kategorie Familienrezeptbuch (18 Rezepte), Sammlungsrezepte direkt bearbeiten und zurücksetzen, Beschreibung und Zwischenüberschriften bei Zutaten, Knöpfe im Kochmodus repariert, kein Zoomen mehr bei Doppeltipp'],
    ['3.6', '24.12.2026', 'KI-Erkennung: nutzt alle für deinen Schlüssel verfügbaren Gemini-Modelle, wechselt bei Überlastung sofort und versucht es in bis zu 3 Runden; Fehlermeldung zeigt, was jedes Modell geantwortet hat'],
    ['3.5', '24.12.2026', 'KI-Erkennung: automatische neue Versuche, wenn Googles Server überlastet sind (Fehler 503)'],
    ['3.4', '24.12.2026', 'Rezepte mit KI aus Fotos und Screenshots übernehmen (Google Gemini, eigener Schlüssel in den Einstellungen)'],
    ['3.3', '24.12.2026', '80 neue gezeichnete Rezeptbilder: jetzt haben 131 von 150 Rezepten eine Skizze'],
    ['3.2', '23.12.2026', 'Fehlerbehebungen: keine leere Fläche mehr oben, Zurück-Knopf in der Kopfleiste, Rezeptseite mit Leiste beim Scrollen, bessere Lesbarkeit im Dunkelmodus, runde Platzhalter, Korrekturen für kleine iPhones'],
    ['3.1', '22.12.2026', 'Vorschläge direkt im Vorrat („Damit kannst du kochen“), schwebende Anzeige beim Scrollen, einfachste Rezepte zuerst'],
    ['3.0', '22.12.2026', 'Neues Design im Kochbuch-Stil: Startseite „Heute“, gezeichnete Rezeptbilder, Bildkarten, eigener Vorrat-Tab, warmer Dunkelmodus, neues App-Icon'],
    ['2.3', '22.12.2026', 'Automatische Updates ohne Neuinstallation, Versionsanzeige unter „Mehr“'],
    ['2.2', '21.12.2026', 'Einkaufsliste: Vorschläge beim Tippen („dos“ → Dosentomaten), häufig gekaufte Artikel'],
    ['2.1', '20.12.2026', 'Wochenplan, „Gekocht!“ mit Bewertung und Notizen, Timer, „Was muss weg?“, zuklappbare Kategorien'],
    ['2.0', '19.12.2026', 'Neuer iOS-Look, 150 deutsche Rezepte, Einfügen per Live Text, Einkaufsliste, Kochmodus, Backup'],
    ['1.0', '18.12.2026', 'Erster Prototyp']
  ];
})(typeof self !== 'undefined' ? self : globalThis);
