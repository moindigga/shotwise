---
version: 1
name: shotwise-design
description: Ruhige, helle Oberfläche für schnelle Eingabe auf dem Platz. Eine Akzentfarbe für alles Klickbare, separate Statusfarben nur für Bedeutung. Große Ziele, Chips statt Tippen, Trennung durch Fläche und Haarlinie statt Schatten.
status: Entwurf zur Freigabe
---

# shotwise Design

Abgeleitet aus der Stilanalyse (Farbrollen, Typo-Skala, Raster, Pill-Grammatik) und für eine **Erfassungs- und Auswertungs-App** angepasst. Produktseiten-Elemente (Hero, Kacheln, Shop) entfallen.

## 1. Leitlinien
1. **Auf dem Platz bedienbar:** eine Hand, Sonnenlicht, Handschuh-große Ziele (mindestens 44 px).
2. **Antippen statt Tippen:** Chips, Stepper, Vorbelegung. Freitext nur bei Bemerkung und Namen.
3. **Eine Akzentfarbe** für alles Klickbare. **Statusfarben** (grün, rot, gelb) bedeuten nur Ergebnis oder Fehler, nie "klickbar".
4. **Kein Schatten, kein Verlauf.** Hierarchie über Flächen (Weiß, Hellgrau), Haarlinien, Abstand.
5. **Lesbarkeit vor Eleganz:** kein Gewicht 300, kein Text unter 12 px, Kontrast mindestens 4,5:1.
6. **Zahlen sind Hauptdarsteller:** tabellarische Ziffern, große Score-Zahlen.

## 2. Farben

Alle Textpaare sind auf Kontrast geprüft (WCAG-Verhältnis in Klammern).

### Hell (Standard, besser bei Sonne)
| Token | Wert | Verwendung |
|---|---|---|
| `canvas` | `#ffffff` | Karten, Eingabefelder |
| `canvas-soft` | `#f5f5f7` | Seitenhintergrund, Tab-Leiste |
| `ink` | `#1d1d1f` | Text (16,8 auf Weiß) |
| `ink-muted` | `#6e6e73` | Sekundärtext (5,1 auf Weiß, 4,7 auf `canvas-soft`) |
| `hairline` | `#e0e0e0` | Kartenrand, Trennlinien (nur dekorativ) |
| `control-border` | `#8e8e93` | Rand von Eingabefeldern und Chips (3,3:1 für Bedienelemente) |
| `accent` | `#0066cc` | Buttons, Links, Auswahl (5,6 auf Weiß) |
| `accent-focus` | `#0071e3` | Fokusring |
| `on-accent` | `#ffffff` | Text auf Akzent (5,6) |
| `positive` | `#1d7a46` | unter Par, Bestwert, gespeichert (5,4) |
| `negative` | `#c4322a` | über Par, Fehler (5,5) |
| `warning` | `#8a5a00` | Hinweis, offline, ungespeichert (5,9) |
| `positive-bg` / `negative-bg` / `warning-bg` | `#e7f4ec` / `#fbeae8` / `#fdf3dc` | Fläche hinter Status |

### Dunkel (optional, Systemeinstellung)
| Token | Wert | Verwendung |
|---|---|---|
| `canvas` | `#272729` | Karten (14,9 mit Weiß) |
| `canvas-soft` | `#121214` | Seitenhintergrund (18,7) |
| `ink` | `#ffffff` | Text |
| `ink-muted` | `#a1a1a6` | Sekundärtext (5,8 auf Karte) |
| `hairline` | `#38383a` | Trennlinien |
| `control-border` | `#808086` | Eingabefelder, Chips (3,8:1) |
| `accent` | `#2997ff` | Klickbares (4,9 auf Karte, 6,2 auf Hintergrund) |
| `on-accent` | `#000000` | Text auf Akzent (7,0) |
| `positive` / `negative` / `warning` | `#4cc38a` / `#ff6b61` / `#f0b34a` | Status (6,7 / 5,3 / 8,0 auf Karte) |

Regeln: Systemvorgabe folgen (`prefers-color-scheme`), Umschalter im Profil. Keine zweite Akzentfarbe. Statusfarben nie als einziges Signal: immer mit Form oder Text (siehe Score-Markierung).

## 3. Typografie

- **Schrift:** `-apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif`. Auf Apple-Geräten erscheint die Systemschrift. Inter (offene Lizenz) wird **selbst gehostet** und dient als Ersatz. Keine Apple-Schriftdateien einbinden.
- **Ziffern:** `font-variant-numeric: tabular-nums` in Scores, Tabellen, Statistik.
- **Gewichte:** 400 und 600. Kein 300, kein 500.
- Negative Laufweite nur ab 17 px.

