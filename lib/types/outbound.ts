import type { CustomerApprovalTexts } from "../constants/texts.constants";
import type { ApprovalRequest, MessageChannel, RecipientType } from "./model";

/** A file handed to a message: the program's key of it, never the bytes (the family's shape). */
type MessageAttachment = {
  readonly ref: string;
  /** The file name the recipient sees. */
  readonly name: string;
  /** Its media type (`application/pdf`). */
  readonly contentType: string;
};

/** A WhatsApp template message: an approved template's name, language and parameters. */
type MessageTemplate = {
  readonly name: string;
  readonly language: string;
  /** Positional (`{{1}}` …) or named parameters of the body. */
  readonly body?: readonly string[] | Readonly<Record<string, string>>;
  /** The value of a text header's one parameter. */
  readonly headerText?: string;
};

/**
 * The request's message as the package hands it to the outbound port: a structural subset of
 * the message family's submit input (`@handijitcom/connect-messaging` `SubmitMessageInput`), so an
 * adapter passes it on as it is.
 */
type ApprovalMessage = {
  readonly channel: MessageChannel;
  /** A Turkish number in E.164 (`+905321234567`) or an e-mail address. */
  readonly to: string;
  readonly recipientType?: RecipientType;
  /** The customer's record (`party.account`), for the person's message log. Both or neither. */
  readonly partyType?: string;
  readonly partyId?: string;
  /** The e-mail's subject. */
  readonly subject?: string;
  /** The SMS text, the e-mail body, the text kept for a WhatsApp template. */
  readonly text: string;
  /** The WhatsApp template (the program's `compose` gives it; that channel needs one). */
  readonly template?: MessageTemplate;
  readonly attachments?: readonly MessageAttachment[];
  /** Always false: the request belongs to the service the customer asked for. */
  readonly commercial: false;
  /** After this instant the code is no longer accepted, so the message is pointless. */
  readonly validUntil: string | null;
  /** `customerapproval.request` and the request's id, for the program's message lists. */
  readonly sourceType: "customerapproval.request";
  readonly sourceId: string;
  /** One per request: a queue that sees it twice sends once. */
  readonly idempotencyKey: string;
};

/** What the port did with a message. */
type ApprovalDelivery = {
  /**
   * `queued`: in the program's outbox; `sent`: handed to the provider; `skipped`: not sent (no
   * port bound, no connector for the channel); `failed`: refused (a bad address, the port threw).
   */
  readonly status: "queued" | "sent" | "skipped" | "failed";
  /** Why it was skipped or failed, in the user's words. */
  readonly reason?: string;
};

/**
 * The outbound port the request's message leaves through. The package never depends on a
 * message package; the engine binds this to the message add-on (`connect-messaging`, data
 * contract §13), best to its outbox in the data process (`SyncMessageStore.submit`), so the
 * request and its message are written in one transaction. Without the add-on the program shows
 * or prints the code instead (`request` returns it once).
 */
type ApprovalSender = {
  readonly send: (
    message: ApprovalMessage
  ) => ApprovalDelivery | Promise<ApprovalDelivery>;
};

/** What a message is made of before the package adds where it goes. */
type ComposedMessage = {
  readonly text: string;
  readonly subject?: string;
  readonly template?: MessageTemplate;
  readonly attachments?: readonly MessageAttachment[];
};

/** What `compose` builds a message from. */
type ComposeInput = {
  /** The request as it was just written (its lines numbered). */
  readonly request: ApprovalRequest;
  /** The one-time code; null without a code. It is never stored: this is the only copy. */
  readonly code: string | null;
  /** The company's name from the file (`data_company.name`), when the file has one. */
  readonly companyName: string | null;
  /** The request's attachments (`RequestInput.attachments`). */
  readonly attachments: readonly MessageAttachment[];
  readonly texts: CustomerApprovalTexts;
};

/** Builds the request's message; the default lists the lines, the total and the code. */
type ApprovalComposer = (input: ComposeInput) => ComposedMessage;

export type {
  ApprovalComposer,
  ApprovalDelivery,
  ApprovalMessage,
  ApprovalSender,
  ComposedMessage,
  ComposeInput,
  MessageAttachment,
  MessageTemplate,
};
