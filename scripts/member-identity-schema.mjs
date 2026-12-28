export async function ensureMemberIdentitySchema(sql){
 await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS identity_number VARCHAR(100) NOT NULL DEFAULT ''`;
}
