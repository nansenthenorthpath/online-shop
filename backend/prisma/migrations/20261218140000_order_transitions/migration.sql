CREATE FUNCTION order_status_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.status::text, NEW.status::text) NOT IN (
    ('PENDING_PAYMENT', 'PAID'),
    ('PENDING_PAYMENT', 'CANCELLED'),
    ('PENDING_PAYMENT', 'EXPIRED'),
    ('EXPIRED', 'PAID'),
    ('PAID', 'SHIPPED'),
    ('PAID', 'CANCELLED'),
    ('PAID', 'REFUNDED'),
    ('SHIPPED', 'DELIVERED'),
    ('SHIPPED', 'REFUNDED'),
    ('DELIVERED', 'REFUNDED'),
    ('REFUNDED', 'PAID'),
    ('REFUNDED', 'SHIPPED'),
    ('REFUNDED', 'DELIVERED')
  ) THEN
    RAISE EXCEPTION 'order % cannot move from % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER orders_status_transition
  BEFORE UPDATE OF status ON orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION order_status_transition();
