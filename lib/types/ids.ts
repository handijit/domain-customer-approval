import type { Id } from "@handijitcom/data";

/** A request for the customer's approval (`customerapproval_request`). */
type RequestId = Id<"customerapproval.request">;
/** One line of a request: a work order line, its label and amount (`customerapproval_request_line`). */
type RequestLineId = Id<"customerapproval.request_line">;
/** A wrong code entered for a request (`customerapproval_attempt`). */
type AttemptId = Id<"customerapproval.attempt">;
/** The customer's answer to a request (`customerapproval_result`). */
type ResultId = Id<"customerapproval.result">;
/** The answer for one line of the request (`customerapproval_result_line`). */
type ResultLineId = Id<"customerapproval.result_line">;
/** A file or a text kept as the answer's evidence (`customerapproval_evidence`). */
type EvidenceId = Id<"customerapproval.evidence">;
/** A request taken back before it was answered (`customerapproval_withdrawal`). */
type WithdrawalId = Id<"customerapproval.withdrawal">;

export type {
  AttemptId,
  EvidenceId,
  RequestId,
  RequestLineId,
  ResultId,
  ResultLineId,
  WithdrawalId,
};
