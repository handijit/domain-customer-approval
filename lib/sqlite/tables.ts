import { defineTable } from "@handijitcom/data";

const PREFIX = "customerapproval_";

// The module's tables as `@handijitcom/data`'s table registry knows them (data contract §2).
// Every one is a ledger (class D: the customer's approval and its evidence are business
// history, synced and archived): rows are only added, never changed or removed, so an answer
// cannot be altered after it is written and two computers' rows merge by union. Where a request
// stands is read from the rows (`statusOf`), never stored. `CUSTOMER_APPROVAL_SCHEMA_SQL`
// makes the same tables.

const request = defineTable({
  name: "customerapproval_request",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    subject_type: { type: "text" },
    subject_id: { type: "id", specName: "is_emri_id" },
    party_type: { type: "text", nullable: true },
    party_id: { type: "id", nullable: true },
    mode: { type: "text" },
    channel: { type: "text", specName: "istek_kanali" },
    recipient: { type: "text", nullable: true },
    recipient_type: { type: "text", nullable: true },
    amount: { type: "integer", scale: "kurus", specName: "tutar" },
    currency: { type: "text" },
    code_hash: { type: "hash", nullable: true, specName: "onay_kodu" },
    expires_at: { type: "instant", nullable: true },
    supersedes_id: {
      type: "id",
      nullable: true,
      references: "customerapproval_request",
    },
    note: { type: "text", nullable: true },
    created_by: { type: "text", nullable: true },
  },
  description:
    "A request for the customer's approval of listed lines: what it is for, the customer, with or without a code, the channel and recipient, the total, the code's salted hash and its last valid instant, the request it replaced.",
});

const requestLine = defineTable({
  name: "customerapproval_request_line",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    request_id: {
      type: "id",
      references: "customerapproval_request",
    },
    position: { type: "integer" },
    line_type: { type: "text" },
    line_id: { type: "id", specName: "kalem_idler" },
    label: { type: "text" },
    amount: { type: "integer", scale: "kurus" },
  },
  description:
    "A line the customer is asked about, numbered as the message lists it, with its label and amount.",
});

const attempt = defineTable({
  name: "customerapproval_attempt",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    request_id: {
      type: "id",
      references: "customerapproval_request",
    },
    created_by: { type: "text", nullable: true },
  },
  description:
    "A wrong code entered for a request; the fifth locks it. The code entered is not kept.",
});

const result = defineTable({
  name: "customerapproval_result",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    request_id: {
      type: "id",
      references: "customerapproval_request",
    },
    mode: { type: "text" },
    code_verified: { type: "boolean" },
    reply_channel: { type: "text", specName: "yanit_kanali" },
    responder_name: {
      type: "text",
      nullable: true,
      specName: "yanitlayan_ad",
    },
    responder_contact: { type: "text", nullable: true },
    responded_at: { type: "instant", specName: "yanit_zamani" },
    approved_amount: { type: "integer", scale: "kurus" },
    note: { type: "text", nullable: true },
    created_by: { type: "text", nullable: true, specName: "isleyen_id" },
  },
  description:
    "The customer's answer to a request, once: the reply channel, the responder, when they answered, whether the code was verified, the approved total and the user who recorded it.",
});

const resultLine = defineTable({
  name: "customerapproval_result_line",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    result_id: { type: "id", references: "customerapproval_result" },
    request_line_id: {
      type: "id",
      references: "customerapproval_request_line",
    },
    outcome: { type: "text", specName: "sonuc" },
    approved_amount: { type: "integer", scale: "kurus" },
    note: { type: "text", nullable: true },
  },
  description:
    "The answer for one line: approved, rejected, partly approved (with the approved amount) or deferred.",
});

const evidence = defineTable({
  name: "customerapproval_evidence",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    result_id: { type: "id", references: "customerapproval_result" },
    kind: { type: "text" },
    file_hash: { type: "hash", nullable: true, specName: "kanit_ek_id" },
    file_name: { type: "text", nullable: true },
    media_type: { type: "text", nullable: true },
    text: { type: "text", nullable: true },
    created_by: { type: "text", nullable: true },
  },
  description:
    "A file (its content hash in @handijitcom/domain-attachment) or a text kept as an answer's evidence; added with the answer or later, never removed.",
});

const withdrawal = defineTable({
  name: "customerapproval_withdrawal",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    request_id: {
      type: "id",
      references: "customerapproval_request",
    },
    reason: { type: "text" },
    created_by: { type: "text", nullable: true },
  },
  description:
    "A request the business took back before it was answered, with the reason.",
});

/** The module's tables, by entity, in dependency order. */
const CUSTOMER_APPROVAL_TABLES = Object.freeze({
  request,
  requestLine,
  attempt,
  result,
  resultLine,
  evidence,
  withdrawal,
});

export { CUSTOMER_APPROVAL_TABLES };
