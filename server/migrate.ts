// Entry point for `npm run db:migrate`: applies SCHEMA_UPDATES, then exits.
import pg from "pg";
import { applySchemaUpdates } from "./schemaUpdates";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL must be set to run schema updates.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  // Fail fast (and stop the deploy) rather than queue live queries behind a lock.
  await client.query("SET lock_timeout = '5s'");
  await applySchemaUpdates((sql) => client.query(sql));
  console.log("Schema updates applied.");
} catch (error) {
  console.error("Schema updates failed:", error);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
