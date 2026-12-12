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

U Google Auth Platformu izradite OAuth klijent vrste **Web application**.
Za lokalni razvoj dodajte JavaScript origins `http://localhost` i
`http://localhost:5173`. Koristi se Google Identity Services popup s JavaScript
callbackom. Konfiguracija zahtijeva Client ID.

U korijenski `.env` dodajte:

```dotenv
GOOGLE_CLIENT_ID=vas-client-id.apps.googleusercontent.com
APP_ORIGIN=http://localhost:5173
```

Nakon preuzimanja promjena pokrenite `npm install`.

Za objavljenu aplikaciju dodajte njezin HTTPS origin u Google klijent i postavite
isti origin u `APP_ORIGIN` na Renderu. `GOOGLE_CLIENT_ID` postavite na serveru.
Bez Google konfiguracije postojeća prijava lozinkom ostaje dostupna.

Novi Google korisnik bira korisničko ime. Postojeći račun s jednakim emailom
povezuje se nakon prijave lozinkom: na početnoj stranici korisnik potvrđuje
trenutačnu lozinku i odabire Google račun. Veza se sprema prema Google `sub`
identifikatoru. Nakon povezivanja dostupni su oba načina prijave i zajednička
MealWise sesija.

Provjere prije PR-a:

```bash
npm run format
npm run format:check
npm run lint
npm run build
npm run test:auth
```

Ručna provjera uz razvojnu bazu uključuje novu Google registraciju, ponovni
Google ulaz, odjavu, prijavu postojećom lozinkom te povezivanje Google računa
uz potvrdu lozinke. Potrebno je provjeriti i odbijanje zauzetog korisničkog
imena, pogrešne lozinke pri povezivanju i Google računa povezanog s drugim
korisnikom. Jedan MealWise račun može imati jedan povezani Google račun.
