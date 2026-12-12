import type { Kurus } from "@handijitcom/decimal";

import type {
  CHANNELS,
  EVIDENCE_KINDS,
  MESSAGE_CHANNELS,
  MODES,
  OUTCOMES,
  RECIPIENT_TYPES,
  STATUSES,
} from "../constants/customer-approval.constants";
import type {
  EvidenceId,
  RequestId,
  RequestLineId,
  ResultId,
  ResultLineId,
  WithdrawalId,
} from "./ids";

/** With the code the message carries, or without one (`MODES`). */
type ApprovalMode = (typeof MODES)[number];
/** A channel a request is made or answered through (`CHANNELS`). */
type ApprovalChannel = (typeof CHANNELS)[number];
/** A channel a message goes through (`MESSAGE_CHANNELS`). */
type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
/** The answer for one line (`OUTCOMES`). */
type LineOutcome = (typeof OUTCOMES)[number];
/** Where a request stands at a moment (`STATUSES`). */
type ApprovalStatus = (typeof STATUSES)[number];
/** A file or a text (`EVIDENCE_KINDS`). */
type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
/** A consumer or a merchant in İYS's terms (`RECIPIENT_TYPES`). */
type RecipientType = (typeof RECIPIENT_TYPES)[number];

/**
 * A record of another package as a polymorphic reference (data contract §2): its type
 * `<short name>.<entity>` (`workorder.work_order`, `party.account`) and its UUIDv7 id.
 */
type RecordRef = {
  readonly type: string;
  readonly id: string;
};

/** One line the customer is asked about, numbered as the message lists it. */
type ApprovalRequestLine = {
  readonly id: RequestLineId;
  /** 1, 2, 3 … in the request's order: the number the customer answers with ("1 ve 3 olur"). */
  readonly position: number;
  /** The line's record (`workorder.line`) and id. */
  readonly lineType: string;
  readonly lineId: string;
  /** The line as the customer reads it ("Ön fren balatası değişimi"). */
  readonly label: string;
  /** The line's amount in kuruş, as the customer is quoted. */
  readonly amount: Kurus;
};

/** One file or text kept with an answer. Never changed or removed. */
type ApprovalEvidence = {
  readonly id: EvidenceId;
  readonly resultId: ResultId;
  readonly createdAt: string;
  /** The user who added it (the data context's actor); null for the system. */
  readonly createdBy: string | null;
  readonly kind: EvidenceKind;
  /** A file's content hash: `@handijitcom/domain-attachment`'s file hash (SHA-256, hex). */
  readonly fileHash: string | null;
  readonly fileName: string | null;
  readonly mediaType: string | null;
  /** A text's content (a reply transcribed, what was said on the phone). */
  readonly text: string | null;
};

/** The answer for one line, beside the line as it was asked. */
type ApprovalResultLine = {
  readonly id: ResultLineId;
  readonly requestLineId: RequestLineId;
  readonly position: number;
  readonly lineType: string;
  readonly lineId: string;
  readonly label: string;
  /** The line's amount as it was asked. */
  readonly amount: Kurus;
  readonly outcome: LineOutcome;
  /** What the customer approved: the amount when approved, part of it when partial, else 0. */
  readonly approvedAmount: Kurus;
  readonly note: string | null;
};

/** The customer's answer to a request: written once, never changed. */
type ApprovalResult = {
  readonly id: ResultId;
  readonly requestId: RequestId;
  /** When the answer was recorded. */
  readonly recordedAt: string;
  /** The user who recorded it (the data context's actor); null for the system. */
  readonly recordedBy: string | null;
  /** The request's mode: with a code (the code was verified) or without one. */
  readonly mode: ApprovalMode;
  /** Whether the right code was entered (true for every answer to a `code` request). */
  readonly codeVerified: boolean;
  /** Where the answer came from. */
  readonly replyChannel: ApprovalChannel;
  /** Who answered (required without a code). */
  readonly responderName: string | null;
  /** How the responder was reached (a phone number, an address), when written down. */
  readonly responderContact: string | null;
  /** When the customer answered (at or before `recordedAt`). */
  readonly respondedAt: string;
  /** The total the customer approved, in kuruş. */
  readonly approvedAmount: Kurus;
  readonly note: string | null;
  readonly lines: readonly ApprovalResultLine[];
  readonly evidence: readonly ApprovalEvidence[];
};

/** How a request was taken back. */
type ApprovalWithdrawal = {
  readonly id: WithdrawalId;
  readonly createdAt: string;
  readonly createdBy: string | null;
  readonly reason: string;
};

/** A request with everything that happened to it, and where it stands at the read. */
type ApprovalRequest = {
  readonly id: RequestId;
  readonly createdAt: string;
  /** The user who made it (the data context's actor); null for the system. */
  readonly createdBy: string | null;
  /** What the approval is for (`workorder.work_order` and its id). */
  readonly subject: RecordRef;
  /** The customer (`party.account` and its id), when known. */
  readonly party: RecordRef | null;
  readonly mode: ApprovalMode;
  /** How the request was made. */
  readonly channel: ApprovalChannel;
  /**
   * Where the message went: a Turkish number in E.164 (`+905321234567`) for SMS, WhatsApp and a
   * call, an e-mail address, or a visit's note.
   */
  readonly recipient: string | null;
  readonly recipientType: RecipientType | null;
  /** The lines' total, in kuruş. */
  readonly amount: Kurus;
  readonly currency: "TRY";
  /** The last instant the code is accepted; null without a code. */
  readonly expiresAt: string | null;
  /** The request this one replaced. */
  readonly supersedesId: RequestId | null;
  readonly note: string | null;
  readonly lines: readonly ApprovalRequestLine[];
  readonly status: ApprovalStatus;
  /** Wrong codes entered so far. */
  readonly wrongAttempts: number;
  /** Wrong codes still allowed before the lock; null without a code. */
  readonly attemptsLeft: number | null;
  /** The request that replaced this one. */
  readonly supersededBy: RequestId | null;
  readonly withdrawal: ApprovalWithdrawal | null;
  readonly result: ApprovalResult | null;
};

/** A request as a list shows it (the approval queue). */
type ApprovalRequestSummary = {
  readonly id: RequestId;
  readonly createdAt: string;
  readonly createdBy: string | null;
  readonly subject: RecordRef;
  readonly party: RecordRef | null;
  readonly mode: ApprovalMode;
  readonly channel: ApprovalChannel;
  readonly amount: Kurus;
  readonly currency: "TRY";
  readonly expiresAt: string | null;
  readonly lineCount: number;
  readonly status: ApprovalStatus;
  readonly wrongAttempts: number;
  /** When the answer was recorded, for an answered request. */
  readonly recordedAt: string | null;
};

/** A page of requests. */
type ApprovalRequestPage = {
  readonly rows: readonly ApprovalRequestSummary[];
  /** Every request the filter matches. */
  readonly total: number;
};

/** One answer a line was given, for the line's history. */
type LineAnswer = {
  readonly requestId: RequestId;
  readonly resultId: ResultId;
  readonly lineType: string;
  readonly lineId: string;
  readonly outcome: LineOutcome;
  readonly amount: Kurus;
  readonly approvedAmount: Kurus;
  readonly respondedAt: string;
  readonly recordedAt: string;
};

export type {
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
};
