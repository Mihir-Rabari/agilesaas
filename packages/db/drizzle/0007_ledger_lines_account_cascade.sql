ALTER TABLE "ledger_lines" DROP CONSTRAINT "ledger_lines_account_id_ledger_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "ledger_lines" ADD CONSTRAINT "ledger_lines_account_id_ledger_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE cascade ON UPDATE no action;