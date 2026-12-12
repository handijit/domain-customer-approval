#!/bin/sh
# The gate measures the source; this measures the tarball a consumer installs. It packs the built
# package, installs the tarball into an empty project with its peers, and loads every entry by
# its published name as an ES module and as CommonJS, then runs real work through each: a code
# normalised, a migrated file with a request sent through a fake port, a wrong code counted, the
# right one recorded, and the queue read. Run it after `npm run build`. Network access is needed
# for the peers.
set -e

ROOT="$(pwd)"
TARBALL="$ROOT/$(npm pack --silent | tail -n 1)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; rm -f "$TARBALL"' EXIT
cd "$WORK"
npm init -y >/dev/null
npm install --ignore-scripts --no-audit --no-fund --loglevel=error \
  "$TARBALL" "@handijitcom/data@^2.0.0" "@handijitcom/decimal@^1.0.0" "@handijitcom/tr@^1.1.0"

cat > esm.mjs <<'JS'
import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import { isCustomerApprovalError, normalizeCode } from "@handijitcom/domain-customer-approval";
import { createCustomerApprovalService, migrateCustomerApprovalSchema } from "@handijitcom/domain-customer-approval/sqlite";
import { approveAll, createEventLog, createFakeSender, requestInput } from "@handijitcom/domain-customer-approval/testing";

if (normalizeCode("004 213") !== "004213") throw new Error("ESM: the pure entry is broken");

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateCustomerApprovalSchema(db);
const sender = createFakeSender();
const log = createEventLog();
const approvals = createCustomerApprovalService(createDataContext(db), { sender, onEvent: log.onEvent });
const { request, code, delivery } = approvals.request(requestInput());
const wrong = approvals.recordCoded(request.id, {
  code: code === "000000" ? "111111" : "000000",
  replyChannel: "sms",
  lines: approveAll(request),
});
const right = approvals.recordCoded(request.id, { code, replyChannel: "sms", lines: approveAll(request) });
let refused;
try {
  approvals.withdraw(request.id, "Vazgeçti");
} catch (error) {
  refused = error;
}
if (
  delivery.status !== "queued" ||
  !sender.last().text.includes(code) ||
  sender.last().to !== "+905321234567" ||
  wrong.status !== "wrong-code" ||
  wrong.attemptsLeft !== 4 ||
  right.status !== "recorded" ||
  right.result.approvedAmount !== 200_000 ||
  !isCustomerApprovalError(refused) ||
  refused.code !== "WRONG_STATUS" ||
  approvals.counts().answered !== 1 ||
  log.of("customerapproval.result.recorded").length !== 1
)
  throw new Error("ESM: the sqlite and testing entries are broken");
db.close();
console.log("@handijitcom/domain-customer-approval and its /sqlite, /testing entries: ESM OK");
JS

cat > cjs.cjs <<'JS'
const { DatabaseSync } = require("node:sqlite");
const { createDataContext, migrateDataTables } = require("@handijitcom/data/sqlite");
const { CustomerApprovalError, statusOf } = require("@handijitcom/domain-customer-approval");
const { createCustomerApprovalService, migrateCustomerApprovalSchema, CUSTOMER_APPROVAL_SCHEMA_VERSION } = require("@handijitcom/domain-customer-approval/sqlite");
const { requestInput } = require("@handijitcom/domain-customer-approval/testing");

if (
  new CustomerApprovalError("x", "INVALID").name !== "CustomerApprovalError" ||
  statusOf({ mode: "code", answered: false, withdrawn: false, superseded: false, wrongAttempts: 5, expiresAt: null, now: "x" }) !== "locked"
)
  throw new Error("CJS: the pure entry is broken");
const db = new DatabaseSync(":memory:");
migrateDataTables(db);
if (migrateCustomerApprovalSchema(db).to !== CUSTOMER_APPROVAL_SCHEMA_VERSION) throw new Error("CJS: the sqlite entry is broken");
const approvals = createCustomerApprovalService(createDataContext(db));
const made = approvals.request(requestInput({ mode: "codeless", channel: "phone" }));
const result = approvals.recordCodeless(made.request.id, {
  responderName: "Mehmet Kaya",
  replyChannel: "phone",
  lines: made.request.lines.map((line) => ({ lineId: line.lineId, outcome: "rejected" })),
});
if (made.code !== null || result.approvedAmount !== 0 || approvals.list({ status: "answered" }).total !== 1)
  throw new Error("CJS: the sqlite and testing entries are broken");
console.log("@handijitcom/domain-customer-approval and its /sqlite, /testing entries: CJS OK");
JS

node esm.mjs
node cjs.cjs
