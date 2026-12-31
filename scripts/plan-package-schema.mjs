export async function ensurePlanPackageSchema(sql){
 await sql.transaction([
  sql`CREATE TABLE IF NOT EXISTS gym_plan_packages(id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,admin_id INTEGER NOT NULL REFERENCES users(id),name VARCHAR(60) NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 60),archived BOOLEAN NOT NULL DEFAULT FALSE,updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS gym_plan_packages_name ON gym_plan_packages(admin_id,lower(name))`,
  sql`INSERT INTO gym_plan_packages(admin_id,name) SELECT DISTINCT ON(admin_id,lower(btrim(category))) admin_id,btrim(category) FROM plans WHERE archived=FALSE AND length(btrim(category)) BETWEEN 1 AND 60 ORDER BY admin_id,lower(btrim(category)),id ON CONFLICT(admin_id,lower(name)) DO NOTHING`
 ]);
}
