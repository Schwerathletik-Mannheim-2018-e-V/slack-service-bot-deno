# Aufbau der Google Sheets

Stammdaten und Arbeitsstunden liegen in **einem** Google Sheet (`SPREADSHEET_ID_MASTERDATA`). Der Bot findet Spalten über ihre **Position**, nicht über die Überschrift. Spalten dürfen also nicht verschoben, eingefügt oder gelöscht werden, ohne den Code anzupassen. Die Spaltennummern stehen in `src/shared/masterdata/google_sheets_service.ts` und `src/work_hours/lib/work_hours_sheet.ts`.

## Formate {#formate}

Der Bot schreibt alle Werte mit `RAW`, Sheets interpretiert also nichts. Welcher Typ in der Zelle landet, bestimmt der Code: Text bleibt Text, Zahlen sind Zahlen, Datumsangaben sind echte Datumswerte. Damit das im Sheet richtig aussieht, brauchen die Spalten diese Formate:

| Format | Einstellen über | Wofür |
| --- | --- | --- |
| **Datum `TT.MM.JJJJ`** | Format → Zahl → Benutzerdefiniertes Datum und Uhrzeit, z. B. `02.11.2026` | Alle Datumsspalten. Ohne Datumsformat steht dort eine Zahl wie `46328`. Genau dieses Format ist nötig, weil der Bot Datumsangaben als angezeigten Text zurückliest, z. B. um zu prüfen, ob jemand ausgetreten ist |
| **Nur Text** | Format → Zahl → Nur Text | Spalten mit Ziffern, die keine Zahlen sind: Telefonnummer, PLZ, Hausnummer. So bleiben `+49…` und führende Nullen erhalten |
| **Zahl** | Format → Zahl → Zahl | Stunden, IDs |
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

## Arbeitseinsätze &lt;Jahr&gt; {#arbeitseinsaetze}

Ein Blatt pro Jahr, z. B. `Arbeitseinsätze 2026`. Zeile 1 ist die Kopfzeile, darunter eine Zeile pro freigegebenem Einsatz. Der Bot hängt neue Zeilen unten an.

**Bis 2026**, Zuordnung über den Namen:

| Spalte | Inhalt | Format |
| --- | --- | --- |
| A | Datum | Datum `TT.MM.JJJJ` |
| B | Mitglied ("Vorname Nachname" wie in "Allg Daten") | Automatisch |
| C | Tätigkeit | Automatisch |
| D | Stunden | Zahl |

**Ab 2027**, Zuordnung über die ID:

| Spalte | Inhalt | Format |
| --- | --- | --- |
| A | Datum | Datum `TT.MM.JJJJ` |
| B | ID (aus "Allg Daten") | Zahl |
| C | Name, nur zur Übersicht | Automatisch |
| D | Tätigkeit | Automatisch |
| E | Stunden | Zahl |

## Summe Stunden &lt;Jahr&gt; {#summe-stunden}

Ein Blatt pro Jahr, eine Zeile pro Mitglied. Die Werte werden per Formel aus "Arbeitseinsätze" und den Stammdaten berechnet. Der Bot liest nur und sucht die Zeile eines Mitglieds über die erste Spalte, die Reihenfolge der Zeilen ist also egal.

**Bis 2026:**

| Spalte | Inhalt | Format |
| --- | --- | --- |
| A | Name ("Vorname Nachname") | Automatisch |
| B | Zu leisten | Zahl (Formel) |
| C | Geleistet, liest der Bot | Zahl (Formel) |
| D | Differenz (offene Stunden), liest der Bot. Negativ = Soll erfüllt, wird als 0 angezeigt | Zahl (Formel) |

**Ab 2027:** wie bisher, nur mit der **ID als neuer erster Spalte**. Die Formeln für *Geleistet* rechnen über die ID-Spalte in "Arbeitseinsätze" (z. B. `SUMIF`), nicht mehr über den Namen.

| Spalte | Inhalt | Format |
| --- | --- | --- |
| A | ID (aus "Allg Daten") | Zahl |
| B | Name, nur zur Übersicht | Automatisch |
| C | Zu leisten | Zahl (Formel) |
| D | Geleistet, liest der Bot | Zahl (Formel) |
| E | Differenz, liest der Bot | Zahl (Formel) |

**Zelle "Jahr":** In Zeile 1 muss eine Zelle mit genau dem Text `Jahr` stehen und rechts daneben das Jahr (bis 2026 H1/I1, ab 2027 durch die neue Spalte I1/J1). Die Formeln lesen das Jahr von dort, und der Bot trägt es beim Kopieren für ein neues Jahr dort ein.

## Neues Jahr {#neues-jahr}

Fehlen die Blätter eines Jahres, kopiert der Bot beim ersten Speichern (oder beim ersten Anzeigen im aktuellen Jahr) beide Blätter aus dem Vorjahr, Formate und Formeln inklusive. In "Arbeitseinsätze" werden dann alle Zeilen unter der Kopfzeile geleert, in "Summe Stunden" wird das Jahr neben "Jahr" eingetragen.

::: warning 2027 von Hand anlegen
Weil sich der Aufbau ändert, kopiert der Bot **2027 nicht**. `Arbeitseinsätze 2027` und `Summe Stunden 2027` müssen vor dem ersten Einsatz 2027 nach den Tabellen oben angelegt werden, sonst schlagen Speichern und Anzeigen für 2027 mit einem Hinweis fehl. Ab 2028 kopiert der Bot wieder selbst.
:::
