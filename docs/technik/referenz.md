# Referenz Workflow-Schritte

Alle Custom Functions, die der Bot aktuell bereitstellt (registriert in `manifest.ts`). Pflichtfelder sind mit **\*** markiert.

## Coaching-Vertrag

Quellcode: `src/signatures/`. Die Feld- und Rollennamen der DocuSeal-Vorlage sind zentral in `src/signatures/coaching_contract.ts` definiert - ändert sich die Vorlage, ist das die einzige Datei, die angepasst werden muss.

### Coaching-Vertrag ausfüllen

`callback_id`: `signatures_coaching_contract_preset`

Öffnet ein Modal für den Coaching-Vertrag. Name, Adresse und E-Mail des Coaches werden pro Slack-User im Datastore `CoachingContractPresets` gespeichert (Primärschlüssel `user_id`, also genau ein Preset pro Person) und beim nächsten Aufruf vorausgefüllt.

Die Function bleibt offen (`completed: false`), bis das Modal abgeschickt oder geschlossen wird. Beim Schließen endet sie mit dem Fehler "Coaching-Vertrag abgebrochen", damit der Workflow nicht hängen bleibt.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `interactivity` **\*** | `slack#/types/interactivity` | Interaktion, die den Workflow gestartet hat (für das Öffnen des Modals) |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `documentValues` | `string` | Alle sechs Vertragsfelder als JSON |
| `coachEmail` | `string` | E-Mail des Coaches |
| `athleteEmail` | `string` | E-Mail des Athleten |

Validierung im Modal: alle Felder Pflicht, E-Mail-Format, Monatsbeitrag als Zahl ≥ 0.

### Coaching-Vertrag senden

`callback_id`: `signatures_send_coaching_request`

Erstellt in DocuSeal eine Submission aus der Vorlage. Die Dokumentwerte werden der Rolle `Coach` zugeordnet, die Empfänger werden in der Reihenfolge Coach → Athlet → Vorstand 1 → Vorstand 2 übergeben. DocuSeal benachrichtigt sie dadurch nacheinander.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `templateId` **\*** | `string` | ID der DocuSeal-Vorlage (positive Ganzzahl) |
| `documentValues` **\*** | `string` | JSON-Objekt mit den Feldwerten. Nur bekannte Feldnamen, Werte als String, Zahl, Boolean oder String-Array |
| `coachEmail` **\*** | `string` | Empfänger Rolle `Coach` |
| `athleteEmail` **\*** | `string` | Empfänger Rolle `Athlet` |
| `board1Email` **\*** | `string` | Empfänger Rolle `Vorstand 1` |
| `board2Email` **\*** | `string` | Empfänger Rolle `Vorstand 2` |
| `sendEmail` | `boolean` | E-Mail-Versand durch DocuSeal, Standard `true` |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `submissionId` | `string` | ID der Submission in DocuSeal |
| `recipientEmails` | `string` | Empfänger, kommagetrennt |
| `signingLinks` | `string` | Je Zeile `Name (Rolle): Link` |

Umgebungsvariablen: `DOCUSEAL_API_KEY`, optional `DOCUSEAL_API_URL` (Standard `https://api.docuseal.eu`). Beide API-Regionen sind in `outgoingDomains` freigegeben, ein Wechsel braucht also kein neues Deployment des Manifests.

## Rechnungen

Quellcode: `src/expenses/`

### Rechnung aus Nachricht einreichen

`callback_id`: `expenses_submit_from_message`

Liest eine Nachricht (auch Thread-Antworten) und bietet ihre Dateien zur Auswahl an. Bei E-Mails aus der Slack-E-Mail-Weiterleitung (`filetype: "email"`) werden nur die Anhänge der E-Mail angeboten. Nach dem Einreichen lädt der Bot die gewählte Datei herunter, postet die Zusammenfassung in den Approver-Channel und lädt die Datei als **eigene Kopie** in den Thread - so können spätere Schritte sie unabhängig von den Rechten am Original lesen. Dann wird der Button **Approve** ergänzt.

Die Function bleibt offen (`completed: false`), bis jemand freigibt und die Zahlungsart wählt. Bei doppelter Freigabe schlägt `completeSuccess` für die zweite Person fehl und sie bekommt einen Hinweis im Modal. Schließen des Einreich-Modals beendet die Function mit "Rechnung einreichen abgebrochen"; Schließen des Freigabe-Modals lässt den Button stehen.

