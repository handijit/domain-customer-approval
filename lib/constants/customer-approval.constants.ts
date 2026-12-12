// The module's fixed rules and closed lists (service engine §5.2 `approval`: the code, its
// validity and the lock, the codeless mode). Each list is the set of values its column's CHECK
// allows.

/** Digits of the one-time code. */
const CODE_LENGTH = 6;

/** Hours a code stays valid after its request is made. */
const CODE_VALIDITY_HOURS = 72;

/** Wrong codes after which the request is locked and a new request is needed. */
const MAX_WRONG_ATTEMPTS = 5;

/**
 * How the customer is asked to answer: with the one-time code the request message carries
 * (`code`), or without a code, by phone, in person or by e-mail with the responder's name
 * written down (`codeless`).
 */
const MODES = ["code", "codeless"] as const;

/**
 * The channels a message goes through: the message family's own names
 * (`@handijitcom/connect-messaging`), so an adapter hands a message over as it is.
 */
const MESSAGE_CHANNELS = ["sms", "whatsapp", "email"] as const;

/** Every channel a request is made or answered through: the message channels, a call, a visit. */
const CHANNELS = [...MESSAGE_CHANNELS, "phone", "in_person"] as const;

/**
 * The answer for one line: approved in full, rejected, approved for part of its amount, or put
 * off to another time.
 */
const OUTCOMES = ["approved", "rejected", "partial", "deferred"] as const;

/**
 * Where a request stands, read at a moment:
 *
 * - `pending`: waiting for the customer's answer.
 * - `answered`: the answer is recorded; nothing about the request changes any more.
 * - `locked`: `MAX_WRONG_ATTEMPTS` wrong codes; a new request is needed.
 * - `expired`: the code's `CODE_VALIDITY_HOURS` passed; a new request is needed.
 * - `withdrawn`: taken back by the business before an answer.
 * - `superseded`: a newer request replaced it (a new code, another channel).
 */
const STATUSES = [
  "pending",
  "answered",
  "locked",
  "expired",
  "withdrawn",
  "superseded",
] as const;

/** What a piece of evidence is: a stored file (a photo, a signed form, a mail) or a text. */
const EVIDENCE_KINDS = ["file", "text"] as const;

/** Who a message goes to in İYS's terms, as the message family takes it. */
const RECIPIENT_TYPES = ["BIREYSEL", "TACIR"] as const;

/** The only currency of a request in this version (data contract §4: the column is written). */
const CURRENCY = "TRY";

/** Record types of the module for polymorphic references (data contract §2). */
const RECORD_TYPES = {
  request: "customerapproval.request",
  result: "customerapproval.result",
} as const;

/** Limits of an input. */
const LIMITS = {
  /** Lines in one request. */
  lines: 200,
  /** Characters of a line's label. */
  label: 300,
  /** Characters of a note or a withdrawal's reason. */
  note: 1000,
  /** Characters of a responder's name or contact. */
  responder: 200,
  /** Characters of a recipient (a phone number or an e-mail address). */
  recipient: 254,
  /** Characters of a record type (`<short name>.<entity>`). */
  recordType: 64,
  /** Evidence items in one call. */
  evidence: 20,
  /** Characters of a text evidence (a reply transcribed). */
  evidenceText: 4000,
  /** Characters of a file name or a media type. */
  fileName: 255,
  /** Attachments handed to one message. */
  attachments: 10,
  /** Rows of one list page. */
  page: 500,
} as const;

export {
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
};
