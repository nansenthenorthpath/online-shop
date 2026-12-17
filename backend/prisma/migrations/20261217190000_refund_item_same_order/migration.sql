CREATE FUNCTION refund_item_same_order() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM refunds r
    JOIN order_items i ON i.order_id = r.order_id
    WHERE r.id = NEW.refund_id AND i.id = NEW.order_item_id
  ) THEN
    RAISE EXCEPTION 'refund item % does not belong to the order of refund %', NEW.order_item_id, NEW.refund_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER refund_items_same_order
  BEFORE INSERT OR UPDATE OF refund_id, order_item_id ON refund_items
  FOR EACH ROW EXECUTE FUNCTION refund_item_same_order();
