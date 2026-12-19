export async function ensureOrganizationAccessSchema(sql){
 await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_access jsonb`;
}
