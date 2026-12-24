# Aufbau der Google Sheets

Die Stammdaten liegen in einem Google Sheet (`SPREADSHEET_ID_MASTERDATA`). Der Bot findet Spalten über ihre **Position**, nicht über die Überschrift. Spalten dürfen also nicht verschoben, eingefügt oder gelöscht werden, ohne den Code anzupassen. Die Spaltennummern stehen in `src/shared/masterdata/google_sheets_service.ts`.

## Formate {#formate}

Der Bot schreibt alle Werte mit `RAW`, Sheets interpretiert also nichts. Welcher Typ in der Zelle landet, bestimmt der Code: Text bleibt Text, Zahlen sind Zahlen, Datumsangaben sind echte Datumswerte. Damit das im Sheet richtig aussieht, brauchen die Spalten diese Formate:

| Format | Einstellen über | Wofür |
| --- | --- | --- |
| **Datum `TT.MM.JJJJ`** | Format → Zahl → Benutzerdefiniertes Datum und Uhrzeit, z. B. `02.11.2026` | Alle Datumsspalten. Ohne Datumsformat steht dort eine Zahl wie `46328`. Genau dieses Format ist nötig, weil der Bot Datumsangaben als angezeigten Text zurückliest, z. B. um zu prüfen, ob jemand ausgetreten ist |
| **Nur Text** | Format → Zahl → Nur Text | Spalten mit Ziffern, die keine Zahlen sind: Telefonnummer, PLZ, Hausnummer. So bleiben `+49…` und führende Nullen erhalten |
| **Zahl** | Format → Zahl → Zahl | IDs |
| **Automatisch** | – | Alles andere (Namen, E-Mail, IBAN, …) |

Das Format einer **ganzen Spalte** setzen (Klick auf den Spaltenbuchstaben), damit auch neue Zeilen es haben. Eine Formel schreibt der Bot nur, wenn der Code das ausdrücklich vorsieht, Eingaben von Mitgliedern landen immer als Text im Sheet.

## Allg Daten {#allg-daten}

Eine Zeile pro Mitglied, Zeile 1 ist die Kopfzeile. Die **ID** ist die Zeilennummer ohne Kopfzeile (ID 1 = Zeile 2) und wird vom Bot nur gelesen.

| Spalte | Inhalt | Format | Schreibt der Bot |
| --- | --- | --- | --- |
| A | ID | Zahl | nein |
| B | Vorname | Automatisch | Neues Mitglied, Stammdaten ändern |
| C | Nachname | Automatisch | Neues Mitglied, Stammdaten ändern |
| D | Eintrittsdatum | Datum `TT.MM.JJJJ` | Neues Mitglied |
| E | Austrittsdatum | Datum `TT.MM.JJJJ` | Austrittsdatum setzen |
| F | Art der Mitgliedschaft | Automatisch | Neues Mitglied |
| G | Geburtstag | Datum `TT.MM.JJJJ` | Neues Mitglied |
| H | – | – | wird vom Bot nicht verwendet |
| I | Geschlecht | Automatisch | Neues Mitglied |
| J | E-Mail | Automatisch | Neues Mitglied, Stammdaten ändern |
| K | Straße | Automatisch | Neues Mitglied, Stammdaten ändern |
| L | Hausnummer | Nur Text | Neues Mitglied, Stammdaten ändern |
| M | PLZ | Nur Text | Neues Mitglied, Stammdaten ändern |
| N | Ort | Automatisch | Neues Mitglied, Stammdaten ändern |
| O | Telefonnummer | Nur Text | Neues Mitglied, Stammdaten ändern |
| P | Slack-ID | Automatisch | Mitglied prüfen (Verknüpfung über E-Mail) |

## SEPA Daten {#sepa-daten}

Die Zeilen laufen parallel zu "Allg Daten": Zeile *n* gehört zum selben Mitglied.

| Spalte | Inhalt | Format | Schreibt der Bot |
| --- | --- | --- | --- |
| A–C | – | – | wird vom Bot nicht verwendet |
| D | IBAN | Automatisch | Neues Mitglied, Kontodaten speichern |
| E | BIC | Automatisch | Neues Mitglied, Kontodaten speichern |
| F | Wiederkehrender Betrag | Formel | nein, wird gelesen |
| G | – | – | wird vom Bot nicht verwendet |
| H | Mandatsreferenz | Formel | nein, wird gelesen |
| I | Datum der Unterschrift | Datum `TT.MM.JJJJ` | Neues Mitglied, Kontodaten speichern |
| J | Kontoinhaber:in (nur wenn abweichend) | Automatisch | Neues Mitglied, Kontodaten speichern |
| K | Erstmaliger Einzugsbetrag | Formel | nein, wird gelesen |

Die Formeln in F, H und K rechnen mit den Datumsspalten (z. B. Eintrittsdatum). Sie funktionieren nur, wenn dort echte Datumswerte stehen und keine Texte.
