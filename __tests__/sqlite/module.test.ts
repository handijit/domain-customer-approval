import { DatabaseSync } from "node:sqlite";

import {
  migrateDataTables,
  migrateModule,
  moduleSchemaVersion,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  CUSTOMER_APPROVAL_MODULE,
  CUSTOMER_APPROVAL_SCHEMA_VERSION,
  CUSTOMER_APPROVAL_TABLES,
} from "../../lib/sqlite";

describe("CUSTOMER_APPROVAL_MODULE", () => {
  test("should declare the module an engine's migration chain takes, frozen", () => {
    expect(CUSTOMER_APPROVAL_MODULE.name).toBe("customerapproval");
    expect(CUSTOMER_APPROVAL_MODULE.layer).toBe("domain");
    expect(CUSTOMER_APPROVAL_MODULE.after).toEqual([]);
    expect(CUSTOMER_APPROVAL_MODULE.tables).toEqual(
      Object.values(CUSTOMER_APPROVAL_TABLES)
    );
    expect(CUSTOMER_APPROVAL_MODULE.steps).toHaveLength(
      CUSTOMER_APPROVAL_SCHEMA_VERSION
    );
    expect(
      CUSTOMER_APPROVAL_MODULE.tables.every(
        (table) => table.prefix === "customerapproval_"
      )
    ).toBe(true);
    for (const part of [
      CUSTOMER_APPROVAL_MODULE,
      CUSTOMER_APPROVAL_MODULE.tables,
      CUSTOMER_APPROVAL_MODULE.after,
    ])
      expect(Object.isFrozen(part)).toBe(true);
  });

  test("should bring a new file to the package's version with its steps", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(
      migrateModule(db, {
        name: CUSTOMER_APPROVAL_MODULE.name,
        steps: CUSTOMER_APPROVAL_MODULE.steps,
      })
    ).toEqual({ from: 0, to: CUSTOMER_APPROVAL_SCHEMA_VERSION });
    expect(moduleSchemaVersion(db, "customerapproval")).toBe(
      CUSTOMER_APPROVAL_SCHEMA_VERSION
    );
    db.close();
  });
});
