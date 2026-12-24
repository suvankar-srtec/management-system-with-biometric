export async function ensureBranchPhoneSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS account_branch_phone_claims(admin_id INTEGER NOT NULL,location_id INTEGER NOT NULL,phone TEXT NOT NULL,source_table TEXT NOT NULL,record_id INTEGER NOT NULL,PRIMARY KEY(admin_id,location_id,phone))`,
  sql`CREATE INDEX IF NOT EXISTS account_branch_phone_owner ON account_branch_phone_claims(source_table,record_id)`,
  sql`CREATE OR REPLACE FUNCTION enforce_branch_account_phone() RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
  DECLARE gym INTEGER;branch INTEGER;claimed INTEGER;normalized TEXT;
  BEGIN
   IF TG_OP='DELETE' THEN DELETE FROM account_branch_phone_claims WHERE source_table=TG_TABLE_NAME AND record_id=OLD.id;RETURN OLD;END IF;
   IF NEW.archived_at IS NOT NULL THEN DELETE FROM account_branch_phone_claims WHERE source_table=TG_TABLE_NAME AND record_id=NEW.id;RETURN NEW;END IF;
   IF TG_TABLE_NAME='members' THEN gym:=NEW.admin_id;branch:=NEW.location_id;
   ELSIF NEW.role IN ('manager','supervisor') THEN gym:=NEW.created_by;branch:=NEW.location_id;
   ELSIF NEW.role='admin' THEN gym:=NEW.id;SELECT id INTO branch FROM gym_locations WHERE admin_id=gym ORDER BY (lower(name)='default branch') DESC,id LIMIT 1;
   ELSE DELETE FROM account_branch_phone_claims WHERE source_table=TG_TABLE_NAME AND record_id=NEW.id;RETURN NEW;END IF;
   normalized:=CASE WHEN COALESCE(NEW.phone,'')='' THEN '' ELSE '+'||regexp_replace(NEW.phone,'[^0-9]','','g') END;
   IF gym IS NULL OR branch IS NULL OR normalized='' THEN DELETE FROM account_branch_phone_claims WHERE source_table=TG_TABLE_NAME AND record_id=NEW.id;RETURN NEW;END IF;
   IF TG_OP='UPDATE' AND OLD.archived_at IS NULL AND OLD.phone IS NOT DISTINCT FROM NEW.phone AND OLD.location_id IS NOT DISTINCT FROM NEW.location_id THEN
    IF TG_TABLE_NAME='members' THEN IF OLD.admin_id=NEW.admin_id THEN RETURN NEW;END IF;
    ELSIF OLD.role=NEW.role AND OLD.created_by IS NOT DISTINCT FROM NEW.created_by THEN RETURN NEW;END IF;
   END IF;
   DELETE FROM account_branch_phone_claims WHERE source_table=TG_TABLE_NAME AND record_id=NEW.id;
   INSERT INTO account_branch_phone_claims AS c(admin_id,location_id,phone,source_table,record_id) VALUES(gym,branch,normalized,TG_TABLE_NAME,NEW.id)
   ON CONFLICT(admin_id,location_id,phone) DO UPDATE SET record_id=c.record_id WHERE c.source_table=excluded.source_table AND c.record_id=excluded.record_id RETURNING record_id INTO claimed;
   IF claimed IS NULL OR EXISTS(SELECT 1 FROM members WHERE admin_id=gym AND location_id=branch AND phone=normalized AND archived_at IS NULL AND NOT(TG_TABLE_NAME='members' AND id=NEW.id))
   OR EXISTS(SELECT 1 FROM users WHERE phone=normalized AND archived_at IS NULL AND NOT(TG_TABLE_NAME='users' AND id=NEW.id) AND (created_by=gym AND location_id=branch AND role IN ('manager','supervisor') OR role='admin' AND id=gym AND branch=(SELECT id FROM gym_locations WHERE admin_id=gym ORDER BY (lower(name)='default branch') DESC,id LIMIT 1)))
   THEN RAISE EXCEPTION 'BRANCH_PHONE_IN_USE' USING ERRCODE='23505',CONSTRAINT='account_branch_phone';END IF;
   RETURN NEW;
  END $fn$`,
  sql`DROP TRIGGER IF EXISTS b_branch_phone ON users`,sql`DROP TRIGGER IF EXISTS b_branch_phone ON members`,
  sql`CREATE TRIGGER b_branch_phone BEFORE INSERT OR UPDATE OR DELETE ON users FOR EACH ROW EXECUTE FUNCTION enforce_branch_account_phone()`,
  sql`CREATE TRIGGER b_branch_phone BEFORE INSERT OR UPDATE OR DELETE ON members FOR EACH ROW EXECUTE FUNCTION enforce_branch_account_phone()`
 ]);
}