| Token | Größe | Gewicht | Zeilenhöhe | Laufweite | Verwendung |
|---|---|---|---|---|---|
| `score-xl` | 48 px | 600 | 1.0 | -0.4 px | Loch-Score im Erfassungsbildschirm |
| `title` | 28 px | 600 | 1.14 | -0.28 px | Bildschirmtitel, große Kennzahl (Index) |
| `heading` | 21 px | 600 | 1.19 | -0.2 px | Kartenüberschrift |
| `body` | 17 px | 400 | 1.47 | -0.37 px | Standardtext, Eingabefelder |
| `body-strong` | 17 px | 600 | 1.24 | -0.37 px | Betonung, Button-Text |
| `caption` | 14 px | 400 | 1.43 | -0.22 px | Hilfetext, Chip-Beschriftung |
| `caption-strong` | 14 px | 600 | 1.29 | -0.22 px | Tabellenkopf, Statuspillen |
| `fine` | 12 px | 400 | 1.33 | 0 | kleinste Stufe (Fußzeile, Datenschutz) |

Eingabefelder mindestens 16 px, sonst zoomt iOS beim Fokus.

## 4. Raster und Form

- **Abstände:** 4 · 8 · 12 · 16 · 24 · 32 · 48. Seitenrand mobil 16, Desktop 24.
- **Radien:** `sm` 8 (Eingabe, kleine Buttons) · `md` 11 (Segmente) · `lg` 18 (Karten) · `pill` 9999 (Buttons, Chips). Keine anderen Werte.
- **Inhaltsbreite:** mobil volle Breite, Desktop max. 960 px.
- **Elevation:** keine Schatten. Karte = Weiß auf `canvas-soft` mit 1 px `hairline`. Sticky Leisten: `canvas-soft` 80 % mit Weichzeichner (`saturate(180%) blur(20px)`).
- **Touch-Ziele:** mindestens 44 × 44 px, Abstand zwischen Zielen mindestens 8 px.

## 5. Komponenten

### Buttons
| Name | Aussehen | Einsatz |
|---|---|---|
| `button-primary` | Pill, Fläche `accent`, Text `on-accent`, 17/600, Padding 12 × 22 | Hauptaktion je Bildschirm (nur einer) |
| `button-secondary` | Pill, transparent, 1 px `accent`, Text `accent` | Zweitaktion |
| `button-ghost` | Pill, kein Rand, Text `accent` | Abbrechen, Textaktion |
| `button-danger` | Pill, `negative` als Text mit Rand, bestätigt in zweitem Schritt | Löschen |
| `button-icon` | 44 × 44, rund, Fläche `canvas-soft` | Stepper, Schließen |

Zustände: **Press** `scale(0.95)`. **Fokus** 2 px `accent-focus` Außenlinie, 2 px Abstand. **Disabled** 40 % Deckkraft, kein Press. **Hover** (nur Mac) Fläche 6 % dunkler.

### Chips (Schnell-Erfassung)
- `chip`: Pill, Weiß, 1 px `control-border`, Text 17/400, Höhe 44, Padding 0 16.
- `chip-selected`: 2 px `accent`, Text `accent` in 600, Fläche `accent` 8 % Deckkraft.
- `chip-default`: vorbelegter, noch nicht bestätigter Wert: gestrichelter `accent`-Rand.
- Gruppen: Chips umbrechen, nie horizontal scrollen. Maximal 5 Chips je Reihe.

### Eingabefelder
Höhe 48, Radius `sm`, 1 px `control-border`, Text 17. Fokus: 2 px `accent-focus`. Fehler: 2 px `negative` plus Text darunter (14, `negative`). Label immer sichtbar über dem Feld (14/600 `ink-muted`).

### Karten
Weiß, 1 px `hairline`, Radius `lg`, Padding 16 (mobil) / 24. Überschrift `heading`.

### Navigation
- **Mobil:** untere Tab-Leiste, 5 Einträge (Runde · Auswertung · Bag und Yardage · Plätze (nur Admin) · Profil), Höhe 56 plus Safe Area. Aktiver Tab `accent` mit 600, die anderen `ink-muted`. Beschriftung immer sichtbar.
- **Desktop:** Leiste oben, gleiche Einträge, Höhe 52, `canvas-soft` mit Weichzeichner.
- Eigene Icons (offene Lizenz oder eigene SVG), keine Apple-Symbole.

### Tabellen und Listen
Zeilenhöhe mindestens 44, 1 px `hairline` zwischen Zeilen, Kopf `caption-strong` in `ink-muted`, Zahlen rechtsbündig mit Tabellenziffern. Zeilen mit Aktion antippbar über die ganze Zeile.

