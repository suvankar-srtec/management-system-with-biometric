export async function ensureMemberFamilyIdentitySchema(sql){
 await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS mother_name VARCHAR(100) NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS father_name VARCHAR(100) NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS identity_type VARCHAR(60) NOT NULL DEFAULT ''`;
 await sql`CREATE TABLE IF NOT EXISTS gym_identity_types(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,admin_id INTEGER NOT NULL REFERENCES users(id),name VARCHAR(60) NOT NULL CHECK(length(trim(name))>0),created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
 await sql`CREATE UNIQUE INDEX IF NOT EXISTS gym_identity_types_name ON gym_identity_types(admin_id,lower(name))`;
}