Zugriff auf den Channel über `withChannelAccess` (`src/shared/channel_access.ts`): Öffentlichen Channels tritt der Bot bei Bedarf bei, bei privaten bekommt die auslösende Person eine DM, dass der Bot hinzugefügt werden muss.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `interactivity` **\*** | `slack#/types/interactivity` | Klick, der das Formular öffnet |
| `channel` **\*** | `slack#/types/channel_id` | Channel der Nachricht |
| `messageTs` **\*** | `string` | API-Zeitstempel der Nachricht, z. B. `1792141861.000100` (bewusst `string`, weil der Workflow Builder `message_ts`-Eingaben nicht anzeigt) |
| `approverChannel` **\*** | `slack#/types/channel_id` | Channel für die Freigabe |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `fileId` | `string` | ID der Kopie im Approver-Channel, z. B. für den Drive-Upload |
| `expenseDate` | `slack#/types/date` | Datum der Ausgabe (vorbelegt mit dem Datum der Nachricht, Zeitzone Europe/Berlin) |
| `title` | `string` | Titel der Ausgabe |
| `paymentStatus` | `string` | Text der gewählten Option "Noch offen?" |
| `paypalAccount` | `string` | leer, wenn nicht angegeben |
| `submitter` | `slack#/types/user_id` | Eingereicht von |
| `approver` | `slack#/types/user_id` | Freigegeben von |
| `paymentMethod` | `string` | Text der gewählten Option "Wie wird bezahlt?" |
| `approvalMessage` | `slack#/types/message_context` | Freigabe-Nachricht, z. B. für Antworten im Thread |
| `approvalMessageLink` | `string` | Permalink der Freigabe-Nachricht |
| `approvalMessageTs` | `string` | Zeitstempel der Freigabe-Nachricht |

Bot-Scopes: `channels:history`, `channels:join`, `channels:read`, `groups:history`, `groups:read`, `files:read`, `files:write`. Download-URLs von E-Mail-Anhängen liegen auf `files-origin.slack.com` (in `outgoingDomains`).

## Genehmigung

Quellcode: `src/shared/functions/approver/`

### Genehmigung einholen

`callback_id`: `shared_approver`

Allgemeiner Freigabe-Schritt. Postet `text` mit den Buttons **Freigeben** und **Ablehnen** in den Channel (mit `threadMessageLink` als Antwort im Thread dieser Nachricht, `reply_broadcast: true`) und bleibt offen (`completed: false`), bis jemand entscheidet. Danach wird die Nachricht ohne Buttons neu aufgebaut, mit Entscheidung, Person, Uhrzeit und Datum (Europe/Berlin) als Context-Block, beginnend mit :white_check_mark: bzw. :x:.

