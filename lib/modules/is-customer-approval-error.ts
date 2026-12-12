import { isServiceError } from "@handijitcom/data";

import type CustomerApprovalError from "../core/CustomerApprovalError";

/** True for a `CustomerApprovalError`, also one from another copy or another process. */
const isCustomerApprovalError = (
  value: unknown
): value is CustomerApprovalError =>
  isServiceError(value, "CustomerApprovalError");

export default isCustomerApprovalError;
