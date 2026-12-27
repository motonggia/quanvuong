BEGIN;
CREATE TABLE IF NOT EXISTS qv_private.qv_products (
 sku text PRIMARY KEY CHECK(sku ~ '^QV[0-9]{2}$'), name text NOT NULL, unit text NOT NULL, price integer NOT NULL CHECK(price>0), active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS qv_private.qv_inventory (
 sku text PRIMARY KEY, name text NOT NULL, unit text NOT NULL, warehouse text NOT NULL CHECK(warehouse IN ('KHO_THANH_PHAM','KHO_NGUYEN_LIEU')),
 opening numeric(14,3), movement numeric(14,3) NOT NULL DEFAULT 0, snapshot_date date NOT NULL, updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(opening IS NULL OR opening>=0)
);
CREATE TABLE IF NOT EXISTS qv_private.qv_order_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false
);
INSERT INTO qv_private.qv_order_config(singleton,enabled) VALUES(true,false) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS qv_private.qv_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer text NOT NULL REFERENCES qv_private.accounts(username), request_id uuid NOT NULL, payload jsonb NOT NULL,
 ordered_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, order_date date NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
 receiving text NOT NULL CHECK(receiving IN ('Tại cửa hàng','Giao tận nơi')), total bigint NOT NULL DEFAULT 0 CHECK(total>=0), status text NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('CONFIRMED')),
 sheet_synced_at timestamptz, UNIQUE(customer,request_id)
);
CREATE INDEX IF NOT EXISTS qv_orders_customer_date ON qv_private.qv_orders(customer,order_date DESC,ordered_at DESC);
CREATE INDEX IF NOT EXISTS qv_orders_pending ON qv_private.qv_orders(ordered_at) WHERE sheet_synced_at IS NULL;
CREATE TABLE IF NOT EXISTS qv_private.qv_order_lines (
 order_id uuid NOT NULL REFERENCES qv_private.qv_orders(id), sku text NOT NULL REFERENCES qv_private.qv_products(sku),
 name text NOT NULL, unit text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 999), unit_price integer NOT NULL CHECK(unit_price>0),
 amount bigint GENERATED ALWAYS AS (quantity::bigint*unit_price) STORED, balance_after numeric(14,3),
 PRIMARY KEY(order_id,sku)
);
ALTER TABLE qv_private.qv_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE qv_private.qv_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE qv_private.qv_order_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE qv_private.qv_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE qv_private.qv_order_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON qv_private.qv_products,qv_private.qv_inventory,qv_private.qv_order_config,qv_private.qv_orders,qv_private.qv_order_lines FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION qv_private.qv_place_order(p_customer text,p_request uuid,p_lines jsonb,p_receiving text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 v_id uuid; v_existing qv_private.qv_orders%ROWTYPE; v_prod qv_private.qv_products%ROWTYPE; v_stock qv_private.qv_inventory%ROWTYPE;
 v_item jsonb; v_qty integer; v_total bigint:=0; v_payload jsonb; v_order qv_private.qv_orders%ROWTYPE;
BEGIN
 IF p_receiving IS NULL OR p_receiving NOT IN ('Tại cửa hàng','Giao tận nơi') OR p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 9 THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) x WHERE jsonb_typeof(x)<>'object' OR COALESCE(x->>'sku','') !~ '^QV[0-9]{2}$' OR jsonb_typeof(x->'quantity') IS DISTINCT FROM 'number' OR COALESCE(x->>'quantity','') !~ '^[1-9][0-9]{0,2}$') THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 IF (SELECT count(DISTINCT x->>'sku') FROM jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines) THEN RAISE EXCEPTION 'INVALID_ORDER'; END IF;
 SELECT jsonb_agg(jsonb_build_object('sku',x->>'sku','quantity',(x->>'quantity')::integer) ORDER BY x->>'sku') INTO v_payload FROM jsonb_array_elements(p_lines) x;
 v_payload:=jsonb_build_object('lines',v_payload,'receiving',p_receiving);
 PERFORM pg_advisory_xact_lock(815202605);
 PERFORM 1 FROM qv_private.accounts WHERE username=p_customer AND role='customer' AND active=1 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_FORBIDDEN'; END IF;
 SELECT * INTO v_existing FROM qv_private.qv_orders WHERE customer=p_customer AND request_id=p_request;
 IF FOUND THEN
  IF v_existing.payload<>v_payload THEN RAISE EXCEPTION 'REQUEST_CONFLICT'; END IF;
  RETURN jsonb_build_object('id',v_existing.id,'total',v_existing.total,'date',v_existing.order_date,'duplicate',true);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM qv_private.qv_order_config WHERE singleton AND enabled) THEN RAISE EXCEPTION 'ORDERS_DISABLED'; END IF;
 INSERT INTO qv_private.qv_orders(customer,request_id,payload,receiving) VALUES(p_customer,p_request,v_payload,p_receiving) RETURNING id INTO v_id;
 FOR v_item IN SELECT value FROM jsonb_array_elements(v_payload->'lines') LOOP
  v_qty:=(v_item->>'quantity')::integer;
  SELECT * INTO v_prod FROM qv_private.qv_products WHERE sku=v_item->>'sku' AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  UPDATE qv_private.qv_inventory SET movement=movement-v_qty,updated_at=CURRENT_TIMESTAMP WHERE sku=v_prod.sku RETURNING * INTO v_stock;
  IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_UNAVAILABLE'; END IF;
  INSERT INTO qv_private.qv_order_lines(order_id,sku,name,unit,quantity,unit_price,balance_after) VALUES(v_id,v_prod.sku,v_prod.name,v_prod.unit,v_qty,v_prod.price,v_stock.opening+v_stock.movement);
  v_total:=v_total+v_qty::bigint*v_prod.price;
 END LOOP;
 UPDATE qv_private.qv_orders SET total=v_total WHERE id=v_id RETURNING * INTO v_order;
 RETURN jsonb_build_object('id',v_order.id,'total',v_order.total,'date',v_order.order_date,'duplicate',false);
END;
$$;
REVOKE ALL ON FUNCTION qv_private.qv_place_order(text,uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
COMMIT;