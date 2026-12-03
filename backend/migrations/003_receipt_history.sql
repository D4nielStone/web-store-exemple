CREATE INDEX orders_cart_history ON orders ((request_payload->>'cartId'), created_at DESC, id DESC);