- **Reihenfolge:** Bei jeder Entscheidung wird der Schritt **zuerst** abgeschlossen (`completeSuccess` bzw. `completeError`). Slack akzeptiert nur das erste Abschließen einer Execution, dieser Aufruf entscheidet also zwischen gleichzeitigen Klicks. Erst danach folgen DM und `chat.update`. Wer zu spät ist, bekommt "Über diese Anfrage wurde bereits von jemand anderem entschieden": beim Freigeben per `chat.postEphemeral`, beim Ablehnen als Fehler im Grund-Popup (`response_action: "errors"`). Weitere Aktionen gibt es dann nicht.
- **Freigeben:** `completeSuccess` mit `approver`, der Freigabe-Nachricht und `interactivity` des Klicks, dann Nachricht aktualisieren. Ausgaben gibt es nur bei einer Freigabe, eine Ablehnung bricht den Workflow ab.
- **Link:** Direkt nach dem Posten holt der Schritt den Link per `chat.getPermalink` und legt ihn per `chat.update` als `value` in den Freigeben-Button. So schließt der Klick den Schritt ohne weiteren API-Aufruf ab, denn das weitergegebene `interactivity` ist nur wenige Sekunden gültig. Liefert Slack keinen Link, bleibt die Ausgabe leer.
- **Ablehnen:** Popup mit optionalem Grund. Nach dem Absenden `completeError` mit "Anfrage abgelehnt von <@…>. Grund: …", das bricht den Workflow ab. Dann bekommt `requester` (falls gesetzt) eine DM mit Ablehnung und Grund, darunter der Originaltext klein als Context-Block. Weil Context-Blöcke kein Rich Text annehmen, wird `text` dafür in mrkdwn umgewandelt (`richTextToMrkdwn`, max. 3000 Zeichen). Schlägt die DM fehl, postet der Bot einen Hinweis in den Thread der Anfrage (bzw. in den Thread von `threadMessageLink`) mit `reply_broadcast: true`, damit er auch im Channel erscheint ("bitte persönlich informieren"). Zuletzt wird die Nachricht aktualisiert.
- Schließen des Grund-Popups lässt die Buttons stehen.
- **Text:** Der Workflow Builder liefert `text` als Block vom Typ `expanded_rich_text`, den `chat.postMessage` ablehnt (`invalid_blocks`). Er wird deshalb als `rich_text` gepostet. In eingefügten Variablen werden `<@U…>`, `<#C…>` und `` `Code` `` in echte Erwähnungen bzw. Code-Formatierung umgewandelt, anderes mrkdwn bleibt als Text stehen.
- Schlägt das Posten der Anfrage fehl, endet der Schritt mit der Fehlermeldung statt mit `event_dispatch_failed`.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `approverChannel` **\*** | `slack#/types/channel_id` | Channel für die Anfrage |
| `text` **\*** | `slack#/types/expanded_rich_text` | Text der Anfrage. Kommt zur Laufzeit als Array mit einem `expanded_rich_text`-Block an, siehe **Text** oben |
| `threadMessageLink` | `string` | Link zu einer Nachricht im Freigabe-Channel. Die Anfrage wird als Thread-Antwort darunter gepostet und auch an den Channel gesendet. Gedacht für Dateien aus Formularen: Die kann der Bot nicht lesen, ein vorheriger „Nachricht senden“-Schritt aber posten. Ein Link statt Zeitstempel, weil der Workflow Builder den Zeitstempel nur auf Sekunden gerundet herausgibt (passt zu keiner Nachricht, Slack würde dann stillschweigend in den Channel posten). Ist der Wert kein Nachrichtenlink oder liegt die Nachricht in einem anderen Channel, bricht der Schritt mit Fehler ab |
| `requester` | `slack#/types/user_id` | Bekommt bei Ablehnung eine DM |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `approver` | `slack#/types/user_id` | Freigegeben von |
| `approvalMessage` | `slack#/types/message_context` | Freigabe-Nachricht, z. B. für die Nachricht eines Listenelements oder um im Thread zu antworten |
| `approvalMessageLink` | `string` | Link zur Freigabe-Nachricht, leer wenn Slack ihn nicht liefert |
| `approvalMessageTs` | `string` | Zeitstempel der Freigabe-Nachricht |
| `interactivity` | `slack#/types/interactivity` | Klick auf **Freigeben**. Damit kann der nächste Schritt ein Popup für die freigebende Person öffnen |

Keine Umgebungsvariablen. Bot-Scopes: `chat:write`.

## Stammdaten

Quellcode: `src/masterdata/`, Zugriff auf die Stammdaten über `src/shared/masterdata/`. Die Stammdaten liegen in einem Google Sheet mit den Tabellenblättern **Allg Daten** (Mitgliedsdaten, eine Zeile pro Mitglied, inkl. Slack-ID) und **SEPA Daten** (Bankdaten, Zeilen parallel zu "Allg Daten"). Das Backend ist hinter dem Interface `MasterdataService` gekapselt; ein Wechsel weg von Google Sheets betrifft nur `src/shared/masterdata/service.ts`.

Hat ein Mitglied nach einem Wiedereintritt mehrere Zeilen mit derselben Slack-ID, verwenden alle Schritte die aktive Zeile (ohne aktive die unterste).

Umgebungsvariablen für alle Schritte: `GOOGLE_SERVICE_ACC_EMAIL`, `GOOGLE_SERVICE_ACC_PRIVATE_KEY`, `SPREADSHEET_ID_MASTERDATA`. Der Service Account braucht Bearbeitungsrechte auf das Sheet.

**Schreiben ins Sheet** (`src/shared/google_sheets.ts`): Werte werden mit `RAW` geschrieben, Sheets interpretiert also nichts. Eine Eingabe wie `=IMPORTRANGE(…)` landet als Text in der Zelle, `+49…` und `0621…` bleiben unverändert, ein `'` zum Escapen ist nicht nötig. Welcher Typ in der Zelle landet, bestimmt der Code: Spalten und Formate aller Tabellenblätter: [Aufbau der Google Sheets](./sheets).

