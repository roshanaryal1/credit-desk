import { PGlite } from "@electric-sql/pglite";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

import { MIGRATIONS_FOLDER } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

it("upgrades the v1 journal without losing records or append-only protection", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "credit-migration-"));
  const client = new PGlite();
  try {
    const journal = JSON.parse(
      await readFile(
        path.join(MIGRATIONS_FOLDER, "meta/_journal.json"),
        "utf8",
      ),
    );
    const entries: { tag: string }[] = journal.entries;
    const cutover = 9;
    expect(entries.slice(cutover, cutover + 2).map(({ tag }) => tag)).toEqual([
      "0009_snapshot_write_cutover",
      "0010_append_only_decisions_and_truncate",
    ]);
    await mkdir(path.join(folder, "meta"));
    for (const entry of entries.slice(0, cutover + 2))
      await cp(
        path.join(MIGRATIONS_FOLDER, `${entry.tag}.sql`),
        path.join(folder, `${entry.tag}.sql`),
      );
    const db = drizzle({ client, schema });
    const migrateThrough = async (count: number) => {
      await writeFile(
        path.join(folder, "meta/_journal.json"),
        JSON.stringify({ ...journal, entries: entries.slice(0, count) }),
      );
      await migrate(db, { migrationsFolder: folder });
    };
    await migrateThrough(3);
    await db.insert(schema.auditEvents).values({
      id: "before-upgrade",
      actor: "test",
      action: "TEST",
      entityType: "test",
      entityId: "synthetic",
      payload: {},
    });
    // Run the append-only migration against a database already on the cutover.
    await migrateThrough(cutover + 1);
    await migrateThrough(cutover + 2);
    await db.insert(schema.users).values([
      {
        id: "legacy-admin",
        tenantId: "test",
        email: "admin@test.invalid",
        displayName: "Admin",
      },
      {
        id: "legacy-credit",
        tenantId: "test",
        email: "credit@test.invalid",
        displayName: "Credit",
      },
    ]);
    await db.insert(schema.userRoles).values([
      { userId: "legacy-admin", role: "ADMIN" },
      { userId: "legacy-admin", role: "ANALYST" },
      { userId: "legacy-admin", role: "CHECKER" },
      { userId: "legacy-admin", role: "AUDITOR" },
      { userId: "legacy-credit", role: "CHECKER" },
    ]);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const { rows } = await client.query<{ hash: string }>(
      "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id",
    );
    expect(rows.map(({ hash }) => hash)).toEqual(
      readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER }).map(
        ({ hash }) => hash,
      ),
    );
    expect(await db.select().from(schema.auditEvents)).toHaveLength(2);
    expect(await db.select().from(schema.userRoles)).toEqual(
      expect.arrayContaining([
        { userId: "legacy-admin", role: "ADMIN" },
        { userId: "legacy-admin", role: "AUDITOR" },
        { userId: "legacy-credit", role: "CHECKER" },
      ]),
    );
    expect(await db.select().from(schema.userRoles)).toHaveLength(3);
    expect(
      await db
        .select()
        .from(schema.auditEvents)
        .where(eq(schema.auditEvents.action, "USER_ACCESS_CONFLICT_REMOVED")),
    ).toMatchObject([
      {
        actor: "system:identity-migration",
        entityId: "legacy-admin",
        payload: { removedRoles: ["ANALYST", "CHECKER"] },
      },
    ]);
    expect(await db.select().from(schema.ingestionEvents)).toEqual([]);
    expect(await db.select().from(schema.ingestionSyncJobs)).toEqual([]);
    expect(await db.select().from(schema.creditCaseEvents)).toEqual([]);
    await expect(
      db
        .delete(schema.auditEvents)
        .where(eq(schema.auditEvents.id, "before-upgrade")),
    ).rejects.toThrow();
  } finally {
    await client.close();
    await rm(folder, { recursive: true, force: true });
  }
});
