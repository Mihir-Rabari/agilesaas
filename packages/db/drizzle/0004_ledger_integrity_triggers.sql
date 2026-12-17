-- Ledger integrity enforced by the database, so direct SQL and other writers obey it too.
-- 1. Lines of one entry must balance (checked at commit).
-- 2. Ledger rows are append-only: no UPDATE, and DELETE only as a cascade from the parent row.
CREATE FUNCTION ledger_check_entry_balanced() RETURNS trigger AS $$
DECLARE
  total_debit numeric;
  total_credit numeric;
BEGIN
  SELECT sum(debit), sum(credit) INTO total_debit, total_credit
    FROM ledger_lines WHERE entry_id = NEW.entry_id;
  IF total_debit IS NOT NULL AND total_debit <> total_credit THEN
    RAISE EXCEPTION 'ledger entry % does not balance: debit %, credit %',
      NEW.entry_id, total_debit, total_credit USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ledger_lines_balanced
  AFTER INSERT ON ledger_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_check_entry_balanced();--> statement-breakpoint
CREATE FUNCTION ledger_block_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger rows are append-only, post a reversal instead' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE FUNCTION ledger_lines_block_delete() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM ledger_entries WHERE id = OLD.entry_id) THEN
    RAISE EXCEPTION 'ledger rows are append-only, post a reversal instead' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE FUNCTION ledger_entries_block_delete() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM organization WHERE id = OLD.organization_id) THEN
    RAISE EXCEPTION 'ledger rows are append-only, post a reversal instead' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER ledger_lines_no_update BEFORE UPDATE ON ledger_lines
  FOR EACH ROW EXECUTE FUNCTION ledger_block_update();--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_update BEFORE UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_block_update();--> statement-breakpoint
CREATE TRIGGER ledger_lines_no_delete BEFORE DELETE ON ledger_lines
  FOR EACH ROW EXECUTE FUNCTION ledger_lines_block_delete();--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_delete BEFORE DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_entries_block_delete();
