import type { ServiceFailure } from "@handijitcom/data";

import CustomerApprovalError from "../core/CustomerApprovalError";
import type { CustomerApprovalErrorCode } from "../core/CustomerApprovalError";

/** A `CustomerApprovalError` rebuilt from a failure that crossed a process. */
const reviveCustomerApprovalError = (
  failure: ServiceFailure
): CustomerApprovalError =>
  new CustomerApprovalError(
    failure.message,
    failure.code as CustomerApprovalErrorCode,
    { fields: failure.fields, details: failure.details }
  );

export default reviveCustomerApprovalError;
