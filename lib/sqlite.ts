// The customer's approval over a program's node:sqlite file: table declarations, the migration
// and the service face. The list below IS the entry's public contract; this file holds no logic.
import {
  CUSTOMER_APPROVAL_MODULE,
  CUSTOMER_APPROVAL_SCHEMA_SQL,
  CUSTOMER_APPROVAL_SCHEMA_STEPS,
  CUSTOMER_APPROVAL_SCHEMA_VERSION,
  customerApprovalSchemaVersion,
  migrateCustomerApprovalSchema,
} from "./sqlite/schema";
import { createCustomerApprovalService } from "./sqlite/service";
import type {
  CodeEntryOutcome,
  CustomerApprovalService,
  CustomerApprovalServiceOptions,
  RequestOutcome,
} from "./sqlite/service";
import { CUSTOMER_APPROVAL_TABLES } from "./sqlite/tables";

export {
  CUSTOMER_APPROVAL_MODULE,
  createCustomerApprovalService,
  CUSTOMER_APPROVAL_SCHEMA_SQL,
  CUSTOMER_APPROVAL_SCHEMA_STEPS,
  CUSTOMER_APPROVAL_SCHEMA_VERSION,
  CUSTOMER_APPROVAL_TABLES,
  customerApprovalSchemaVersion,
  migrateCustomerApprovalSchema,
};
export type {
  CodeEntryOutcome,
  CustomerApprovalService,
  CustomerApprovalServiceOptions,
  RequestOutcome,
};
export type { SubjectMove, SubjectMover } from "./sqlite/subject-move";