- Text → Text, auch PLZ, Hausnummer und Telefonnummer
- Zahl → Zahl, z. B. Stunden
- Datum → echtes Datum (Seriennummer). Datumsangaben werden vorher geprüft (`TT.MM.JJJJ` oder `JJJJ-MM-TT`), ein ungültiges Datum bricht den Schritt ab, bevor etwas geschrieben wird. Die Zielspalten müssen als Datum `TT.MM.JJJJ` formatiert sein, sonst zeigt die Zelle die Seriennummer an, und die Schritte lesen Datumsangaben in diesem Format zurück.

### Mitglied prüfen

`callback_id`: `masterdata_verify_member`

Gedacht als erster Schritt in Workflows, die ein registriertes Mitglied brauchen (z. B. Arbeitsstunden). Sucht das Mitglied über die Slack-ID in "Allg Daten":

1. Gefunden und nicht ausgetreten: Ausgaben setzen, fertig.
2. Nicht gefunden oder ausgetreten (evtl. mit neuer Zeile wieder eingetreten): E-Mail aus dem Slack-Profil (`users.info`) holen und in "Allg Daten" suchen, ohne Groß-/Kleinschreibung und Leerzeichen am Rand. Verknüpft wird nur, wenn das Mitglied **noch keine Slack-ID** hat und **nicht ausgetreten** ist (kein Austrittsdatum oder eins ab heute). Ist das Austrittsdatum nicht lesbar (z. B. eine Zahl, weil der Spalte das Datumsformat fehlt), endet die Function mit einem Fehler, der das Mitglied nennt. Haben mehrere aktive Mitglieder dieselbe E-Mail, wird niemand verknüpft. Bei einem Treffer wird die Slack-ID gespeichert und `adminChannel` bekommt "Neuer User automatisch registriert: …". Schlägt diese Meldung fehl (z. B. privater Channel ohne Bot), läuft der Workflow trotzdem weiter.
3. Nichts verknüpft, aber in Schritt 1 ein ausgetretenes Mitglied gefunden: Der Workflow läuft mit dessen Daten weiter, Ausgetretene werden nicht abgewiesen.
4. Sonst: DM an den User, dass er sich zum Registrieren an den Vorstand wenden soll, und die Function endet mit Fehler.

Das ist die Absicherung zur automatischen Registrierung bei `team_join` im Legacy-Bot, die weiterhin aktiv ist.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` **\*** | `slack#/types/user_id` | User, der geprüft wird, i. d. R. die Person, die den Workflow gestartet hat |
| `adminChannel` **\*** | `slack#/types/channel_id` | Channel für die Meldung über eine automatische Registrierung |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `memberId` | `number` | ID des Mitglieds (= Zeile in "Allg Daten" ohne Kopfzeile) |
| `firstname` | `string` | Vorname laut Stammdaten |
| `lastname` | `string` | Nachname laut Stammdaten |

Bot-Scopes: `users:read`, `users:read.email`, `chat:write`.

### Austrittsdatum setzen

`callback_id`: `masterdata_set_leave_date`

Schreibt das Austrittsdatum als Datum in die Zeile des Mitglieds in "Allg Daten".

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `leaveUser` **\*** | `slack#/types/user_id` | Austretendes Mitglied |
| `leaveDate` **\*** | `slack#/types/date` | Austrittsdatum |

Keine Ausgaben.

### Stammdaten ändern

`callback_id`: `masterdata_change_popup`

Öffnet sofort ein Modal mit "Lädt..."-Platzhaltern (der Interactivity-Pointer ist nur wenige Sekunden gültig), liest dann die Daten des Mitglieds über die Slack-ID und setzt sie per `views.update` als Platzhalter. Ist das Mitglied nicht registriert, zeigt das Modal einen Hinweis und die Function endet mit Fehler. Schließen des Modals beendet sie mit "Stammdaten ändern abgebrochen".

Die Function bleibt offen (`completed: false`), bis das Modal abgeschickt wird. Beim Absenden wird validiert:

- Telefonnummer gegen `^(\++|0)\d*$`
- mindestens ein Feld weicht vom gespeicherten Wert ab

