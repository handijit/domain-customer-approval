import { describe, expect, test } from "vitest";

import * as pure from "../lib/index";
import * as sqlite from "../lib/sqlite";
import * as testing from "../lib/testing";

// The public surface of every entry, name for name (NPM_PACKAGE.md section 12): a name missing
// or added here is a breaking change or a new feature, never an accident.

const PURE_EXPORTS = [
  "CHANNELS",
  "CODE_LENGTH",
  "CODE_VALIDITY_HOURS",
  "CURRENCY",
  "CUSTOMER_APPROVAL_TEXTS",
  "CustomerApprovalError",
  "EVIDENCE_KINDS",
  "LIMITS",
  "MAX_WRONG_ATTEMPTS",
  "MESSAGE_CHANNELS",
  "MODES",
  "OUTCOMES",
  "RECIPIENT_TYPES",
  "RECORD_TYPES",
  "STATUSES",
  "checkAnswer",
  "checkEvidence",
  "checkRequest",
  "composeApprovalMessage",
  "fillText",
  "invalidFields",
  "isCustomerApprovalError",
  "isMessageChannel",
  "isRecordType",
  "mergeCustomerApprovalTexts",
  "normalizeCode",
  "optionalText",
  "reviveCustomerApprovalError",
  "statusOf",
] as const;

const SQLITE_EXPORTS = [
  "CUSTOMER_APPROVAL_MODULE",
  "CUSTOMER_APPROVAL_SCHEMA_SQL",
  "CUSTOMER_APPROVAL_SCHEMA_STEPS",
  "CUSTOMER_APPROVAL_SCHEMA_VERSION",
  "CUSTOMER_APPROVAL_TABLES",
  "createCustomerApprovalService",
  "customerApprovalSchemaVersion",
  "migrateCustomerApprovalSchema",
] as const;

const TESTING_EXPORTS = [
  "approveAll",
  "createEventLog",
  "createFakeSender",
  "requestInput",
] as const;

describe("public surface", () => {
  test("should export exactly the pure entry's names", () => {
    expect(Object.keys(pure).sort()).toEqual([...PURE_EXPORTS].sort());
  });

  test("should export exactly the sqlite entry's names", () => {
    expect(Object.keys(sqlite).sort()).toEqual([...SQLITE_EXPORTS].sort());
  });

  test("should export exactly the testing entry's names", () => {
    expect(Object.keys(testing).sort()).toEqual([...TESTING_EXPORTS].sort());
  });

  test("should keep the binding rules and the English channel names", () => {
    expect([
      pure.CODE_LENGTH,
      pure.CODE_VALIDITY_HOURS,
      pure.MAX_WRONG_ATTEMPTS,
    ]).toEqual([6, 72, 5]);
    expect(pure.MESSAGE_CHANNELS).toEqual(["sms", "whatsapp", "email"]);
    expect(pure.CHANNELS).toEqual([
      "sms",
      "whatsapp",
      "email",
      "phone",
      "in_person",
    ]);
    expect(sqlite.CUSTOMER_APPROVAL_SCHEMA_VERSION).toBe(1);
    expect(sqlite.CUSTOMER_APPROVAL_SCHEMA_STEPS).toEqual([
      sqlite.CUSTOMER_APPROVAL_SCHEMA_SQL,
    ]);
  });
});
