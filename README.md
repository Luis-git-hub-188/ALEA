# Geschenk-Manager

Persönlicher Planer für Personen, Geschenkideen, Aufgaben und die Geschenkhistorie. Die Oberfläche läuft als statisches Frontend, die Daten liegen in Supabase.

## Lokal starten

Voraussetzungen: Node.js 20 oder neuer und npm.

```bash
npm ci
copy .env.example .env.local
```

In `.env.local` die Projekt-URL und den Publishable Key aus dem Supabase-Dialog **Connect** eintragen. Danach:

```bash
npm run dev
```

Die Anwendung öffnet sich unter [http://localhost:5173/](http://localhost:5173/). Ohne diese beiden Werte zeigt die Anmeldung einen Einrichtungshinweis.

`npm run check` prüft die Datums- und Katalogregeln. `npm run preview` zeigt den gebauten Stand unter [http://localhost:4173/](http://localhost:4173/).

## Projektdateien und Build

Die CSS-Quellen liegen in `src/styles/app.css` und `src/styles/tokens.css`. Im Repository stehen der Quellcode, die Supabase-Dateien, die Konfiguration und die Lockdatei. `npm ci` erstellt `node_modules/` neu. `npm run build` erzeugt `dist/`. Beide Ordner sind in `.gitignore` eingetragen.

```bash
npm run build
```

Das Ergebnis liegt in `dist/`. Die Build-Dateien `dist/assets/app.css` und `dist/assets/app.js` werden ohne Minifizierung erzeugt. Die Supabase-Projekt-URL und der Publishable Key aus `.env.local` fließen beim Build ein. `base: './'` hält die Asset-Pfade relativ. Die Navigation nutzt Hash-Routen (`#/personen`, `#/ideen`, `#/geteilt/<token>`). Für die spätere Veröffentlichung auf GitHub Pages dient der Build als Ausgabe. Die veröffentlichte Seitenadresse muss dann in Supabase als Redirect-URL eingetragen sein.

## Datenbank

Die Migration liegt in `supabase/migrations/`. Sie legt Tabellen, RLS, den privaten Bucket `idea-images` und die Funktionen für Bilder und die Geschenkhistorie an.

Wenn die Supabase CLI im Terminal angemeldet ist und die Projekt-ID bekannt ist:

```bash
npx supabase login
npx supabase link --project-ref DEINE_PROJEKT_REF
npx supabase db push --dry-run --remote
npx supabase db push --remote
```

`DEINE_PROJEKT_REF` steht im Dashboard in der Adresse hinter `/project/`. Den dritten Befehl als Vorschau lesen, den vierten zum Einspielen ausführen. Falls das Datenbankpasswort abgefragt wird, gehört es in die Terminalabfrage und nicht in eine Datei.

Ein lokaler Stack ist mit Docker möglich:

```bash
npx supabase start
```

Die lokale API-URL und die Schlüssel zeigt `npx supabase status`.

## Auth und Bestätigungsmails

Die Anmeldung verwendet den PKCE-Flow. Bestätigungslinks werden vor dem Hash-Routing verarbeitet und auf die App-Basis zurückgeleitet.

Im Dashboard unter Authentication:

- Site URL für die lokale Entwicklung: `http://localhost:5173/`
- Redirect-URLs: `http://localhost:5173/**` und `https://<name>.github.io/<repo>/**`
- E-Mail-Bestätigung einschalten, wenn neue Konten den Link bestätigen sollen
- Passwort mindestens 8 Zeichen

Der mitgelieferte Supabase-Maildienst verschickt Bestätigungen nur an Adressen im Projektteam. Für andere Adressen einen eigenen SMTP-Dienst unter Authentication einrichten. Die deutsche Vorlage liegt in `supabase/templates/confirmation.html` und gilt für den lokalen Stack. Im gehosteten Projekt die Vorlage im Dashboard hinterlegen.

Lokal zeigt der Mailpit die Auth-Mails unter [http://127.0.0.1:54324](http://127.0.0.1:54324), sobald `npx supabase start` läuft. Auth-Mails und die Erinnerungen über Brevo sind zwei getrennte Versände.

## Edge Functions, Erinnerungen und Brevo

Funktionen:

- `share-resolve` und `share-image` lösen einen Freigabelink auf. Sie prüfen kein Benutzer-JWT, sondern den geheimen Token.
- `delete-account` löscht das Konto der angemeldeten Sitzung, inklusive Bilddateien.
- `send-reminders` verschickt fällige Erinnerungen. Der Aufruf braucht das Cron-Secret.

Secrets setzen, ohne sie ins Frontend zu legen:

```bash
npx supabase secrets set CRON_SECRET=ein-langer-zufallswert BREVO_API_KEY=... BREVO_SENDER_EMAIL=abgesendete@adresse.example
npx supabase functions deploy share-resolve --no-verify-jwt
npx supabase functions deploy share-image --no-verify-jwt
npx supabase functions deploy delete-account
npx supabase functions deploy send-reminders
```

Absendername ist „Geschenk-Manager“. Die bestätigte Absenderadresse muss bei Brevo freigeschaltet sein. Ohne `BREVO_API_KEY` und `BREVO_SENDER_EMAIL` beendet die Funktion den Lauf, ohne eine Mail zu reservieren.

Für den Cron-Job gehören Projekt-URL, Publishable Key und derselbe Zufallswert wie bei `CRON_SECRET` ins Vault. Die Brevo-Werte liest die Edge Function aus ihren Secrets.

```sql
select vault.create_secret('ein-langer-zufallswert', 'cron_secret');
select vault.create_secret('https://DEIN-PROJEKT.supabase.co', 'project_url');
select vault.create_secret('sb_publishable_...', 'publishable_key');
```

Den täglichen Aufruf danach mit `supabase/snippets/schedule_reminders.sql` im SQL-Editor anlegen. Der Job läuft um 05:15 UTC, also am selben Kalendertag in Europe/Berlin.

Erinnerungen sind im Konto standardmäßig aus. Sie gelten nur für bestätigte E-Mail-Adressen und nur an den hinterlegten Tagen: Geburtstage am 1. für den Folgemonat, Weihnachten am 1., 8., 15. und 22. Dezember. Ein Versand wird in `email_logs` reserviert, bevor Brevo aufgerufen wird. Dieselbe Mail wird dadurch nicht erneut ausgelöst. Der Free-Tarif von Brevo hat ein Tageskontingent; der Lauf stoppt bei Kontingentfehlern und legt für die übrigen Konten keine Reservierung an.

## Fachliche Eckpunkte

- Feste Anlässe sind Geburtstag und Weihnachten. Eigene Anlässe lassen sich nur löschen, wenn Einträge vorher umgehängt wurden.
- Ideen können bis zu drei JPEG-, PNG- oder WebP-Bilder mit höchstens 5 MB haben. Der Bucket erzwingt Typ und Größe.
- „Als verschenkt markieren“ erzeugt je Idee höchstens einen Historieneintrag. Der Button „Geschenk eintragen“ erfasst ein Geschenk ohne Idee.
- Freigabelinks gelten sieben Tage. Gespeichert wird nur der SHA-256-Hash eines 32-Byte-Tokens.
- Vorschläge kommen aus dem lokalen Katalog in `src/data/catalog-data.js`.
