import { isInstant } from "@handijitcom/data";
import type { FieldIssue } from "@handijitcom/data";
import { asKurus, sum } from "@handijitcom/decimal";
import type { Kurus } from "@handijitcom/decimal";

import {
  CHANNELS,
  LIMITS,
  OUTCOMES,
} from "../constants/customer-approval.constants";
import type { CustomerApprovalTexts } from "../constants/texts.constants";
import { includes } from "../helpers/input.helper";
import type {
  CodedResultInput,
  LineDecisionInput,
  ResultInput,
} from "../types/inputs";
import type {
  ApprovalChannel,
  ApprovalMode,
  ApprovalRequestLine,
  LineOutcome,
} from "../types/model";
import checkEvidence from "./check-evidence";
import type { CheckedEvidence } from "./check-evidence";
import fillText from "./fill-text";
import optionalText from "./optional-text";

/** One line's answer as the tables keep it. */
type CheckedDecision = {
  requestLineId: string;
  outcome: LineOutcome;
  approvedAmount: Kurus;
  note: string | null;
};

/** An answer's own fields as the tables keep them. */
type CheckedAnswer = {
  replyChannel: ApprovalChannel;
  responderName: string | null;
  responderContact: string | null;
  respondedAt: string;
  note: string | null;
  decisions: CheckedDecision[];
  approvedAmount: Kurus;
  evidence: CheckedEvidence[];
};

/** What `checkAnswer` needs of the request. */
type AnsweredRequest = {
  mode: ApprovalMode;
  createdAt: string;
  lines: readonly ApprovalRequestLine[];
};

/** The amount a line's answer approves, or null when it does not fit the outcome. */
const approvedOf = (
  outcome: LineOutcome,
  amount: Kurus,
  given: number | undefined
): Kurus | null => {
  if (outcome === "partial")
    return given !== undefined &&
      Number.isSafeInteger(given) &&
      given > 0 &&
      given < amount
      ? asKurus(given)
      : null;
  const expected = outcome === "approved" ? amount : 0;
  return given === undefined || given === expected ? asKurus(expected) : null;
};

const checkDecisions = (
  lines: readonly ApprovalRequestLine[],
  decisions: readonly LineDecisionInput[] | undefined,
  texts: CustomerApprovalTexts,
  issues: FieldIssue[]
): CheckedDecision[] => {
  const a = texts.answer;
  const byLine = new Map(lines.map((line) => [line.lineId, line]));
  const answered = new Set<string>();
  const checked: CheckedDecision[] = [];
  const list = Array.isArray(decisions) ? decisions : [];
  list.forEach((decision: LineDecisionInput, index) => {
    const field = `lines.${index}`;
    const line =
      typeof decision === "object" && decision !== null
        ? byLine.get(decision.lineId)
        : undefined;
    if (line === undefined) {
      issues.push({ field, message: a.lineUnknown });
      return;
    }
    const position = line.position;
    if (answered.has(line.lineId)) {
      issues.push({ field, message: fillText(a.lineTwice, { position }) });
      return;
    }
    answered.add(line.lineId);
    if (!includes(OUTCOMES, decision.outcome)) {
      issues.push({
        field: `${field}.outcome`,
        message: fillText(a.outcomeInvalid, { position }),
      });
      return;
    }
    const approved = approvedOf(
      decision.outcome,
      line.amount,
      decision.approvedAmount
    );
    if (approved === null) {
      issues.push({
        field: `${field}.approvedAmount`,
        message: fillText(
          decision.outcome === "partial" ? a.partialAmount : a.amountMismatch,
          { position }
        ),
      });
      return;
    }
    const note = optionalText(decision.note);
    if (note !== null && note.length > LIMITS.note) {
      issues.push({
        field: `${field}.note`,
        message: fillText(a.noteTooLong, { max: LIMITS.note }),
      });
      return;
    }
    checked.push({
      requestLineId: line.id,
      outcome: decision.outcome,
      approvedAmount: approved,
      note,
    });
  });
  const missing = lines
    .filter((line) => !answered.has(line.lineId))
    .map((line) => line.position);
  if (missing.length > 0)
    issues.push({
      field: "lines",
      message: fillText(a.linesMissing, { positions: missing.join(", ") }),
    });
  return checked;
};

/**
 * An answer checked against its request: the reply channel, the responder (required without a
 * code), the instant (not before the request, not after `now`), one answer per line, the
 * evidence. The code itself is the caller's to check, last.
 */
const checkAnswer = (
  input: ResultInput | CodedResultInput,
  request: AnsweredRequest,
  now: string,
  texts: CustomerApprovalTexts
): { issues: FieldIssue[]; value: CheckedAnswer | null } => {
  const a = texts.answer;
  const issues: FieldIssue[] = [];
  if (!includes(CHANNELS, input.replyChannel))
    issues.push({ field: "replyChannel", message: a.replyChannelInvalid });
  const responderName = optionalText(input.responderName);
  if (responderName === null) {
    if (request.mode === "codeless")
      issues.push({ field: "responderName", message: a.responderRequired });
  } else if (responderName.length > LIMITS.responder)
    issues.push({
      field: "responderName",
      message: fillText(a.responderTooLong, { max: LIMITS.responder }),
    });
  const responderContact = optionalText(input.responderContact);
  if (responderContact !== null && responderContact.length > LIMITS.responder)
    issues.push({
      field: "responderContact",
      message: fillText(a.contactTooLong, { max: LIMITS.responder }),
    });
  const respondedAt = input.respondedAt ?? now;
  if (!isInstant(respondedAt))
    issues.push({ field: "respondedAt", message: a.respondedAtInvalid });
  else if (respondedAt < request.createdAt)
    issues.push({ field: "respondedAt", message: a.respondedAtBefore });
  else if (respondedAt > now)
    issues.push({ field: "respondedAt", message: a.respondedAtFuture });
  const note = optionalText(input.note);
  if (note !== null && note.length > LIMITS.note)
    issues.push({
      field: "note",
      message: fillText(a.noteTooLong, { max: LIMITS.note }),
    });
  const decisions = checkDecisions(request.lines, input.lines, texts, issues);
  const evidence = checkEvidence(input.evidence, texts, issues, {
    required: false,
  });
  if (issues.length > 0) return { issues, value: null };
  return {
    issues,
    value: {
      replyChannel: input.replyChannel,
      responderName,
      responderContact,
      respondedAt,
      note,
      decisions,
      // Each approved part is at most its line's amount, whose total is a safe integer.
      approvedAmount: sum(decisions.map((decision) => decision.approvedAmount)),
      evidence,
    },
  };
};

export type { CheckedAnswer };
export default checkAnswer;
