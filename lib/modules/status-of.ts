import { MAX_WRONG_ATTEMPTS } from "../constants/customer-approval.constants";
import type { ApprovalMode, ApprovalStatus } from "../types/model";

/** What happened to a request, for `statusOf`. */
type StatusFacts = {
  mode: ApprovalMode;
  answered: boolean;
  withdrawn: boolean;
  superseded: boolean;
  wrongAttempts: number;
  expiresAt: string | null;
  now: string;
};

/** Where a request stands, from what happened to it, at `now` (an instant). */
const statusOf = (facts: StatusFacts): ApprovalStatus => {
  if (facts.answered) return "answered";
  if (facts.withdrawn) return "withdrawn";
  if (facts.superseded) return "superseded";
  if (facts.mode === "code") {
    if (facts.wrongAttempts >= MAX_WRONG_ATTEMPTS) return "locked";
    if (facts.expiresAt !== null && facts.now > facts.expiresAt)
      return "expired";
  }
  return "pending";
};

export type { StatusFacts };
export default statusOf;
