-- Track cumulative receipts in decimal so fractional deliveries sum exactly.
-- Order quantities are still double precision; use their round-trip decimal value.
ALTER TABLE "PurchaseOrderLine"
  ADD COLUMN IF NOT EXISTS "receivedQty" NUMERIC NOT NULL DEFAULT 0;

-- Also support databases that already applied the proposed double-precision column.
ALTER TABLE "PurchaseOrderLine"
  ALTER COLUMN "receivedQty" TYPE NUMERIC USING "receivedQty"::text::numeric;

-- The old receipt path closed the entire PO. Backfill progress, not inventory.
UPDATE "PurchaseOrderLine" l
SET "receivedQty" = l.qty::text::numeric
FROM "PurchaseOrder" po
WHERE po.id = l."poId" AND po.status = 'RECEIVED'
  AND l.qty > 0 AND l.qty < 'Infinity'::double precision
  AND l."receivedQty" <> l.qty::text::numeric;

ALTER TABLE "PurchaseOrderLine"
  DROP CONSTRAINT IF EXISTS purchase_order_line_received_qty_bounds;
ALTER TABLE "PurchaseOrderLine"
  ADD CONSTRAINT purchase_order_line_received_qty_bounds CHECK (
    "receivedQty" >= 0 AND "receivedQty" < 'Infinity'::numeric AND
    "receivedQty" <= CASE WHEN qty > 0 AND qty < 'Infinity'::double precision
                          THEN qty::text::numeric ELSE 0 END
  );
