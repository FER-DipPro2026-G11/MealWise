# MealWise

Sve naredbe pokretati iz root-a repozitorija.

Za pokrenuti prilikom developmenta:

- `npm run dev`

Za pokrenuti u produkciji:

- `npm run build`
- `npm run start`

Lint i formatiranje:

- `npm run lint`
- `npm run format`

Formatiranje bi se trebalo i automatski pokrenuti prilikom svakog commita.

Baza podataka

Cijela shema je u `server/src/db/schema.sql`, a početni podaci u
`server/src/db/seed.sql`. Migracija nema: nakon promjene tih datoteka pokrenite
`npm run db:reset`, koji briše sve podatke i ponovno stvara bazu iz njih.
Server pri pokretanju sam postavlja praznu bazu, a odbija se pokrenuti ako je
baza postavljena iz drugačijeg `schema.sql`/`seed.sql` (tada pokrenite
`npm run db:reset`). `npm run db:dump` i `npm run db:restore` spremaju i vraćaju
cijelu bazu.

Prijava putem Googlea

Google je jedini način prijave i registracije. U Google Auth Platformu izradite OAuth klijent vrste **Web application**.
Za lokalni razvoj dodajte JavaScript origins `http://localhost` i
`http://localhost:5173`. Koristi se Google Identity Services popup s JavaScript
callbackom. Konfiguracija zahtijeva Client ID.

U korijenski `.env` dodajte (obavezno, bez toga se server ne pokreće):

```dotenv
GOOGLE_CLIENT_ID=vas-client-id.apps.googleusercontent.com
APP_ORIGIN=http://localhost:5173
```

Nakon preuzimanja promjena pokrenite `npm install`.

Za objavljenu aplikaciju dodajte njezin HTTPS origin u Google klijent i postavite
isti origin u `APP_ORIGIN` na Renderu. `GOOGLE_CLIENT_ID` postavite na serveru.

Korisnik se prepoznaje prema Google `sub` identifikatoru. Prva i svaka sljedeća
prijava izgledaju jednako: novi korisnik automatski dobiva nasumično korisničko
ime (`user` i 9 znamenki), koje kasnije može promijeniti na početnoj stranici.
Pri svakoj prijavi email se osvježava prema Googleu. Email nije jedinstven i ne
služi za prijavu.

Provjere prije PR-a:

```bash
npm run format
npm run format:check
npm run lint
npm run build
npm run test:auth
```

Ručna provjera uz razvojnu bazu uključuje novu Google registraciju, ponovnu
Google prijavu, odjavu te promjenu korisničkog imena (uz odbijanje nevaljanog i
zauzetog imena).
