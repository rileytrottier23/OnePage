// Additive schema changes the live database needs, run by `npm run db:migrate`
// (Railway's pre-deploy command) before each deploy. Each statement must be
// safe to run again: if one fails, the deploy stops and the old version stays up.
// Keep these in step with shared/schema.ts.
export const SCHEMA_UPDATES: string[] = [
  `CREATE TABLE IF NOT EXISTS "ai_usage" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL,
  "day" text NOT NULL,
  "units" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "ai_usage_user_id_day_unique" UNIQUE("user_id","day"),
  CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id")
)`,
  `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "position" integer`,
];

export async function applySchemaUpdates(
  query: (sql: string) => Promise<unknown>,
): Promise<void> {
  for (const sql of SCHEMA_UPDATES) {
    await query(sql);
  }
}
