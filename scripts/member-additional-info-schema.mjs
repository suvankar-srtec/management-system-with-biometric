export async function ensureMemberAdditionalInfoSchema(sql){
 await sql`ALTER TABLE members ADD COLUMN IF NOT EXISTS additional_info JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(additional_info)='array')`;
}
