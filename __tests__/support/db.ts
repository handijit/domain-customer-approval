import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";

import type { CustomerApprovalServiceOptions } from "../../lib/sqlite";
import {
  createCustomerApprovalService,
  migrateCustomerApprovalSchema,
} from "../../lib/sqlite";
import { createEventLog, createFakeSender } from "../../lib/testing";
import type { FakeSender } from "../../lib/testing";

/** 13 November 2026, 12:00 in Istanbul. */
const NOW = Date.parse("2026-11-13T09:00:00.000Z");
const HOUR = 3_600_000;

/** A fresh database with data's tables and the module's (in memory unless a path is given). */
const openDb = (path = ":memory:"): DatabaseSync => {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  migrateDataTables(db);
  migrateCustomerApprovalSchema(db);
  return db;
};

/**
 * The service over a fresh database: its clock at `NOW`, one millisecond later at each read, a
 * user `u1` (`setActor` changes it), a fake outbound port and an event log.
 */
const openApprovals = (
  options: CustomerApprovalServiceOptions = {},
  { path, db: given }: { path?: string; db?: DatabaseSync } = {}
) => {
  const db = given ?? openDb(path);
  let time = NOW;
  let actor: string | null = "u1";
  const data: DataContext = createDataContext(db, {
    now: () => (time += 1),
    actor: () => actor,
  });
  const sender: FakeSender = createFakeSender();
  const log = createEventLog();
  const approvals = createCustomerApprovalService(data, {
    sender,
    onEvent: log.onEvent,
    ...options,
  });
  return {
    db,
    data,
    approvals,
    sender,
    log,
    /** Moves the clock forward. */
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
    setActor: (next: string | null) => {
      actor = next;
    },
    /** The rows of a table. */
    count: (table: string): number =>
      (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
        .n,
  };
};

/** A fixed UUIDv7 for test records. */
const id = (suffix: number): string =>
  `0193a3c4-7e21-7a3b-9c4d-${suffix.toString(16).padStart(12, "0")}`;

/** A code that is not `code`. */
const otherThan = (code: string | null): string =>
  code === "000000" ? "111111" : "000000";

export { HOUR, id, NOW, openApprovals, openDb, otherThan };
