import { LIMITS } from "../constants/customer-approval.constants";

const RECORD_TYPE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

/**
 * A record type: `<short name>.<entity>`, lower case, at most 64 characters (data contract §2:
 * `workorder.work_order`, `party.account`).
 */
const isRecordType = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= LIMITS.recordType &&
  RECORD_TYPE.test(value);

export default isRecordType;
