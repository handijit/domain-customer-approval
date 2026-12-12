import type {
  ApprovalChannel,
  ApprovalMode,
  ApprovalStatus,
  LineOutcome,
  RecipientType,
  RecordRef,
} from "./model";
import type { MessageAttachment } from "./outbound";

/** One line to ask the customer about. */
type RequestLineInput = {
  /** The line's record type (`workorder.line`), `<short name>.<entity>`. */
  lineType: string;
  /** The line's UUIDv7 id; one line appears once in a request. */
  lineId: string;
  /** The line as the customer reads it. */
  label: string;
  /** Its amount in kuruş (a whole number, 0 or more), as the customer is quoted. */
  amount: number;
};

/** A request for the customer's approval (`request`). */
type RequestInput = {
  /** What the approval is for: the work order (`workorder.work_order`) or a quote. */
  subject: RecordRef;
  /** The customer (`party.account`), for the message log and the lists. */
  party?: RecordRef | null;
  /** With the one-time code, or without a code (the responder's name is then required). */
  mode: ApprovalMode;
  /**
   * How the request is made. With a code: `sms`, `whatsapp` or `email` (the code travels in the
   * message). Without one, any channel; a message channel with a `recipient` sends the list
   * without a code (an e-mailed PDF), `phone` and `in_person` send nothing.
   */
  channel: ApprovalChannel;
  /**
   * A phone number or an e-mail address: required with a code. A Turkish number in any usual
   * form ("0532 123 45 67", "+90 532 …", "532 …") is kept in E.164; anything else is refused.
   */
  recipient?: string | null;
  /** A consumer (`BIREYSEL`, the default) or a merchant (`TACIR`), for the message family. */
  recipientType?: RecipientType | null;
  /** The lines, in the order the message numbers them: at least one. */
  lines: readonly RequestLineInput[];
  /** `TRY`, the only currency of this version. */
  currency?: "TRY";
  note?: string | null;
  /** Files handed to the message (the photo of the extra work, the PDF list); not stored here. */
  attachments?: readonly MessageAttachment[];
};

/** What a new request changes from the one it replaces (`reissue`); the rest is copied. */
type ReissueInput = {
  mode?: ApprovalMode;
  channel?: ApprovalChannel;
  recipient?: string | null;
  recipientType?: RecipientType | null;
  note?: string | null;
  attachments?: readonly MessageAttachment[];
};

/** The answer for one line of the request. */
type LineDecisionInput = {
  /** The line's id as the request has it (`RequestLineInput.lineId`). */
  lineId: string;
  outcome: LineOutcome;
  /**
   * The approved part in kuruş, required for `partial` (more than 0, less than the line's
   * amount). For `approved` it is the line's amount, for `rejected` and `deferred` 0: leave it
   * out, or give exactly that.
   */
  approvedAmount?: number;
  note?: string | null;
};

/** A file or a text to keep with an answer. */
type EvidenceInput =
  | {
      kind: "file";
      /**
       * The stored file's SHA-256 (64 lower-case hex characters): store it with
       * `@handijitcom/domain-attachment` first, which carries the file to other computers.
       */
      fileHash: string;
      fileName: string;
      /** `image/jpeg`, `application/pdf`, `message/rfc822` … */
      mediaType: string;
    }
  | {
      kind: "text";
      /** A reply transcribed ("1 ve 3 olur, 2 sonra"), what was said on the phone. */
      text: string;
    };

/** What every answer records. */
type ResultInput = {
  /** Where the answer came from. */
  replyChannel: ApprovalChannel;
  /** Who answered: required without a code. */
  responderName?: string | null;
  /** How the responder was reached (a phone number, an address). */
  responderContact?: string | null;
  /**
   * When the customer answered (ISO 8601 UTC, `2026-11-13T09:05:00.000Z`): not before the
   * request, not after now. Default: now.
   */
  respondedAt?: string | null;
  /** One answer for every line of the request. */
  lines: readonly LineDecisionInput[];
  note?: string | null;
  evidence?: readonly EvidenceInput[];
};

/** An answer to a request made with a code (`recordCoded`). */
type CodedResultInput = ResultInput & {
  /** The code the customer sent or said; spaces and dashes are ignored. */
  code: string;
};

/** An answer to a request made without a code (`recordCodeless`). */
type CodelessResultInput = ResultInput & {
  responderName: string;
};

/** A filter of `list`. */
type RequestListInput = {
  /** One status or several; default every status. */
  status?: ApprovalStatus | readonly ApprovalStatus[];
  /** The requests of one record (a work order). */
  subject?: RecordRef;
  /** The requests of one customer. */
  party?: RecordRef;
  /** Oldest first (`asc`, the default: the longest waiting on top) or newest first. */
  order?: "asc" | "desc";
  /** Rows of the page, at most 500; default 100. */
  limit?: number;
  offset?: number;
};

export type {
  CodedResultInput,
  CodelessResultInput,
  EvidenceInput,
  LineDecisionInput,
  ReissueInput,
  RequestInput,
  RequestLineInput,
  RequestListInput,
  ResultInput,
};
