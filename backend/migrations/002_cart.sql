CREATE TABLE cart_items (
    cart_id uuid NOT NULL,
    book_id text REFERENCES books,
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 999),
    PRIMARY KEY (cart_id, book_id)
);
