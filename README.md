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

Prijava i registracija

Korisnik se registrira na jedan od dva načina:

- **Korisničko ime i lozinka** (`/register`): bez emaila. Lozinka se sprema kao
  argon2id hash (ugrađen u Node, `crypto.argon2`) s nasumičnom soli, u PHC
  formatu (`$argon2id$v=19$m=...,t=...,p=...$sol$hash`), pa se parametri mogu
  kasnije povećati bez diranja postojećih hasheva. Zaboravljenu lozinku nije
  moguće vratiti, pa stranica za registraciju preporučuje povezivanje Googlea.
- **Google**: prva prijava Google računom izrađuje novi račun s nasumičnim
  korisničkim imenom (`user` i 9 znamenki), a svaka sljedeća prijavljuje u isti
  račun.

Na profilu (`/profile`) korisnik vidi svoje načine prijave. Može povezati Google
račun (ako taj Google račun već nema vlastiti MealWise račun), postaviti ili
promijeniti lozinku te ukloniti jedno od toga dok ima drugo. Račun uvijek ima
barem jedan način prijave, što osigurava i `CHECK` u bazi. Promjena lozinke,
uklanjanje lozinke, odspajanje Googlea i brisanje računa traže trenutnu lozinku
(ako je korisnik ima). Za prvo postavljanje lozinke dovoljna je sesija. Promjena
lozinke odjavljuje sve ostale sesije. Brisanje računa briše korisnika i sve
njegove sesije.

Korisnik se prepoznaje po korisničkom imenu (bez obzira na velika i mala slova) ili
po Google `sub` identifikatoru. Email Google računa samo se prikazuje i osvježava
pri svakoj Google prijavi. Nije jedinstven i ne služi za prijavu.

Zaštita: prijava i registracija lozinkom primaju samo JSON s `Origin` jednakim
`APP_ORIGIN` (protiv login CSRF-a). Krivo korisničko ime i kriva lozinka daju
isti odgovor u istom vremenu. Ograničenja (u memoriji servera): 100 pokušaja
prijave po IP-u u 15 minuta, 10 krivih lozinki po korisničkom imenu u 15
minuta, 10 novih računa po IP-u na sat te 10 krivih lozinki po sesiji u 15
minuta za radnje na profilu.

Postavljanje Googlea

U Google Auth Platformu izradite OAuth klijent vrste **Web application**. Za
lokalni razvoj dodajte JavaScript origins `http://localhost` i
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

AI

`server/src/ai/llm.js` razgovara s jezičnim modelom preko OpenAI-kompatibilnog
API-ja (npr. LM Studio). Zahtjeve šalje samo server, pa API ključ nikad ne dolazi
do preglednika. U korijenski `.env` dodajte:

```dotenv
LLM_BASE_URL=https://my-llm.example.com/v1
LLM_API_KEY=vas-kljuc
LLM_MODEL=qwen/qwen4-35b-a3b
```

`npm run llm:hello` šalje modelu "Reci hello world" i ispisuje odgovor, pa se
tako provjeravaju server, ključ i model. `npm run llm:hello -- models` samo
ispisuje modele koje server nudi (moguće vrijednosti za `LLM_MODEL`). `chat({ messages, schema })` uz JSON
shemu traži od modela odgovor u JSON-u po toj shemi i vraća ga parsiranog.

Testovi

`npm test` pokreće sve testove (server i klijent). Serverski testovi su u
`server/test/*.test.js` (Node test runner), a klijentski uz kod koji testiraju,
npr. `client/src/components/UsernameEditor.test.jsx` (Vitest). Serverski testovi
koriste pravi Postgres u memoriji (PGlite), lažni Google i lažni jezični model, pa ne trebaju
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

Ručna provjera uz razvojnu bazu uključuje registraciju lozinkom i Googleom,
ponovnu prijavu na oba načina, odjavu, promjenu korisničkog imena (uz odbijanje
nevaljanog i zauzetog imena), povezivanje i odspajanje Googlea, postavljanje,
promjenu i uklanjanje lozinke te brisanje računa.
