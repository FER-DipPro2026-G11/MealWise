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

Cijene

Server preuzima cijene s [api.cijene.dev](https://api.cijene.dev) (dnevna ZIP
arhiva s cjenicima trgovačkih lanaca) ako je `PRICE_UPDATES_ENABLED=true`.
Provjerava svakih 30 minuta postoji li novija arhiva i uvozi samo lance iz
`PRICE_CHAINS` i samo poslovnice u županijama iz `PRICE_REGIONS` (primjer je u
`.env.example`). Svaki lanac uvozi se u svojoj transakciji: ako uvoz jednog ne
uspije, ostaju njegove prethodne cijene, a sljedeća provjera ga pokušava ponovno.
Uvoz radi samo jedan server po bazi, pa `PRICE_UPDATES_ENABLED=true` postavite
samo na jednom (npr. na Renderu, a ne lokalno uz istu bazu).

- Proizvodi s istim barkodom (EAN) u više lanaca su jedan proizvod; podaci koji
  nekom lancu nedostaju (marka, količina, kategorija) uzimaju se iz drugih lanaca.
  Proizvodi koje neki lanac svrstava u neprehrambene se ne uvoze.
- Adrese poslovnica geokodiraju se preko OpenStreetMap Nominatima (najviše jedan
  upit u sekundi), pa prvi uvoz traje oko sat vremena. Lokacije se čuvaju u
  `store_locations` i ne geokodiraju se ponovno.
- `npm run db:dump` ne sprema retke tablica koje uvoz ponovno puni (`stores`,
  `products`, `prices`, `price_chain_imports`), ali sprema `store_locations`.
  `npm run db:reset` briše i lokacije, pa se nakon njega sve ponovno geokodira.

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

Testovi

`npm test` pokreće sve testove (server i klijent). Serverski testovi su u
`server/test/*.test.js` (Node test runner), a klijentski uz kod koji testiraju,
npr. `client/src/components/UsernameEditor.test.jsx` (Vitest). Serverski testovi
koriste pravi Postgres u memoriji (PGlite) i lažni Google, pa ne trebaju
`.env`, mrežu ni razvojnu bazu. Klijentski se izvršavaju u Nodeu sa simuliranom
stranicom (jsdom) i lažnim serverom (MSW), bez preglednika. Zajednička priprema
je u `server/test/helpers.js` i `client/src/test/`.

Provjere prije PR-a:

```bash
npm run format
npm run format:check
npm run lint
npm run build
npm test
```

Ručna provjera uz razvojnu bazu uključuje novu Google registraciju, ponovnu
Google prijavu, odjavu te promjenu korisničkog imena (uz odbijanje nevaljanog i
zauzetog imena).
