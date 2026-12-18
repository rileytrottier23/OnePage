import { describe, it, expect, vi } from "vitest";
import { SCHEMA_UPDATES, applySchemaUpdates } from "./schemaUpdates";

describe("schema updates run before each deploy", () => {
  it("runs every statement once, in order", async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    await applySchemaUpdates(query);
    expect(query.mock.calls.map((c) => c[0])).toEqual(SCHEMA_UPDATES);
  });

  it("only adds things, and is safe to run again on every deploy", () => {
    for (const sql of SCHEMA_UPDATES) {
      expect(sql).toMatch(/IF NOT EXISTS/);
      expect(sql).not.toMatch(/\b(DROP|DELETE|TRUNCATE|RENAME)\b/i);
    }
  });

  it("adds the ai_usage table and the tasks.position column", () => {
    const all = SCHEMA_UPDATES.join("\n");
    expect(all).toContain('CREATE TABLE IF NOT EXISTS "ai_usage"');
    expect(all).toContain('ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "position" integer');
  });

  it("stops at the first failure so the deploy fails", async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error("boom"));
    await expect(applySchemaUpdates(query)).rejects.toThrow("boom");
    expect(query).toHaveBeenCalledTimes(1);
  });
});
