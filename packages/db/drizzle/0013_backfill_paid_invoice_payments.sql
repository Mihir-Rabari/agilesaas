-- Invoices that reached `paid` before erp_invoice_payments existed have a ledger posting under
-- reference "<invoice id>:payment" but no payment row, so balances derived from the table show
-- them as fully outstanding. Insert one payment per such invoice for the full total, linked to
-- that ledger entry when it exists. Skips zero-total invoices (amount must be positive) and
-- invoices that already have a payment row, so a re-run inserts nothing.
INSERT INTO "erp_invoice_payments"
	("id", "organization_id", "invoice_id", "amount", "paid_at", "method", "ledger_entry_id")
SELECT
	gen_random_uuid()::text,
	i."organization_id",
	i."id",
	i."total",
	COALESCE(le."posted_at", i."issued_at", i."created_at"),
	'other',
	le."id"
FROM "erp_invoices" i
LEFT JOIN LATERAL (
	SELECT e."id", e."posted_at"
	FROM "ledger_entries" e
	WHERE e."organization_id" = i."organization_id"
		AND e."reference" = i."id" || ':payment'
		AND e."reversal_of" IS NULL
	ORDER BY e."posted_at", e."id"
	LIMIT 1
) le ON true
WHERE i."status" = 'paid'
	AND i."total" > 0
	AND NOT EXISTS (
		SELECT 1 FROM "erp_invoice_payments" p WHERE p."invoice_id" = i."id"
	);
