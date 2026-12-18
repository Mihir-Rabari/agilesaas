ALTER TABLE "erp_invoices" ADD COLUMN "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "erp_invoices" ADD COLUMN "tax_total" numeric(14, 2) DEFAULT '0' NOT NULL;