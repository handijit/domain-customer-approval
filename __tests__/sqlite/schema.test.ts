import { DatabaseSync } from "node:sqlite";

import { columnsOf, SchemaTooNewError } from "@handijitcom/data";
import { migrateDataTables } from "@handijitcom/data/sqlite";
import { describe, expect, it } from "vitest";

import {
  CUSTOMER_APPROVAL_SCHEMA_STEPS,
  CUSTOMER_APPROVAL_SCHEMA_SQL,
  CUSTOMER_APPROVAL_SCHEMA_VERSION,
  CUSTOMER_APPROVAL_TABLES,
  customerApprovalSchemaVersion,
  migrateCustomerApprovalSchema,
} from "../../lib/sqlite";
import { id, openDb } from "../support/db";

describe("the module's tables", () => {
  it("the data contract's evidence migrates an empty database to the module's tables, once", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(customerApprovalSchemaVersion(db)).toBe(0);
    expect(migrateCustomerApprovalSchema(db)).toEqual({
      from: 0,
      to: CUSTOMER_APPROVAL_SCHEMA_VERSION,
    });
    expect(
      migrateCustomerApprovalSchema(db, { transaction: (work) => work() })
    ).toEqual({
      from: CUSTOMER_APPROVAL_SCHEMA_VERSION,
      to: CUSTOMER_APPROVAL_SCHEMA_VERSION,
    });
    expect(customerApprovalSchemaVersion(db)).toBe(1);
    expect(CUSTOMER_APPROVAL_SCHEMA_STEPS).toEqual([
      CUSTOMER_APPROVAL_SCHEMA_SQL,
    ]);
  });

  it("leaves a file with newer tables untouched", () => {
    const db = openDb();
    db.prepare("UPDATE customerapproval_schema SET version = 9").run();
    expect(() => migrateCustomerApprovalSchema(db)).toThrow(SchemaTooNewError);
  });

  it("matches the declarations, column for column, every table a ledger", () => {
    const db = openDb();
    for (const table of Object.values(CUSTOMER_APPROVAL_TABLES)) {
      expect(table.class).toBe("ledger");
      expect(table.syncable).toBe(true);
      const actual = (
        db.prepare(`PRAGMA table_info(${table.name})`).all() as {
          name: string;
        }[]
      )
        .map((column) => column.name)
        .sort();
      expect(actual, table.name).toEqual(Object.keys(columnsOf(table)).sort());
    }
  });

  it("holds the closed lists and the shape of each mode in CHECK constraints", () => {
    const db = openDb();
    const at = "2026-11-13T09:00:00.000Z";
    const insert = (columns: Record<string, string | number | null>) => {
      const all = {
        id: id(1),
        version: 1,
        created_at: at,
        updated_at: at,
        subject_type: "workorder.work_order",
        subject_id: id(2),
        mode: "codeless",
        channel: "phone",
        amount: 0,
        currency: "TRY",
        ...columns,
      };
      const names = Object.keys(all);
      db.prepare(
        `INSERT INTO customerapproval_request (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`
      ).run(...Object.values(all));
    };
    expect(() => insert({ channel: "fax" })).toThrow(/CHECK/);
    expect(() => insert({ mode: "code" })).toThrow(/CHECK/);
    expect(() => insert({ code_hash: "a".repeat(64) })).toThrow(/CHECK/);
    expect(() => insert({ party_type: "party.account" })).toThrow(/CHECK/);
    expect(() => insert({ amount: -1 })).toThrow(/CHECK/);
    // A phone recipient is kept in E.164 (data contract §6).
    for (const recipient of ["0532 123 45 67", "+90532x234567", "+0532"])
      expect(() => insert({ recipient })).toThrow(/CHECK/);
    insert({ recipient: "+905321234567" });
    expect(() =>
      db
        .prepare(
          `INSERT INTO customerapproval_result (id, version, created_at, updated_at, request_id, mode, code_verified, reply_channel, responded_at, approved_amount)
           VALUES (?, 1, ?, ?, ?, 'codeless', 0, 'phone', ?, 0)`
        )
        .run(id(3), at, at, id(1), at)
    ).toThrow(/CHECK/);
    expect(() =>
      db
        .prepare(
          `INSERT INTO customerapproval_result (id, version, created_at, updated_at, request_id, mode, code_verified, reply_channel, responded_at, approved_amount, responder_name)
           VALUES (?, 1, ?, ?, ?, 'codeless', 1, 'phone', ?, 0, 'A')`
        )
        .run(id(3), at, at, id(1), at)
    ).toThrow(/CHECK/);
    expect(() =>
      db
        .prepare(
          `INSERT INTO customerapproval_request_line (id, version, created_at, updated_at, request_id, position, line_type, line_id, label, amount)
           VALUES (?, 1, ?, ?, ?, 1, 'workorder.line', ?, 'x', 1)`
        )
        .run(id(4), at, at, id(99), id(5))
    ).toThrow(/FOREIGN KEY/);
  });
});
