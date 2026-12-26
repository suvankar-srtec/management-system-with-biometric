export async function ensureBiometricRestoreSchema(sql){
 await sql`CREATE OR REPLACE FUNCTION biometric_restore_eligible(person_kind TEXT,person_id INTEGER) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $fn$
 SELECT CASE WHEN person_kind='member' THEN EXISTS(SELECT 1 FROM members WHERE id=person_id AND archived_at IS NULL AND status='Active' AND valid_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND valid_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date AND gym_subscription_active(admin_id) AND gym_account_enabled(admin_id))
 WHEN person_kind='staff' THEN EXISTS(SELECT 1 FROM users WHERE id=person_id AND archived_at IS NULL AND gym_account_enabled(id) AND gym_subscription_active(CASE WHEN role='admin' THEN id ELSE created_by END)) ELSE FALSE END
 $fn$`;
}
