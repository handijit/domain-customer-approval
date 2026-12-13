import {
  COMMON_COLUMNS_SQL,
  migrateModule,
  moduleSchemaVersion,
} from "@handijitcom/data/sqlite";
import type {
  ModuleStep,
  SqlConnection,
  Transaction,
} from "@handijitcom/data/sqlite";

import { CUSTOMER_APPROVAL_TABLES } from "./tables";

/**
 * The module's tables (data contract §2–§4; declared in `CUSTOMER_APPROVAL_TABLES`), in one
 * step: the first release, with no file made before it.
 *
 * - Every table is a ledger with the common columns (a UUIDv7 `id`, `version`, ISO 8601
 *   `created_at` and `updated_at`, `deleted_at`): rows are only added. The store refuses to
 *   change one, and these tables have no bond column, so `version` stays 1.
 * - Amounts are `Kurus` in TRY: the request's `currency` is pinned to `'TRY'` (data contract §4)
 *   and its lines, answer and the answer's lines are in its currency; an instant is ISO 8601 UTC.
 * - The closed lists are CHECK constraints: the mode, the channels, the outcomes, the evidence
 *   kinds. The recipient of an SMS, a WhatsApp message or a call is a number in E.164
 *   (data contract §6); the column also holds an e-mail address or a visit's note, so it keeps
 *   its name. A request made with a code has a message channel, a recipient, a code hash and the
 *   instant the code expires; one made without has none of the last two.
 * - What the approval is for and the customer are polymorphic references (data contract §2);
 *   references inside the module are foreign keys.
 * - Each index serves a query (README "Indexes"): the queue by time, a record's requests, a
 *   customer's, a line's answers, the rows hanging off a request or a result, the request that
 *   replaced another.
 */
const CUSTOMER_APPROVAL_SCHEMA_SQL = `
CREATE TABLE customerapproval_request (
  ${COMMON_COLUMNS_SQL},
  subject_type TEXT NOT NULL CHECK (length(subject_type) BETWEEN 3 AND 64),
  subject_id TEXT NOT NULL CHECK (length(subject_id) = 36),
  party_type TEXT CHECK (party_type IS NULL OR length(party_type) BETWEEN 3 AND 64),
  party_id TEXT CHECK (party_id IS NULL OR length(party_id) = 36),
  mode TEXT NOT NULL CHECK (mode IN ('code', 'codeless')),
  channel TEXT NOT NULL CHECK (channel IN ('sms', 'whatsapp', 'email', 'phone', 'in_person')),
  recipient TEXT,
  recipient_type TEXT CHECK (recipient_type IS NULL OR recipient_type IN ('BIREYSEL', 'TACIR')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL CHECK (currency = 'TRY'),
  code_hash TEXT CHECK (code_hash IS NULL OR length(code_hash) = 64),
  expires_at TEXT,
  supersedes_id TEXT REFERENCES customerapproval_request (id),
  note TEXT,
  created_by TEXT,
  CHECK ((party_type IS NULL) = (party_id IS NULL)),
  CHECK (
    channel NOT IN ('sms', 'whatsapp', 'phone') OR recipient IS NULL
    OR (recipient GLOB '+[1-9]*' AND recipient NOT GLOB '+*[^0-9]*' AND length(recipient) BETWEEN 8 AND 16)
  ),
  CHECK (
    (mode = 'code' AND channel IN ('sms', 'whatsapp', 'email') AND recipient IS NOT NULL
      AND code_hash IS NOT NULL AND expires_at IS NOT NULL)
    OR (mode = 'codeless' AND code_hash IS NULL AND expires_at IS NULL)
  )
);
CREATE INDEX customerapproval_request_time_idx ON customerapproval_request (created_at, id);
CREATE INDEX customerapproval_request_subject_idx ON customerapproval_request (subject_type, subject_id, created_at);
CREATE INDEX customerapproval_request_party_idx ON customerapproval_request (party_type, party_id, created_at) WHERE party_id IS NOT NULL;
CREATE INDEX customerapproval_request_supersedes_idx ON customerapproval_request (supersedes_id) WHERE supersedes_id IS NOT NULL;

CREATE TABLE customerapproval_request_line (
  ${COMMON_COLUMNS_SQL},
  request_id TEXT NOT NULL REFERENCES customerapproval_request (id),
  position INTEGER NOT NULL CHECK (position >= 1),
  line_type TEXT NOT NULL CHECK (length(line_type) BETWEEN 3 AND 64),
  line_id TEXT NOT NULL CHECK (length(line_id) = 36),
  label TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 0)
);
CREATE INDEX customerapproval_request_line_request_idx ON customerapproval_request_line (request_id, position);
CREATE INDEX customerapproval_request_line_line_idx ON customerapproval_request_line (line_id);

CREATE TABLE customerapproval_attempt (
  ${COMMON_COLUMNS_SQL},
  request_id TEXT NOT NULL REFERENCES customerapproval_request (id),
  created_by TEXT
);
CREATE INDEX customerapproval_attempt_request_idx ON customerapproval_attempt (request_id);

CREATE TABLE customerapproval_result (
  ${COMMON_COLUMNS_SQL},
  request_id TEXT NOT NULL REFERENCES customerapproval_request (id),
  mode TEXT NOT NULL CHECK (mode IN ('code', 'codeless')),
  code_verified INTEGER NOT NULL CHECK (code_verified IN (0, 1)),
  reply_channel TEXT NOT NULL CHECK (reply_channel IN ('sms', 'whatsapp', 'email', 'phone', 'in_person')),
  responder_name TEXT,
  responder_contact TEXT,
  responded_at TEXT NOT NULL,
  approved_amount INTEGER NOT NULL CHECK (approved_amount >= 0),
  note TEXT,
  created_by TEXT,
  CHECK (mode = 'code' OR responder_name IS NOT NULL),
  CHECK ((mode = 'code') = (code_verified = 1))
);
CREATE INDEX customerapproval_result_request_idx ON customerapproval_result (request_id, created_at);

CREATE TABLE customerapproval_result_line (
  ${COMMON_COLUMNS_SQL},
  result_id TEXT NOT NULL REFERENCES customerapproval_result (id),
  request_line_id TEXT NOT NULL REFERENCES customerapproval_request_line (id),
  outcome TEXT NOT NULL CHECK (outcome IN ('approved', 'rejected', 'partial', 'deferred')),
  approved_amount INTEGER NOT NULL CHECK (approved_amount >= 0),
  note TEXT
);
CREATE INDEX customerapproval_result_line_result_idx ON customerapproval_result_line (result_id);
CREATE INDEX customerapproval_result_line_line_idx ON customerapproval_result_line (request_line_id);

CREATE TABLE customerapproval_evidence (
  ${COMMON_COLUMNS_SQL},
  result_id TEXT NOT NULL REFERENCES customerapproval_result (id),
  kind TEXT NOT NULL CHECK (kind IN ('file', 'text')),
  file_hash TEXT CHECK (file_hash IS NULL OR length(file_hash) = 64),
  file_name TEXT,
  media_type TEXT,
  text TEXT,
  created_by TEXT,
  CHECK (
    (kind = 'file' AND file_hash IS NOT NULL AND file_name IS NOT NULL AND media_type IS NOT NULL AND text IS NULL)
    OR (kind = 'text' AND text IS NOT NULL AND file_hash IS NULL AND file_name IS NULL AND media_type IS NULL)
  )
);
CREATE INDEX customerapproval_evidence_result_idx ON customerapproval_evidence (result_id, created_at);

CREATE TABLE customerapproval_withdrawal (
  ${COMMON_COLUMNS_SQL},
  request_id TEXT NOT NULL REFERENCES customerapproval_request (id),
  reason TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX customerapproval_withdrawal_request_idx ON customerapproval_withdrawal (request_id);
`;

