// The pure entry: loads anywhere (main, the data process, a preload, a page). The list below IS
// the entry's public contract; this file holds no logic.
import {
  CHANNELS,
  CODE_LENGTH,
  CODE_VALIDITY_HOURS,
  CURRENCY,
  EVIDENCE_KINDS,
  LIMITS,
  MAX_WRONG_ATTEMPTS,
  MESSAGE_CHANNELS,
  MODES,
  OUTCOMES,
  RECIPIENT_TYPES,
  RECORD_TYPES,
  STATUSES,
} from "./constants/customer-approval.constants";
import { CUSTOMER_APPROVAL_TEXTS } from "./constants/texts.constants";
import type {
  CustomerApprovalTextOverrides,
  CustomerApprovalTexts,
} from "./constants/texts.constants";
import CustomerApprovalError from "./core/CustomerApprovalError";
import type { CustomerApprovalErrorCode } from "./core/CustomerApprovalError";
import checkAnswer from "./modules/check-answer";
import type { CheckedAnswer } from "./modules/check-answer";
import checkEvidence from "./modules/check-evidence";
import type { CheckedEvidence } from "./modules/check-evidence";
import checkRequest from "./modules/check-request";
import type { CheckedRequest } from "./modules/check-request";
import composeApprovalMessage from "./modules/compose-approval-message";
import fillText from "./modules/fill-text";
import invalidFields from "./modules/invalid-fields";
import isCustomerApprovalError from "./modules/is-customer-approval-error";
import isMessageChannel from "./modules/is-message-channel";
import isRecordType from "./modules/is-record-type";
import mergeCustomerApprovalTexts from "./modules/merge-customer-approval-texts";
import normalizeCode from "./modules/normalize-code";
import optionalText from "./modules/optional-text";
import reviveCustomerApprovalError from "./modules/revive-customer-approval-error";
import statusOf from "./modules/status-of";
import type {
  CustomerApprovalEvent,
  CustomerApprovalEventType,
} from "./types/events";
import type {
  AttemptId,
  EvidenceId,
  RequestId,
  RequestLineId,
  ResultId,
  ResultLineId,
  WithdrawalId,
} from "./types/ids";
import type {
  CodedResultInput,
  CodelessResultInput,
  EvidenceInput,
  LineDecisionInput,
  ReissueInput,
  RequestInput,
  RequestLineInput,
  RequestListInput,
  ResultInput,
} from "./types/inputs";
import type {
  ApprovalChannel,
  ApprovalEvidence,
  ApprovalMode,
  ApprovalRequest,
  ApprovalRequestLine,
  ApprovalRequestPage,
  ApprovalRequestSummary,
  ApprovalResult,
  ApprovalResultLine,
  ApprovalStatus,
  ApprovalWithdrawal,
  EvidenceKind,
  LineAnswer,
  LineOutcome,
  MessageChannel,
  RecipientType,
  RecordRef,
} from "./types/model";
import type {
  ApprovalComposer,
  ApprovalDelivery,
  ApprovalMessage,
  ApprovalSender,
  ComposedMessage,
  ComposeInput,
  MessageAttachment,
  MessageTemplate,
} from "./types/outbound";

export {
  CHANNELS,
  checkAnswer,
  checkEvidence,
  checkRequest,
  CODE_LENGTH,
  CODE_VALIDITY_HOURS,
  composeApprovalMessage,
  CURRENCY,
  CUSTOMER_APPROVAL_TEXTS,
  CustomerApprovalError,
  EVIDENCE_KINDS,
  fillText,
  invalidFields,
  isCustomerApprovalError,
  isMessageChannel,
  isRecordType,
  LIMITS,
  MAX_WRONG_ATTEMPTS,
  mergeCustomerApprovalTexts,
  MESSAGE_CHANNELS,
  MODES,
  normalizeCode,
  optionalText,
  OUTCOMES,
  RECIPIENT_TYPES,
  RECORD_TYPES,
  reviveCustomerApprovalError,
  STATUSES,
  statusOf,
};
export type {
  ApprovalChannel,
  ApprovalComposer,
  ApprovalDelivery,
  ApprovalEvidence,
  ApprovalMessage,
  ApprovalMode,
  ApprovalRequest,
  ApprovalRequestLine,
  ApprovalRequestPage,
  ApprovalRequestSummary,
  ApprovalResult,
  ApprovalResultLine,
  ApprovalSender,
  ApprovalStatus,
  ApprovalWithdrawal,
  AttemptId,
  CheckedAnswer,
  CheckedEvidence,
  CheckedRequest,
  CodedResultInput,
  CodelessResultInput,
  ComposedMessage,
  ComposeInput,
  CustomerApprovalErrorCode,
  CustomerApprovalEvent,
  CustomerApprovalEventType,
  CustomerApprovalTextOverrides,
  CustomerApprovalTexts,
  EvidenceId,
  EvidenceInput,
  EvidenceKind,
  LineAnswer,
  LineDecisionInput,
  LineOutcome,
  MessageAttachment,
  MessageChannel,
  MessageTemplate,
  RecipientType,
  RecordRef,
  ReissueInput,
  RequestId,
  RequestInput,
  RequestLineId,
  RequestLineInput,
  RequestListInput,
  ResultId,
  ResultInput,
  ResultLineId,
  WithdrawalId,
};