Leere Felder und unveränderte Werte werden nicht ausgegeben. Die Function speichert nichts und postet nichts, das übernehmen [Genehmigung einholen](#genehmigung-einholen) und [Stammdatenänderungen speichern](#stammdatenanderungen-speichern).

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `interactivity` **\*** | `slack#/types/interactivity` | Interaktion, die den Workflow gestartet hat |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `slackId` | `slack#/types/user_id` | Mitglied, das die Änderung angefragt hat |
| `firstname`, `lastname`, `email`, `phone`, `street`, `houseNumber`, `city`, `zip` | `string` | Neuer Wert, nur gesetzt wenn das Feld geändert wurde |
| `userNotificationText` | `string` | Bestätigung für das Mitglied, mit Liste `Feld: alt ➡️ neu` |
| `approverNotificationText` | `string` | Text für die Freigabe, mit derselben Liste |

Die Felder sind in `src/shared/masterdata/schema.ts` definiert und werden von beiden Stammdaten-Schritten verwendet. Sie sind bewusst einzelne Parameter statt eines Objekts: Inputs vom Typ `object` kann der Workflow Builder nicht befüllen.

### Stammdatenänderungen speichern

`callback_id`: `masterdata_apply_changes`

Schreibt jedes nicht leere Feld in die Zeile des Mitglieds in "Allg Daten". `slackId` dient nur zum Finden der Zeile und wird nicht geschrieben. Alle Felder werden als Text geschrieben (siehe **Schreiben ins Sheet** oben). Ist das Mitglied nicht in den Stammdaten, endet die Function mit Fehler.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `slackId` **\*** | `slack#/types/user_id` | Ausgabe `slackId` von **Stammdaten ändern** |
| `firstname`, `lastname`, `email`, `phone`, `street`, `houseNumber`, `city`, `zip` | `string` | Gleichnamige Ausgaben von **Stammdaten ändern**. Leer = unverändert |

Keine Ausgaben.

### Neues Mitglied speichern

`callback_id`: `masterdata_save_new_member`

Nachfolger des Schritts `saveNewMember` im Legacy-Bot, mit identischen Ein- und Ausgaben (Namen, Titel, Typen, Pflichtfelder). Alle Eingaben sind `string`, weil sie direkt aus Webhook-Variablen kommen. Die Datumsfelder (`joinedDate`, `birthday`, `signingDate`) werden als echtes Datum geschrieben und müssen `TT.MM.JJJJ` oder `JJJJ-MM-TT` sein, alles andere als Text.

Ablauf:

1. `saveNewMember`: Die neue Zeile ist die Anzahl belegter Zellen in der ID-Spalte von "Allg Daten" + 1. Alle Felder werden einzeln in "Allg Daten" bzw. "SEPA Daten" geschrieben, erst nachdem alle Datumsfelder geprüft sind. Telefonnummer ohne Leerzeichen. Ist `accountOwner` gleich dem eigenen Namen, wird er geleert. Danach liest die Function die Formelfelder aus "SEPA Daten" zurück.
2. Erst nach erfolgreichem Speichern: vCard (`Vorname Nachname.vcf`) per `files.getUploadURLExternal` → Upload → `files.completeUploadExternal` in `adminChannel`. Der Link entsteht über `files.info` (`shares.public` oder `shares.private`) und `chat.getPermalink`. Meldet Slack den Share noch nicht, bleibt der Link leer.
3. Fehlen Mandatsreferenz oder Beträge, endet die Function mit Fehler. Das Mitglied ist dann bereits gespeichert.

Unterschiede zum Legacy-Schritt: Die Kontaktkarte wird erst nach dem Speichern gepostet (vorher parallel), der Link funktioniert auch in öffentlichen Channels, und die Fehlermeldungen sind auf Deutsch.

| Eingabe | Typ | Titel |
| --- | --- | --- |
| `joinedDate` **\*** | `string` | Beitrittsdatum |
| `firstname` **\*** | `string` | Vorname |
| `lastname` **\*** | `string` | Nachname |
| `email` **\*** | `string` | E-Mail |
| `phone` **\*** | `string` | Telefonnummer |
| `birthday` **\*** | `string` | Geburtstag |
| `street` **\*** | `string` | Straße |
| `houseNumber` **\*** | `string` | Hausnummer |
| `zip` **\*** | `string` | Postleitzahl |
| `city` **\*** | `string` | Wohnort |
| `sex` **\*** | `string` | Geschlecht |
| `membershipType` **\*** | `string` | Art der Mitgliedschaft |
| `IBAN` **\*** | `string` | IBAN (Format prüft das DocuSeal-Formular) |
| `BIC` **\*** | `string` | BIC |
| `accountOwner` **\*** | `string` | Kontoinhaber |
| `signingDate` **\*** | `string` | Datum der Unterschrift |
| `adminChannel` **\*** | `slack#/types/channel_id` | Admin Channel |

| Ausgabe | Typ | Titel |
| --- | --- | --- |
| `mandateReference` | `string` | Mandatsreferenz (Formel in "SEPA Daten") |
| `contactCardMessageLink` | `string` | Link zur Kontaktnachricht, ggf. leer |
| `initialAmount` | `string` | Erstmaliger Einzugsbetrag, exkl. Aufnahmegebühr (Formel) |
| `recurringAmount` | `string` | Wiederkehrender Betrag, halbjährlich (Formel) |

Bot-Scopes: `files:read`, `files:write`, `chat:write`. Upload-URLs liegen auf `files.slack.com` (in `outgoingDomains`).

### Kontodaten-Änderung anfragen

`callback_id`: `masterdata_request_bank_change`

Öffnet sofort ein Lade-Modal (der Interactivity-Pointer ist nur wenige Sekunden gültig), liest dann die E-Mail des Mitglieds aus den Stammdaten und zeigt das Formular mit Datumsauswahl. Die E-Mail wird nur angezeigt und in `private_metadata` mitgeführt. Fehlt sie oder sind die Stammdaten nicht erreichbar, zeigt das Modal einen Hinweis und die Function endet mit Fehler. Das Datum darf nicht in der Vergangenheit liegen.

Bewusst von **Kontodaten-Formular senden** getrennt, damit der Aufruf des Signatur-Service nicht an die 3 Sekunden gebunden ist, die Slack für die Antwort auf ein Modal erlaubt.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `interactivity` **\*** | `slack#/types/interactivity` | Interaktion, die den Workflow gestartet hat |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` | `slack#/types/user_id` | Mitglied |
| `changeDate` | `slack#/types/date` | Ab wann die neuen Kontodaten gelten |
| `email` | `string` | E-Mail laut Stammdaten |

### Kontodaten-Formular senden

`callback_id`: `masterdata_send_bank_change_form`

Liest die E-Mail erneut aus den Stammdaten (nie aus einem Input) und erstellt in DocuSeal eine Submission der Vorlage "Kontodaten ändern" mit E-Mail-Versand. In den Submitter-Metadaten stehen `slackId` und `changeDate` - DocuSeal gibt sie im Webhook "form completed" unverändert zurück, darüber ordnet der Legacy-Bot das unterschriebene Formular dem Mitglied zu. Bei Fehlern bekommt das Mitglied zusätzlich eine DM.

Die Vorlage braucht die Rolle `Mitglied` und die Felder `accountOwner`, `IBAN`, `BIC`, `signingDate` (siehe `src/signatures/bank_change_form.ts`).

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` **\*** | `slack#/types/user_id` | Ausgabe *Mitglied* des vorherigen Schritts |
| `changeDate` **\*** | `slack#/types/date` | Ausgabe *Änderungsdatum* des vorherigen Schritts |
| `templateId` **\*** | `string` | ID der Vorlage "Kontodaten ändern" in DocuSeal |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `submissionId` | `string` | ID der Submission |
| `email` | `string` | Adresse, an die das Formular ging |

Zusätzliche Umgebungsvariablen: `DOCUSEAL_API_KEY`, optional `DOCUSEAL_API_URL`.

### Kontodaten speichern

`callback_id`: `masterdata_save_bank_details`

Normalisiert und prüft IBAN (Format und Prüfziffer nach ISO 13616) und BIC und schreibt sie zusammen mit Kontoinhaber:in und Unterschriftsdatum in "SEPA Daten". Ein leeres Unterschriftsdatum lässt den gespeicherten Wert unverändert.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` **\*** | `slack#/types/user_id` | Mitglied |
| `IBAN` **\*** | `string` | IBAN, Leerzeichen und Kleinbuchstaben erlaubt |
| `BIC` **\*** | `string` | BIC |
| `accountOwner` | `string` | Kontoinhaber:in, nur wenn abweichend |
| `signingDate` | `string` | Unterschriftsdatum als `JJJJ-MM-TT` (Text, weil Webhook-Variablen im Workflow Builder nur Text sind) |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `firstname` | `string` | Vorname laut Stammdaten |
| `lastname` | `string` | Nachname laut Stammdaten |

## Arbeitsstunden

Quellcode: `src/work_hours/`, Zugriff auf das Sheet über `src/work_hours/lib/work_hours_sheet.ts`. Die Arbeitsstunden liegen im Stammdaten-Sheet (gleiche Umgebungsvariablen wie [Stammdaten](#stammdaten)), pro Jahr in zwei Tabellenblättern:

| Tabellenblatt | Bis 2026 | Ab 2027 |
| --- | --- | --- |
| `Arbeitseinsätze <Jahr>` | Datum, Name, Tätigkeit, Stunden | Datum, **ID**, Name, Tätigkeit, Stunden |
| `Summe Stunden <Jahr>` | Name, Zu leisten, Geleistet, Differenz, … | **ID**, Name, Zu leisten, Geleistet, Differenz, … |

Bis 2026 werden die Zeilen eines Mitglieds über den Namen ("Vorname Nachname") gefunden, ab 2027 über die ID. Der Name in den 2027er-Blättern dient nur der Übersicht, eine Namensänderung verliert also keine Stunden mehr. In "Summe Stunden" wird die Zeile über die erste Spalte gesucht, nicht über ihre Position.

**Neues Jahr:** Fehlen die Blätter eines Jahres, werden sie aus dem Vorjahr kopiert: in "Arbeitseinsätze" werden alle Zeilen unter der Kopfzeile geleert, in "Summe Stunden" wird das Jahr in die Zelle rechts neben "Jahr" (Zeile 1) geschrieben. Die Kopie bekommt erst ihren endgültigen Namen, wenn sie fertig ist. Legen zwei Läufe gleichzeitig dasselbe Jahr an, löscht der langsamere seine Kopie wieder. Ausnahme: **2027** wird nie kopiert, weil sich der Aufbau ändert. Die beiden 2027er-Blätter müssen von Hand angelegt werden, sonst schlagen Speichern und Anzeigen für 2027 fehl.

Spalten und Formate beider Blätter: [Aufbau der Google Sheets](./sheets#arbeitseinsaetze).

### Arbeitsstunden erfassen

`callback_id`: `work_hours_record_popup`

Öffnet ein Modal mit Tätigkeit (max. 200 Zeichen), Datum (vorbelegt mit heute, Europe/Berlin) und Stunden. Die Function bleibt offen (`completed: false`), bis das Modal abgeschickt wird. Beim Absenden wird im Modal geprüft:

- Tätigkeit nicht leer
- Datum nicht in der Zukunft und höchstens 3 Monate zurück (gleicher Tag drei Monate früher, bei kürzeren Monaten der Monatsletzte)
- Stunden eine Zahl größer 0, `1,5` und `1.5` sind erlaubt

Die Function speichert nichts, das übernehmen [Genehmigung einholen](#genehmigung-einholen) und [Arbeitsstunden speichern](#arbeitsstunden-speichern). Schließen des Modals beendet sie mit "Arbeitsstunden erfassen abgebrochen".

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `interactivity` **\*** | `slack#/types/interactivity` | Interaktion, die den Workflow gestartet hat |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` | `slack#/types/user_id` | Wer die Stunden erfasst hat |
| `date` | `slack#/types/date` | Datum des Arbeitseinsatzes |
| `hours` | `number` | Stunden |
| `description` | `string` | Tätigkeit, ohne Leerzeichen am Rand |

### Arbeitsstunden speichern

`callback_id`: `work_hours_save`

Hängt eine Zeile an `Arbeitseinsätze <Jahr des Datums>` an und legt die Blätter des Jahres bei Bedarf an (siehe oben). Datum als Datum, Stunden als Zahl, Tätigkeit als Text. Endet mit Fehler, wenn das Mitglied nicht registriert ist oder die Stunden nicht größer 0 sind.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` **\*** | `slack#/types/user_id` | Mitglied |
| `date` **\*** | `slack#/types/date` | Datum des Arbeitseinsatzes |
| `hours` **\*** | `number` | Stunden |
| `description` **\*** | `string` | Tätigkeit |

Keine Ausgaben.

### Arbeitsstunden anzeigen

`callback_id`: `work_hours_show`

Schickt dem Mitglied eine DM: "Du hast &lt;Jahr&gt; bereits X Arbeitsstunden geleistet. Du musst noch Y Stunden leisten." Mit `details` folgen alle Einsätze des Jahres als Tabelle (Datum, Stunden, Tätigkeit). Eine Tabelle fasst höchstens 99 Einsätze, darüber steht ein Hinweis. Der Schritt verschickt die Nachricht selbst, weil sich ein Tabellen-Block nicht an "Nachricht senden" weitergeben lässt.

- Erlaubt sind die Jahre 2022 bis zum aktuellen Jahr. Nur für das aktuelle Jahr werden fehlende Blätter angelegt (z. B. beim ersten Abruf im Januar), für frühere Jahre ohne Blätter gibt es eine Fehlermeldung.
- Zeigt "Summe Stunden" bei Geleistet oder Differenz noch "Wird geladen...", liest der Schritt bis zu 5-mal im Abstand von 2 Sekunden neu und bricht dann mit "bitte in ein paar Minuten erneut versuchen" ab.
- Eine negative Differenz wird als 0 offene Stunden angezeigt.
- Bei jedem Fehler bekommt das Mitglied die Fehlermeldung als DM, und die Function endet mit Fehler.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `user` **\*** | `slack#/types/user_id` | Mitglied, bekommt die DM |
| `year` | `number` | Jahr, leer = aktuelles Jahr |
| `details` | `string` | Einsätze als Tabelle mitschicken. Gedacht für eine Checkbox aus einem Formular: angehakt kommt ihr Label an (z. B. "Details") und zeigt die Tabelle. Leer = nur die Summe |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `workedHours` | `number` | Geleistete Stunden |
| `remainingHours` | `number` | Offene Stunden, 0 wenn das Soll erfüllt ist |

Bot-Scopes: `chat:write`.

## Google Drive

Quellcode: `src/google_drive/`

### Datei zu Google Drive hochladen

`callback_id`: `google_drive_upload_file`

Lädt eine Slack-Datei oder eine öffentliche URL per Multipart-Upload in einen Drive-Ordner. Bei Slack-Dateien wird die Dateiendung des Originals an `fileName` angehängt, der MIME-Type kommt von Slack. Bei URLs wird der MIME-Type aus der Endung im Dateinamen geraten (`src/google_drive/lib/mime_types.ts`).

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `file` | `string` | ID einer in Slack hochgeladenen Datei (bewusst `string` statt `file_id`, weil der Workflow Builder `file_id`-Eingaben nicht anzeigt) |
| `fileURL` | `string` | Alternative zu `file`: öffentliche URL inkl. Dateiendung |
| `fileName` **\*** | `string` | Dateiname in Drive |
| `fileDate` | `slack#/types/date` | Wird als `YYYYMMDD ` vorangestellt |
| `driveFolderID` **\*** | `string` | ID des Zielordners |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `driveFileId` | `string` | ID der Datei in Drive |
| `driveFileURL` | `string` | `webViewLink` der Datei |

Slack-Dateien werden mit dem Token der Function heruntergeladen (`token` im Handler), ein eigener Bot-Token ist nicht nötig.

Umgebungsvariablen: `GOOGLE_SERVICE_ACC_EMAIL`, `GOOGLE_SERVICE_ACC_PRIVATE_KEY`. Bot-Scopes: `files:read`.

## Utility

Quellcode: `src/utility/`. Keine Umgebungsvariablen nötig.

### Datum formatieren

`callback_id`: `utility_format_date`

Ersetzt im Formatstring `YYYY`, `MM` und `DD` durch die Teile des Datums.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `date` **\*** | `slack#/types/date` | Datum (`YYYY-MM-DD`) |
| `format` **\*** | `string` | Formatstring, z. B. `DD.MM.YYYY` |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `formattedDate` | `string` | Formatiertes Datum |

### URL kodieren

`callback_id`: `utility_encode_url`

Kodiert die Eingabe mit [`encodeURIComponent`](https://developer.mozilla.org/de/docs/Web/JavaScript/Reference/Global_Objects/encodeURIComponent). Auch Zeichen mit Bedeutung in URLs (`: / ? & = #`) werden kodiert - gedacht für einzelne Werte, die in einen Link eingesetzt werden, nicht für komplette Links.

| Eingabe | Typ | Beschreibung |
| --- | --- | --- |
| `input` **\*** | `string` | Zu kodierende Zeichenkette |

| Ausgabe | Typ | Beschreibung |
| --- | --- | --- |
| `encodedString` | `string` | Kodierte Zeichenkette |

## Datastores

| Name | Primärschlüssel | Inhalt |
| --- | --- | --- |
| `CoachingContractPresets` | `user_id` | `firstName`, `lastName`, `street`, `cityPostalcode`, `coachEmail`, `updated_at` |

## Neue Function hinzufügen

1. Ordner `src/<domäne>/functions/<name>/` mit `definition.ts` und `mod.ts` anlegen.
2. Function in `manifest.ts` unter `functions` eintragen, ggf. neue `outgoingDomains` und `botScopes` ergänzen.
3. Neue Umgebungsvariablen in `.env.example` eintragen (siehe [Umgebungen & Secrets](./umgebungen)).
4. Deployen und ggf. [freigeben](./freigaben).
5. In dieser Referenz und in der [Anleitung](../anleitung/mitglieder) dokumentieren.
