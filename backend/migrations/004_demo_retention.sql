ALTER TABLE cart_items ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE order_items DROP CONSTRAINT order_items_order_id_fkey,
    ADD FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
CREATE INDEX orders_retention ON orders(created_at);
CREATE INDEX cart_items_retention ON cart_items(updated_at);
