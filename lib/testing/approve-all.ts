import type {
  ApprovalRequest,
  LineDecisionInput,
} from "@handijitcom/domain-customer-approval";

/** Every line of a request approved in full. */
const approveAll = (request: ApprovalRequest): LineDecisionInput[] =>
  request.lines.map((line) => ({ lineId: line.lineId, outcome: "approved" }));

export default approveAll;