/** The module's migration steps for `@handijitcom/data`'s `migrateModule`. */
const CUSTOMER_APPROVAL_SCHEMA_STEPS: readonly ModuleStep[] = [
  CUSTOMER_APPROVAL_SCHEMA_SQL,
];

/** The version this package's service expects. */
const CUSTOMER_APPROVAL_SCHEMA_VERSION = CUSTOMER_APPROVAL_SCHEMA_STEPS.length;

/**
 * Brings the module's tables to `CUSTOMER_APPROVAL_SCHEMA_VERSION` in one transaction, recorded
 * in `customerapproval_schema` (`@handijitcom/data`'s `migrateModule`), after `migrateDataTables`.
 * Idempotent; a file whose tables are newer throws `SchemaTooNewError` and stays untouched.
 */
const migrateCustomerApprovalSchema = (
  db: SqlConnection,
  options: { transaction?: Transaction } = {}
): { from: number; to: number } =>
  migrateModule(db, {
    name: "customerapproval",
    steps: CUSTOMER_APPROVAL_SCHEMA_STEPS,
    ...(options.transaction === undefined
      ? {}
      : { transaction: options.transaction }),
  });

/** The version recorded in `customerapproval_schema`, 0 before the first migration. */
const customerApprovalSchemaVersion = (db: SqlConnection): number =>
  moduleSchemaVersion(db, "customerapproval");

/**
 * The module as an engine's migration chain takes it (`@handijitcom/engine-kit`'s
 * `defineEngineModule`, ORTAK §8): every engine declares it from here, so its name, layer, tables
 * and steps never drift between engines. It references no other module's tables (`after` is
 * empty).
 */
const CUSTOMER_APPROVAL_MODULE = Object.freeze({
  name: "customerapproval",
  layer: "domain",
  tables: Object.freeze(Object.values(CUSTOMER_APPROVAL_TABLES)),
  steps: CUSTOMER_APPROVAL_SCHEMA_STEPS,
  after: Object.freeze([]),
} as const);

export {
  CUSTOMER_APPROVAL_MODULE,
  CUSTOMER_APPROVAL_SCHEMA_STEPS,
  CUSTOMER_APPROVAL_SCHEMA_SQL,
  CUSTOMER_APPROVAL_SCHEMA_VERSION,
  customerApprovalSchemaVersion,
  migrateCustomerApprovalSchema,
};
