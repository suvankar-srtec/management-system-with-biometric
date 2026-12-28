export async function ensureMemberDetailKeysSchema(sql){
 await sql`CREATE TABLE IF NOT EXISTS gym_member_detail_keys(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,admin_id INTEGER NOT NULL REFERENCES users(id),name VARCHAR(80) NOT NULL CHECK(length(trim(name))>0),created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
 await sql`CREATE UNIQUE INDEX IF NOT EXISTS gym_member_detail_keys_name ON gym_member_detail_keys(admin_id,lower(name))`;
 await sql`INSERT INTO gym_member_detail_keys(admin_id,name) SELECT DISTINCT ON(m.admin_id,lower(trim(item->>'key'))) m.admin_id,trim(item->>'key') FROM members m CROSS JOIN LATERAL jsonb_array_elements(m.additional_info) item WHERE length(trim(item->>'key')) BETWEEN 1 AND 80 ON CONFLICT(admin_id,lower(name)) DO NOTHING`;
}
