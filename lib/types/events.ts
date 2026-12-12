import type {
  ApprovalEvidence,
  ApprovalRequest,
  ApprovalResult,
  RecordRef,
} from "./model";
import type { RequestId, ResultId } from "./ids";

/**
 * What the service tells `onEvent` inside the write's transaction (`@handijitcom/engine-kit`'s
 * `events.emit` fits): the engine sets the work order lines' approval state from
 * `customerapproval.result.recorded` in the same transaction, and a throw undoes both. The same
 * facts go to the data journal as audit events (`op = 'event'`, data contract §7).
 */
type CustomerApprovalEvent =
  | {
      readonly type: "customerapproval.request.created";
      readonly request: ApprovalRequest;
    }
  | {
      /** A wrong code was entered; `locked` when it was the last one allowed. */
      readonly type: "customerapproval.attempt.recorded";
      readonly requestId: RequestId;
      readonly subject: RecordRef;
      readonly wrongAttempts: number;
      readonly attemptsLeft: number;
      readonly locked: boolean;
    }
  | {
      readonly type: "customerapproval.request.withdrawn";
      readonly request: ApprovalRequest;
    }
  | {
      readonly type: "customerapproval.result.recorded";
      readonly request: ApprovalRequest;
      readonly result: ApprovalResult;
    }
  | {
      readonly type: "customerapproval.evidence.added";
      readonly requestId: RequestId;
      readonly resultId: ResultId;
      readonly evidence: readonly ApprovalEvidence[];
    };

/** The event types. */
type CustomerApprovalEventType = CustomerApprovalEvent["type"];

export type { CustomerApprovalEvent, CustomerApprovalEventType };
