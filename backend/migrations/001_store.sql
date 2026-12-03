CREATE TABLE markets (
    country text PRIMARY KEY,
    currency text NOT NULL,
    UNIQUE (country, currency)
);
CREATE TABLE books (
    id text PRIMARY KEY,
    author text NOT NULL,
    genre text NOT NULL,
    display_order integer NOT NULL
);
CREATE TABLE book_translations (
    book_id text REFERENCES books ON DELETE CASCADE,
    language text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    PRIMARY KEY (book_id, language)
);
CREATE TABLE offers (
    country text REFERENCES markets,
    book_id text REFERENCES books,
    cents integer NOT NULL CHECK (cents >= 0),
    stock integer NOT NULL CHECK (stock >= 0),
    PRIMARY KEY (country, book_id)
);
CREATE TABLE orders (
    id uuid PRIMARY KEY,
    attempt_key uuid NOT NULL UNIQUE,
    request_payload jsonb NOT NULL,
    country text NOT NULL,
    currency text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (country, currency) REFERENCES markets(country, currency)
);
CREATE TABLE order_items (
    order_id uuid REFERENCES orders,
    book_id text REFERENCES books,
    title text NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_cents integer NOT NULL CHECK (unit_cents >= 0),
    PRIMARY KEY (order_id, book_id)
);
