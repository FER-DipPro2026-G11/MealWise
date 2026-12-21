-- The whole database schema. There are no migrations: after changing this
-- file (or seed.sql), run `npm run db:reset` to recreate the database.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- A user signs in with their username and password, with Google, or with
-- either: at least one of them is always set.
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL, -- as typed; unique ignoring case (index below)
    -- argon2id in PHC format ($argon2id$v=19$m=..,t=..,p=..$salt$hash),
    -- with a random salt per password; NULL if the user has no password
    password_hash TEXT,
    google_sub TEXT UNIQUE, -- Google's id for the linked account; NULL if none
    -- Email of the linked Google account, updated on every Google sign-in;
    -- only shown, never used to sign in, not unique
    google_email TEXT,
    avatar BYTEA, -- 512x512 WebP with transparency, NULL if none
    CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL),
    CHECK ((google_sub IS NULL) = (google_email IS NULL))
);
CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- Prices from api.cijene.dev (see server/src/prices/), for the chains in
-- PRICE_CHAINS and the counties in PRICE_REGIONS. The price import rebuilds
-- all of these tables except store_locations; `npm run db:dump` skips their
-- rows, as the next import brings them back.

-- One row per imported chain. A chain is imported again when a newer archive
-- is published or PRICE_REGIONS changes.
CREATE TABLE price_chain_imports (
    chain TEXT PRIMARY KEY, -- folder name in the archive, e.g. 'konzum'
    archive_date DATE NOT NULL, -- the day the prices are for
    archive_updated TIMESTAMPTZ NOT NULL, -- when that archive was published
    regions TEXT[] NOT NULL, -- PRICE_REGIONS it was imported with
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Store addresses and where they are. Kept between imports (and dumped), so
-- each address is geocoded only once: Nominatim allows 1 request per second.
CREATE TABLE store_locations (
    id SERIAL PRIMARY KEY,
    address_key TEXT NOT NULL UNIQUE, -- 'address|city', lowercase, spaces collapsed
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    -- As a chain published it, else from the geocoder or from other stores in
    -- the same city; NULL if unknown
    zipcode TEXT,
    -- NULL if the address wasn't found (only its city, or nothing at all)
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    county TEXT, -- ISO 3166-2 code, e.g. 'HR-21' (Grad Zagreb); NULL if not found
    geocoded_at TIMESTAMPTZ, -- NULL until looked up
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

-- Stores of PRICE_CHAINS located in PRICE_REGIONS.
CREATE TABLE stores (
    id SERIAL PRIMARY KEY,
    chain TEXT NOT NULL,
    code TEXT NOT NULL, -- the chain's own store id
    type TEXT, -- as the chain names it, e.g. 'supermarket'; NULL if not given
    location_id INTEGER NOT NULL REFERENCES store_locations (id),
    UNIQUE (chain, code)
);

-- Products sold in those stores, except ones known not to be food or drink.
-- One row per product: the same barcode in several chains is one product.
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    -- GTIN-14 (EAN zero-padded to 14 digits) for barcodes that mean the same
    -- product in every chain; 'chain:product_id' for codes that only mean
    -- something within one chain (store-internal, invalid or missing)
    barcode TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    brand TEXT,
    unit TEXT, -- as a chain gives it, e.g. 'kg' or 'KOM'; not normalized
    quantity TEXT, -- as a chain gives it, e.g. '0,500 L'; not normalized
    category_known BOOLEAN NOT NULL, -- a chain's category says food/drink; FALSE = unclassified
    -- Name, brand and barcode for searching: lowercase, without diacritics
    -- (so "cokolada" finds "ČOKOLADA"); see searchText in prices/normalize.js
    search_text TEXT NOT NULL
);
CREATE INDEX products_search_text_trgm_idx
    ON products USING GIN (search_text gin_trgm_ops);

-- The import updates only prices that changed, so the table and its indexes
-- don't grow with every day's archive. Store first in the key: the import
-- writes store by store, which keeps the key's index compact.
CREATE TABLE prices (
    store_id INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    price_cents INTEGER NOT NULL CHECK (price_cents > 0), -- what a customer pays today, sales included
    unit_price_cents INTEGER CHECK (unit_price_cents > 0), -- per kg/l/piece as the chain states it
    PRIMARY KEY (store_id, product_id)
);

-- For a product's prices across stores, and deleting products. Small:
-- Postgres stores each product id once for all its rows.
CREATE INDEX prices_product_id_idx ON prices (product_id);

-- Each product's prices in each chain, summed up from prices when the chain
-- is imported: searching and sorting by price reads these instead of millions
-- of prices.
CREATE TABLE product_chain_prices (
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    chain TEXT NOT NULL,
    min_price_cents INTEGER NOT NULL, -- lowest and highest in the chain's stores
    max_price_cents INTEGER NOT NULL,
    store_count INTEGER NOT NULL, -- stores of the chain that sell it
    PRIMARY KEY (product_id, chain)
);


-- recipies

-- 1. Main recipes table
CREATE TABLE recipes (
    id INTEGER PRIMARY KEY,          
    name VARCHAR(255) NOT NULL,
    prep_minutes SMALLINT,           -- preparation time in minutes
    tags TEXT[] NOT NULL DEFAULT '{}',
    calories REAL,                   
    fat_pdv REAL,                    -- daily value percentage for fat
    sugar_pdv REAL,                  -- daily value percentage for sugar
    sodium_pdv REAL,                 -- daily value percentage for sodium
    protein_pdv REAL,                -- daily value percentage for protein
    sat_fat_pdv REAL,                -- daily value percentage for saturated fat
    carbs_pdv REAL                   -- daily value percentage for carbohydrates
);

-- 2. Preparation steps (one row per step)
CREATE TABLE recipe_steps (
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    step_number SMALLINT NOT NULL,
    instruction TEXT NOT NULL,
    PRIMARY KEY (recipe_id, step_number)
);

-- 3. Normalized list of ingredients (each ingredient is stored only once)
CREATE TABLE ingredients (
    id SERIAL PRIMARY KEY,           
    name VARCHAR(120) NOT NULL UNIQUE
);

-- 4. Recipe <-> ingredient relationship (the core of fridge-based search)
CREATE TABLE recipe_ingredients (
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    PRIMARY KEY (recipe_id, ingredient_id)
);

-- Index for faster searches: "Which recipes use this ingredient?"
CREATE INDEX idx_recipe_ingredients_ing ON recipe_ingredients(ingredient_id);

-- Index fro faster search on tags
CREATE INDEX idx_recipes_tags ON recipes USING GIN (tags);