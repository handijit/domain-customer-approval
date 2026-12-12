import { isId } from "@handijitcom/data";
import type { FieldIssue } from "@handijitcom/data";
import { asKurus, sum } from "@handijitcom/decimal";
import type { Kurus } from "@handijitcom/decimal";
import { normalizePhone } from "@handijitcom/tr";

import {
  CHANNELS,
  CURRENCY,
  LIMITS,
  MODES,
  RECIPIENT_TYPES,
} from "../constants/customer-approval.constants";
import type { CustomerApprovalTexts } from "../constants/texts.constants";
import { includes, isRecordRef, trimmed } from "../helpers/input.helper";
import type { RequestInput, RequestLineInput } from "../types/inputs";
import type {
  ApprovalChannel,
  ApprovalMode,
  RecipientType,
  RecordRef,
} from "../types/model";
import type { MessageAttachment } from "../types/outbound";
import fillText from "./fill-text";
import isMessageChannel from "./is-message-channel";
import isRecordType from "./is-record-type";
import optionalText from "./optional-text";

/** A request's lines and fields as the tables keep them. */
type CheckedRequest = {
  subject: RecordRef;
  party: RecordRef | null;
  mode: ApprovalMode;
  channel: ApprovalChannel;
  recipient: string | null;
  recipientType: RecipientType | null;
  lines: { lineType: string; lineId: string; label: string; amount: Kurus }[];
  amount: Kurus;
  note: string | null;
  attachments: MessageAttachment[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The recipient as it is kept for its channel, or null when it does not fit: an e-mail address
 * as written; for SMS, WhatsApp and a call a Turkish number in E.164 ("0532 123 45 67",
 * "+90 532 …" and "532 …" are all "+905321234567", data contract §6, `@handijitcom/tr`'s
 * `normalizePhone`); for a visit what was written down.
 */
const recipientFor = (
  channel: ApprovalChannel,
  recipient: string
): string | null => {
  if (recipient.length > LIMITS.recipient) return null;
  if (channel === "email") return EMAIL.test(recipient) ? recipient : null;
  if (channel === "in_person") return recipient;
  return normalizePhone(recipient) ?? null;
};

const isAttachment = (value: unknown): value is MessageAttachment =>
  typeof value === "object" &&
  value !== null &&
  trimmed((value as MessageAttachment).ref) !== "" &&
  trimmed((value as MessageAttachment).name) !== "" &&
  trimmed((value as MessageAttachment).contentType) !== "";

const checkLines = (
  lines: readonly RequestLineInput[] | undefined,
  texts: CustomerApprovalTexts,
  issues: FieldIssue[]
): CheckedRequest["lines"] => {
  const r = texts.request;
  if (!Array.isArray(lines) || lines.length === 0) {
    issues.push({ field: "lines", message: r.linesRequired });
    return [];
  }
  if (lines.length > LIMITS.lines) {
    issues.push({
      field: "lines",
      message: fillText(r.tooManyLines, { max: LIMITS.lines }),
    });
    return [];
  }
  const seen = new Set<string>();
  const checked: CheckedRequest["lines"] = [];
  lines.forEach((line: RequestLineInput, index) => {
    const position = index + 1;
    const field = `lines.${index}`;
    if (
      typeof line !== "object" ||
      line === null ||
      !isRecordType(line.lineType) ||
      !isId(line.lineId)
    ) {
      issues.push({ field, message: fillText(r.lineInvalid, { position }) });
      return;
    }
    if (seen.has(line.lineId))
      issues.push({ field, message: fillText(r.lineTwice, { position }) });
    seen.add(line.lineId);
    const label = trimmed(line.label);
    if (label === "")
      issues.push({
        field: `${field}.label`,
        message: fillText(r.labelRequired, { position }),
      });
    else if (label.length > LIMITS.label)
      issues.push({
        field: `${field}.label`,
        message: fillText(r.labelTooLong, { position, max: LIMITS.label }),
      });
    if (!Number.isSafeInteger(line.amount) || line.amount < 0) {
      issues.push({
        field: `${field}.amount`,
        message: fillText(r.amountInvalid, { position }),
      });
      return;
    }
    checked.push({
      lineType: line.lineType,
      lineId: line.lineId,
      label,
      amount: asKurus(line.amount),
    });
  });
  return checked;
};

/**
 * A request checked against the module's rules: every problem as a field issue, and the values
 * as the tables keep them when there is none.
 */
const checkRequest = (
  input: RequestInput,
  texts: CustomerApprovalTexts
): { issues: FieldIssue[]; value: CheckedRequest | null } => {
  const r = texts.request;
  const issues: FieldIssue[] = [];
  if (!isRecordRef(input.subject))
    issues.push({ field: "subject", message: r.subjectInvalid });
  const party = input.party ?? null;
  if (party !== null && !isRecordRef(party))
    issues.push({ field: "party", message: r.partyInvalid });
  if (!includes(MODES, input.mode))
    issues.push({ field: "mode", message: r.modeInvalid });
  if (!includes(CHANNELS, input.channel))
    issues.push({ field: "channel", message: r.channelInvalid });
  else if (input.mode === "code" && !isMessageChannel(input.channel))
    issues.push({ field: "channel", message: r.codeChannel });
  const written = optionalText(input.recipient);
  let recipient = written;
  if (written === null) {
    if (input.mode === "code")
      issues.push({ field: "recipient", message: r.recipientRequired });
  } else if (includes(CHANNELS, input.channel)) {
    recipient = recipientFor(input.channel, written);
    if (recipient === null)
      issues.push({ field: "recipient", message: r.recipientInvalid });
  }
  const recipientType = input.recipientType ?? null;
  if (recipientType !== null && !includes(RECIPIENT_TYPES, recipientType))
    issues.push({ field: "recipientType", message: r.recipientTypeInvalid });
  if ((input.currency ?? CURRENCY) !== CURRENCY)
    issues.push({ field: "currency", message: r.currencyInvalid });
  const note = optionalText(input.note);
  if (note !== null && note.length > LIMITS.note)
    issues.push({
      field: "note",
      message: fillText(r.noteTooLong, { max: LIMITS.note }),
    });
  const attachments = input.attachments ?? [];
  if (
    !Array.isArray(attachments) ||
    attachments.length > LIMITS.attachments ||
    !attachments.every(isAttachment)
  )
    issues.push({ field: "attachments", message: r.attachmentsInvalid });
  const lines = checkLines(input.lines, texts, issues);
  let amount = asKurus(0);
  try {
    amount = sum(lines.map((line) => line.amount));
  } catch {
    issues.push({ field: "lines", message: r.totalTooLarge });
  }
  if (issues.length > 0) return { issues, value: null };
  return {
    issues,
    value: {
      subject: { type: input.subject.type, id: input.subject.id },
      party: party === null ? null : { type: party.type, id: party.id },
      mode: input.mode,
      channel: input.channel,
      recipient,
      recipientType,
      lines,
      amount,
      note,
      attachments: attachments.map((attachment) => ({
        ref: attachment.ref.trim(),
        name: attachment.name.trim(),
        contentType: attachment.contentType.trim(),
      })),
    },
  };
};

export type { CheckedRequest };
export default checkRequest;
