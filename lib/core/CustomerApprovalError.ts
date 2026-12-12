import { ServiceError } from "@handijitcom/data";
import type { ServiceErrorOptions } from "@handijitcom/data";

/**
 * Why an operation was refused (data contract §10):
 *
 * - `INVALID`: an input to correct (`fields` names each one).
 * - `NOT_FOUND`: no such request or result.
 * - `WRONG_STATUS`: the request does not take this operation. Either it no longer waits for an
 *   answer (`details.status`: answered, locked, expired, withdrawn or superseded), or its mode
 *   is the other one (`details.mode`: a code entered for a request made without one, an answer
 *   without a code for a request made with one); both need a new request (`reissue`).
 *
 * A wrong code is not a refusal: `recordCoded` answers it, so the attempt it records stays even
 * when the caller's transaction is undone by a throw.
 */
type CustomerApprovalErrorCode = "INVALID" | "NOT_FOUND" | "WRONG_STATUS";

/**
 * A refusal with a sentence for the user (`message`, Turkish by default, from the program's
 * texts), a `code` and the fields to correct: `@handijitcom/data`'s `ServiceError`, so the data
 * process's bridge carries it to a screen with its class, code and fields. A programmer's
 * mistake (a missing service option, a wrong type) is a `TypeError` instead.
 */
class CustomerApprovalError extends ServiceError<CustomerApprovalErrorCode> {
  constructor(
    message: string,
    code: CustomerApprovalErrorCode,
    options: ServiceErrorOptions = {}
  ) {
    super(message, code, options);
    this.name = "CustomerApprovalError";
  }
}

export type { CustomerApprovalErrorCode };
export default CustomerApprovalError;