### Score-Markierung (Scorekarten-Konvention)
Form plus Farbe, damit sie auch ohne Farbsehen lesbar ist:
| Ergebnis | Darstellung |
|---|---|
| Eagle oder besser | Doppelter Kreis, `positive` |
| Birdie | Kreis, `positive` |
| Par | keine Markierung |
| Bogey | Quadrat, `negative` |
| Doppelbogey oder schlechter | Doppeltes Quadrat, `negative` |

### Statuspille (Runde)
`caption-strong`, Pill, Fläche `*-bg`, Text in Statusfarbe: **Offen** (`warning`), **Geschlossen, wartet auf Freigabe** (`accent`), **Final** (`positive`), **Vorgabewirksam** (`positive`), **Nicht wirksam** (`ink-muted`).

### Hinweise und Fehler
- **Banner** (oben, `*-bg`, 14/400, Icon plus Text): Offline, nicht gespeichert, Konflikt.
- **Toast** unten über der Tab-Leiste, 3 s, nur Bestätigungen ("Gespeichert").
- **Fehlertexte** sagen, was schiefging und was zu tun ist.
- **Löschen** immer mit zweitem Schritt im Button ("Wirklich löschen?"), kein Browser-Dialog.

## 6. Schlüsselbildschirm: Loch erfassen
Ziel: normales Loch in 2 bis 3 Taps.
1. Kopf: "Loch 7 · Par 4 · 352 m · HCP 5", links Zurück, rechts Yardage-Book-Taste (öffnet Blatt von unten, offline lesbar).
2. `score-xl` in der Mitte, Par vorbelegt, Stepper `−` und `+` (44 px) links und rechts.
3. Chip-Reihen: Schläger vom Tee (vorbelegt), Fairway (nur Par 4/5), Putts 0–5 (vorbelegt 2), Strafschläge 0–5.
4. GIR wird berechnet. Nur bei verfehltem Grün erscheinen Richtungs-Chips und Up-and-Down.
5. Eingeklappt: verlorene Bälle, Bemerkung.
6. Untere feste Leiste: `button-primary` "Weiter zu Loch 8". Speichert im Hintergrund.
7. Bei Mehrspieler-Runden: Spieler-Umschalter als Segment oben, aktueller Spieler hervorgehoben.

## 7. Diagramme
Eine Hauptreihe in `accent`, Vergleichsreihen in Grautönen (`#8e8e93`, `#c7c7cc`), Status nur für Bedeutung (Top-8-Runden mit gefülltem Punkt in `accent`, übrige hohl). Raster in `hairline`, Achsentext 12 px `ink-muted`. Jede Reihe zusätzlich über Form oder Beschriftung unterscheidbar. Keine Verläufe, keine Schatten, keine Tortendiagramme für mehr als 3 Anteile.

## 8. Responsiv
| Breite | Verhalten |
|---|---|
| ≤ 640 | Eine Spalte, Tab-Leiste unten, Seitenrand 16 |
| 641–1023 | Zwei Spalten für Karten, Tab-Leiste oben |
| ≥ 1024 | Inhalt max. 960, Statistik in drei Spalten |

## 9. Barrierefreiheit und Betrieb
- Kontrast Text mindestens 4,5:1, Bedienelemente mindestens 3:1.
- Sichtbarer Fokus, Tastaturbedienung am Mac vollständig.
- Zahlenkennzahlen mit Beschriftung, nicht nur Farbe.
- `prefers-reduced-motion` respektieren, Animationen kurz (150 ms).
- Offline-Hinweis sichtbar, Yardage Book und Bag auch ohne Netz.

## 10. Verboten
- Zweite Akzentfarbe, Verläufe, Schatten auf Karten oder Buttons
- Gewicht 300 oder 500, Text unter 12 px
- Grau `#7a7a7a` für Text auf Weiß (zu wenig Kontrast)
- Statusfarbe als Aufforderung zum Klicken
- Mehr als ein `button-primary` je Bildschirm

## 11. Rechtliches (Orientierung, keine Rechtsberatung)
- Keine Apple-Schriftdateien, keine SF Symbols, keine Apple-Logos, Bilder oder Texte.
- Kein Apple-Name in Code, Oberfläche, Dateinamen oder Titeln. Eigener Name und eigenes Icon.
- Eigene Umsetzung. Nichts 1:1 aus fremdem CSS oder Layout übernehmen.
- Selbst gehostete Schrift (Inter) und Icons nur mit freier Lizenz, Lizenztext im Repo.

## 12. Offen für deine Entscheidung
1. Dunkelmodus mit aufnehmen oder erst später?
2. Tab-Leiste mit 5 Einträgen so recht, oder weniger?
3. Aktionsfarbe Blau `#0066cc` so lassen oder lieber Golfgrün als Akzent? (Grün kollidiert mit der Statusfarbe `positive`, deshalb meine Empfehlung: Blau.)
