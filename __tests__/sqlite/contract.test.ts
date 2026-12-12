import type { DatabaseSync } from "node:sqlite";

import { columnsOf, compareLedgerRows } from "@handijitcom/data";
import type { Row, TableDefinition } from "@handijitcom/data";
import { describe, expect, test } from "vitest";

import { CUSTOMER_APPROVAL_TABLES } from "../../lib/sqlite";
import { approveAll, requestInput } from "../../lib/testing";
import { openApprovals, otherThan } from "../support/db";

// The data contract's evidence: every table gets rows written through the package's own API,
// and the ledgers travel between two files as a sync package's apply step moves them.

const tables = Object.values(CUSTOMER_APPROVAL_TABLES);
const columnsFor = (table: TableDefinition): string[] =>
  Object.keys(columnsOf(table)).filter(
    (name) => table.columns[name]?.local !== true
  );
const rowsOf = (db: DatabaseSync, table: TableDefinition): Row[] =>
  db
    .prepare(
      `SELECT ${columnsFor(table).join(", ")} FROM ${table.name} ORDER BY id`
    )
    .all() as Row[];

/**
 * Applies another file's ledger rows as a sync package's apply step would (data contract §11.5):
 * a row not here is added; a row with an id already here must have the same content.
 */
const applyAll = (from: DatabaseSync, to: DatabaseSync): void => {
  to.exec("PRAGMA defer_foreign_keys = ON");
  to.exec("BEGIN");
  for (const table of tables) {
    const columns = columnsFor(table);
    const here = new Map(rowsOf(to, table).map((row) => [row.id, row]));
    const insert = to.prepare(
      `INSERT INTO ${table.name} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`
    );
    for (const row of rowsOf(from, table)) {
      const local = here.get(row.id);
      if (local === undefined)
        insert.run(
          ...columns.map((name) => row[name] as string | number | null)
        );
      else
        expect(
          compareLedgerRows(
            table,
            { row: local, node: "b" },
            { row, node: "a" }
          ).outcome
        ).toBe("same");
    }
  }
  to.exec("COMMIT");
};

/** Every table gets rows: requests of both modes, a lock, answers with evidence, a withdrawal. */
const fill = (t: ReturnType<typeof openApprovals>) => {
  const coded = t.approvals.request(requestInput());
  t.approvals.recordCoded(coded.request.id, {
    code: otherThan(coded.code),
    replyChannel: "sms",
    lines: approveAll(coded.request),
  });
  const again = t.approvals.reissue(coded.request.id);
  const answer = t.approvals.recordCoded(again.request.id, {
    code: again.code!,
    replyChannel: "sms",
    responderName: "Ayşe Yılmaz",
    lines: approveAll(again.request),
    evidence: [{ kind: "text", text: "KOD 123456 1 ve 2 olur" }],
  });
  if (answer.status !== "recorded") throw new Error("not recorded");
  t.approvals.addEvidence(answer.result.id, [
    {
      kind: "file",
      fileHash: "c".repeat(64),
      fileName: "ekran.png",
      mediaType: "image/png",
    },
  ]);
  const byPhone = t.approvals.request(
    requestInput({ mode: "codeless", channel: "phone" })
  );
  t.approvals.withdraw(byPhone.request.id, "Müşteri gelip yüz yüze onayladı");
  return { coded, again };
};

describe("the data contract's evidence", () => {
  test("fills every table through the package's own API", () => {
    const t = openApprovals();
    fill(t);
    for (const table of tables)
      expect(t.count(table.name), table.name).toBeGreaterThan(0);
  });

  test("round trip of the requests, answers and evidence between two files through a sync package's apply and merge", () => {
    const a = openApprovals();
    const b = openApprovals();
    const { again } = fill(a);
    applyAll(a.db, b.db);
    for (const table of tables)
      expect(rowsOf(b.db, table), table.name).toEqual(rowsOf(a.db, table));
    expect(b.approvals.get(again.request.id)).toEqual(
      a.approvals.get(again.request.id)
    );
    // Both files add rows; each side's union is the same, and applying twice changes nothing.
    const onB = b.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    a.approvals.request(requestInput());
    applyAll(b.db, a.db);
    applyAll(a.db, b.db);
    applyAll(a.db, b.db);
    for (const table of tables)
      expect(rowsOf(b.db, table), table.name).toEqual(rowsOf(a.db, table));
    expect(a.approvals.get(onB.request.id)?.status).toBe("pending");
    expect(a.approvals.counts()).toEqual(b.approvals.counts());
  });
});
