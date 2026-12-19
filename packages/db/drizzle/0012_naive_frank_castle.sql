CREATE TABLE "erp_invoice_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"invoice_id" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid_at" timestamp DEFAULT now() NOT NULL,
	"method" text DEFAULT 'other' NOT NULL,
	"reference" text,
	"ledger_entry_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "erp_invoice_payments_amount_positive" CHECK ("erp_invoice_payments"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "erp_invoice_payments" ADD CONSTRAINT "erp_invoice_payments_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_invoice_payments" ADD CONSTRAINT "erp_invoice_payments_invoice_id_erp_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."erp_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_invoice_payments" ADD CONSTRAINT "erp_invoice_payments_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "erp_invoice_payments_invoice_idx" ON "erp_invoice_payments" USING btree ("organization_id","invoice_id");