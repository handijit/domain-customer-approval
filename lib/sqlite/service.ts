import { isId, newId, toInstant } from "@handijitcom/data";
import type { FieldIssue } from "@handijitcom/data";
import { createStore, readCompany, sha256Hex } from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";

import {
  checkAnswer,
  checkEvidence,
  checkRequest,
  CODE_LENGTH,
  CODE_VALIDITY_HOURS,
  composeApprovalMessage,
  CustomerApprovalError,
  fillText,
  invalidFields,
  isMessageChannel,
  LIMITS,
  MAX_WRONG_ATTEMPTS,
  mergeCustomerApprovalTexts,
  normalizeCode,
  optionalText,
  RECORD_TYPES,
} from "@handijitcom/domain-customer-approval";
import type {
  ApprovalComposer,
  ApprovalDelivery,
  ApprovalEvidence,
  ApprovalMessage,
  ApprovalRequest,
  ApprovalRequestPage,
  ApprovalResult,
  ApprovalSender,
  ApprovalStatus,
  CheckedAnswer,
  CheckedEvidence,
  CheckedRequest,
  CodedResultInput,
  CodelessResultInput,
  CustomerApprovalEvent,
  CustomerApprovalTextOverrides,
  EvidenceInput,
  LineAnswer,
  ReissueInput,
  RequestId,
  RequestInput,
  RequestListInput,
  ResultId,
} from "@handijitcom/domain-customer-approval";

import { createReads } from "./reads";
import type { RequestRow } from "./reads";
import { CUSTOMER_APPROVAL_TABLES } from "./tables";

/** Options of `createCustomerApprovalService`. */
type CustomerApprovalServiceOptions = {
  /**
   * The outbound port the request's message leaves through, bound by the engine to the message
   * add-on (`@handijitcom/connect-messaging`). Without it a request is still written, its
   * delivery is `skipped` and the program shows the code returned once.
   */
  sender?: ApprovalSender | null;
  /** Builds the request's message; default `composeApprovalMessage`. */
  compose?: ApprovalComposer;
  /** The program's words over `CUSTOMER_APPROVAL_TEXTS`. */
  texts?: CustomerApprovalTextOverrides;
  /**
   * Told of every write inside its transaction (`@handijitcom/engine-kit`'s `events.emit` fits);
   * a throw undoes the write.
   */
  onEvent?: (event: CustomerApprovalEvent) => void;
};

/** What `request` and `reissue` answer. */
type RequestOutcome = {
  /** The request as written (`pending`). */
  readonly request: ApprovalRequest;
  /**
   * The one-time code, with a code; null without one. It is not stored (only its salted hash
   * is): this is the only copy, for a program that shows it once.
   */
  readonly code: string | null;
  /**
   * What the outbound port did with the message: a value from a synchronous port (the outbox in
   * the data process), a promise from an asynchronous one; null when no message was due (a
   * request without a code by phone or in person, or without a recipient).
   */
  readonly delivery: ApprovalDelivery | Promise<ApprovalDelivery> | null;
};

/** What `recordCoded` answers: the answer recorded, or a wrong code counted. */
type CodeEntryOutcome =
  | {
      readonly status: "recorded";
      readonly request: ApprovalRequest;
      readonly result: ApprovalResult;
    }
  | {
      readonly status: "wrong-code";
      readonly request: ApprovalRequest;
      /** Wrong codes still allowed; 0 once locked. */
      readonly attemptsLeft: number;
      /** Whether this wrong code locked the request (a new request is needed). */
      readonly locked: boolean;
      /** The sentence for the user. */
      readonly message: string;
    };

/** The customer's approval over one file (`createCustomerApprovalService`). */
type CustomerApprovalService = {
  /** Writes a request and sends its message through the outbound port. */
  readonly request: (input: RequestInput) => RequestOutcome;
  /**
   * A new request in place of a waiting, locked or expired one (a new code, another channel or
   * mode, a resend): the lines and the customer are copied, the old request is `superseded`.
   */
  readonly reissue: (
    requestId: RequestId,
    input?: ReissueInput
  ) => RequestOutcome;
  /** Records the answer to a request made with a code; a wrong code is counted and answered. */
  readonly recordCoded: (
    requestId: RequestId,
    input: CodedResultInput
  ) => CodeEntryOutcome;
  /** Records the answer to a request made without a code (the responder's name is required). */
  readonly recordCodeless: (
    requestId: RequestId,
    input: CodelessResultInput
  ) => ApprovalResult;
  /** Adds evidence to a recorded answer; nothing is ever removed. */
  readonly addEvidence: (
    resultId: ResultId,
    evidence: readonly EvidenceInput[]
  ) => ApprovalEvidence[];
  /** Takes back a request that was not answered, with the reason. */
  readonly withdraw: (requestId: RequestId, reason: string) => ApprovalRequest;
  /** A request with everything that happened to it; null when there is none. */
  readonly get: (requestId: RequestId) => ApprovalRequest | null;
  /** A page of requests (the approval queue: `{ status: "pending" }`, oldest first). */
  readonly list: (input?: RequestListInput) => ApprovalRequestPage;
  /** How many requests stand in each status now. */
  readonly counts: () => Record<ApprovalStatus, number>;
  /** The answers one line (a work order line's id) was given, newest first. */
  readonly lineHistory: (lineId: string) => LineAnswer[];
};

const HOUR = 3_600_000;
// The largest multiple of 10^6 below 2^32: a draw at or above it is drawn again, so every code
// is equally likely.
const CODE_SPACE = 10 ** CODE_LENGTH;
const DRAW_LIMIT = Math.floor(2 ** 32 / CODE_SPACE) * CODE_SPACE;

/** A uniformly random code of `CODE_LENGTH` digits from the platform's secure generator. */
const generateCode = (): string => {
  const draw = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(draw);
  while ((draw[0] as number) >= DRAW_LIMIT);
  return String((draw[0] as number) % CODE_SPACE).padStart(CODE_LENGTH, "0");
};

/** The code's hash, salted with its request's id: the same code of two requests differs. */
const codeHash = (requestId: string, code: string): string =>
  sha256Hex(`customerapproval.code.v1:${requestId}:${code}`);

const DELIVERY_STATUSES = new Set(["queued", "sent", "skipped", "failed"]);

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { then?: unknown }).then === "function";

/**
 * The customer's approval over one file's data context, `migrateCustomerApprovalSchema` having
 * run. Every write goes through `@handijitcom/data`'s record store (common columns, the journal) in
 * the context's transaction, adds an audit event to the journal and tells `onEvent` inside it;
 * a refusal is a `CustomerApprovalError` and writes nothing.
 */
const createCustomerApprovalService = (
  context: DataContext,
  options: CustomerApprovalServiceOptions = {}
): CustomerApprovalService => {
  const texts = mergeCustomerApprovalTexts(options.texts);
  const compose = options.compose ?? composeApprovalMessage;
  const sender = options.sender ?? null;
  const reads = createReads(context.db);
  const T = CUSTOMER_APPROVAL_TABLES;
  const stores = {
    request: createStore(context, T.request),
    requestLine: createStore(context, T.requestLine),
    attempt: createStore(context, T.attempt),
    result: createStore(context, T.result),
    resultLine: createStore(context, T.resultLine),
    evidence: createStore(context, T.evidence),
    withdrawal: createStore(context, T.withdrawal),
  };
  const emit = (event: CustomerApprovalEvent): void => options.onEvent?.(event);
  const audit = (
    type: CustomerApprovalEvent["type"],
    table: string,
    rowId: string,
    data: Readonly<Record<string, unknown>>
  ): void => {
    context.journal.event({ type, table, rowId, data });
  };

  const refuse = (issues: readonly FieldIssue[], fallback: string): void => {
    if (issues.length > 0) throw invalidFields(issues, fallback);
  };

  const requireRow = (requestId: string): RequestRow => {
    const row = isId(requestId) ? reads.requestRow(requestId) : undefined;
    if (row === undefined)
      throw new CustomerApprovalError(texts.request.notFound, "NOT_FOUND");
    return row;
  };

  /** Refuses a request that is not in one of `allowed` (`WRONG_STATUS`, `details.status`). */
  const ensureStatus = (
    request: ApprovalRequest,
    allowed: readonly ApprovalStatus[]
  ): void => {
    if (allowed.includes(request.status)) return;
    const message = fillText(
      texts.status[request.status as Exclude<ApprovalStatus, "pending">],
      { max: MAX_WRONG_ATTEMPTS, hours: CODE_VALIDITY_HOURS }
    );
    throw new CustomerApprovalError(message, "WRONG_STATUS", {
      details: { status: request.status },
    });
  };

  const failed = (error: unknown): ApprovalDelivery => ({
    status: "failed",
    reason: fillText(texts.delivery.portFailed, {
      reason: error instanceof Error ? error.message : String(error),
    }),
  });

  /** The port's answer as a delivery: an unknown status (`no-consent`) is a failure with its reason. */
  const asDelivery = (answer: unknown): ApprovalDelivery => {
    const value = (answer ?? {}) as { status?: unknown; reason?: unknown };
    const reason = typeof value.reason === "string" ? value.reason : undefined;
    if (typeof value.status === "string" && DELIVERY_STATUSES.has(value.status))
      return {
        status: value.status as ApprovalDelivery["status"],
        ...(reason === undefined ? {} : { reason }),
      };
    return {
      status: "failed",
      reason: reason ?? (typeof value.status === "string" ? value.status : ""),
    };
  };

  /** Hands the message to the port; a throw or a rejection is a failed delivery. */
  const deliver = (
    message: ApprovalMessage
  ): ApprovalDelivery | Promise<ApprovalDelivery> => {
    if (sender === null)
      return { status: "skipped", reason: texts.delivery.noSender };
    try {
      const answer = sender.send(message);
      return isPromiseLike(answer)
        ? Promise.resolve(answer).then(asDelivery, failed)
        : asDelivery(answer);
    } catch (error) {
      return failed(error);
    }
  };

  /** Writes a checked request, its lines and its audit event; sends its message last. */
  const insertRequest = (
    checked: CheckedRequest,
    supersedesId: string | null
  ): RequestOutcome => {
    const id = newId();
    const code = checked.mode === "code" ? generateCode() : null;
    const madeAt = context.now();
    const actor = context.actor();
    stores.request.insert({
      id,
      subject_type: checked.subject.type,
      subject_id: checked.subject.id,
      party_type: checked.party?.type ?? null,
      party_id: checked.party?.id ?? null,
      mode: checked.mode,
      channel: checked.channel,
      recipient: checked.recipient,
      recipient_type: checked.recipientType,
      amount: checked.amount,
      currency: "TRY",
      code_hash: code === null ? null : codeHash(id, code),
      expires_at:
        code === null
          ? null
          : toInstant(Date.parse(madeAt) + CODE_VALIDITY_HOURS * HOUR),
      supersedes_id: supersedesId,
      note: checked.note,
      created_by: actor,
    });
    checked.lines.forEach((line, index) => {
      stores.requestLine.insert({
        request_id: id,
        position: index + 1,
        line_type: line.lineType,
        line_id: line.lineId,
        label: line.label,
        amount: line.amount,
      });
    });
    audit("customerapproval.request.created", T.request.name, id, {
      subject: checked.subject,
      mode: checked.mode,
      channel: checked.channel,
      amount: checked.amount,
      lines: checked.lines.length,
      supersedesId,
    });
    const request = reads.view(requireRow(id), context.now());
    emit({ type: "customerapproval.request.created", request });
    const recipient = checked.recipient;
    if (recipient === null || !isMessageChannel(checked.channel))
      return { request, code, delivery: null };
    const company = readCompany(context);
    const composed = compose({
      request,
      code,
      companyName: company === null ? null : company.name,
      attachments: checked.attachments,
      texts,
    });
    const message: ApprovalMessage = {
      channel: checked.channel,
      to: recipient,
      ...(checked.recipientType === null
        ? {}
        : { recipientType: checked.recipientType }),
      ...(checked.party === null
        ? {}
        : { partyType: checked.party.type, partyId: checked.party.id }),
      ...(composed.subject === undefined ? {} : { subject: composed.subject }),
      text: composed.text,
      ...(composed.template === undefined
        ? {}
        : { template: composed.template }),
      ...(composed.attachments === undefined ||
      composed.attachments.length === 0
        ? {}
        : { attachments: composed.attachments }),
      commercial: false,
      validUntil: request.expiresAt,
      sourceType: RECORD_TYPES.request,
      sourceId: id,
      idempotencyKey: `${RECORD_TYPES.request}:${id}`,
    };
    return { request, code, delivery: deliver(message) };
  };

  const insertEvidence = (
    resultId: string,
    evidence: readonly CheckedEvidence[]
  ): string[] =>
    evidence.map(
      (item) =>
        stores.evidence.insert({
          result_id: resultId,
          kind: item.kind,
          file_hash: item.fileHash,
          file_name: item.fileName,
          media_type: item.mediaType,
          text: item.text,
          created_by: context.actor(),
        }).id as string
    );

  /** Writes a checked answer, its lines and evidence, its audit event and its event. */
  const insertResult = (
    row: RequestRow,
    checked: CheckedAnswer
  ): { request: ApprovalRequest; result: ApprovalResult } => {
    const resultId = stores.result.insert({
      request_id: row.id,
      mode: row.mode,
      code_verified: row.mode === "code",
      reply_channel: checked.replyChannel,
      responder_name: checked.responderName,
      responder_contact: checked.responderContact,
      responded_at: checked.respondedAt,
      approved_amount: checked.approvedAmount,
      note: checked.note,
      created_by: context.actor(),
    }).id as string;
    for (const decision of checked.decisions)
      stores.resultLine.insert({
        result_id: resultId,
        request_line_id: decision.requestLineId,
        outcome: decision.outcome,
        approved_amount: decision.approvedAmount,
        note: decision.note,
      });
    insertEvidence(resultId, checked.evidence);
    const request = reads.view(row, context.now());
    const result = request.result as ApprovalResult;
    audit("customerapproval.result.recorded", T.result.name, resultId, {
      requestId: row.id,
      subject: request.subject,
      mode: row.mode,
      replyChannel: checked.replyChannel,
      respondedAt: checked.respondedAt,
      approvedAmount: checked.approvedAmount,
      outcomes: Object.fromEntries(
        result.lines.map((line) => [line.lineId, line.outcome])
      ),
      evidence: checked.evidence.length,
    });
    emit({ type: "customerapproval.result.recorded", request, result });
    return { request, result };
  };

  /** Checks an answer to a request that is waiting for one; refuses anything else. */
  const prepareAnswer = (
    requestId: RequestId,
    input: CodedResultInput | CodelessResultInput,
    mode: "code" | "codeless"
  ): { row: RequestRow; request: ApprovalRequest; checked: CheckedAnswer } => {
    const row = requireRow(requestId);
    if (row.mode !== mode)
      throw new CustomerApprovalError(
        mode === "code" ? texts.answer.codeless : texts.answer.codeNeeded,
        "WRONG_STATUS",
        { details: { mode: row.mode } }
      );
    const now = context.now();
    const request = reads.view(row, now);
    ensureStatus(request, ["pending"]);
    const { issues, value } = checkAnswer(input, request, now, texts);
    refuse(issues, texts.answer.failed);
    return { row, request, checked: value as CheckedAnswer };
  };

  const request = (input: RequestInput): RequestOutcome => {
    const { issues, value } = checkRequest(input, texts);
    refuse(issues, texts.request.failed);
    return context.transaction(() =>
      insertRequest(value as CheckedRequest, null)
    );
  };

  const reissue = (
    requestId: RequestId,
    input: ReissueInput = {}
  ): RequestOutcome =>
    context.transaction(() => {
      const row = requireRow(requestId);
      const old = reads.view(row, context.now());
      ensureStatus(old, ["pending", "locked", "expired"]);
      const { issues, value } = checkRequest(
        {
          subject: old.subject,
          party: old.party,
          mode: input.mode ?? old.mode,
          channel: input.channel ?? old.channel,
          recipient:
            input.recipient === undefined ? old.recipient : input.recipient,
          recipientType:
            input.recipientType === undefined
              ? old.recipientType
              : input.recipientType,
          lines: old.lines.map((line) => ({
            lineType: line.lineType,
            lineId: line.lineId,
            label: line.label,
            amount: line.amount,
          })),
          note: input.note === undefined ? old.note : input.note,
          attachments: input.attachments ?? [],
        },
        texts
      );
      refuse(issues, texts.request.failed);
      return insertRequest(value as CheckedRequest, row.id);
    });

  const recordCoded = (
    requestId: RequestId,
    input: CodedResultInput
  ): CodeEntryOutcome =>
    context.transaction(() => {
      const { row, request, checked } = prepareAnswer(requestId, input, "code");
      const code = normalizeCode(input.code);
      if (code === null)
        throw invalidFields(
          [
            {
              field: "code",
              message:
                optionalText(input.code) === null
                  ? texts.answer.codeRequired
                  : texts.answer.codeMalformed,
            },
          ],
          texts.answer.failed
        );
      if (codeHash(row.id, code) === row.code_hash)
        return { status: "recorded", ...insertResult(row, checked) };
      stores.attempt.insert({
        request_id: row.id,
        created_by: context.actor(),
      });
      const wrongAttempts = request.wrongAttempts + 1;
      const attemptsLeft = Math.max(0, MAX_WRONG_ATTEMPTS - wrongAttempts);
      const locked = attemptsLeft === 0;
      audit("customerapproval.attempt.recorded", T.request.name, row.id, {
        wrongAttempts,
        locked,
      });
      emit({
        type: "customerapproval.attempt.recorded",
        requestId: row.id as RequestId,
        subject: request.subject,
        wrongAttempts,
        attemptsLeft,
        locked,
      });
      return {
        status: "wrong-code",
        request: reads.view(row, context.now()),
        attemptsLeft,
        locked,
        message: locked
          ? fillText(texts.answer.wrongCodeLocked, { max: MAX_WRONG_ATTEMPTS })
          : fillText(texts.answer.wrongCode, { left: attemptsLeft }),
      };
    });

  const recordCodeless = (
    requestId: RequestId,
    input: CodelessResultInput
  ): ApprovalResult =>
    context.transaction(() => {
      const { row, checked } = prepareAnswer(requestId, input, "codeless");
      return insertResult(row, checked).result;
    });

  const addEvidence = (
    resultId: ResultId,
    evidence: readonly EvidenceInput[]
  ): ApprovalEvidence[] =>
    context.transaction(() => {
      const requestId = isId(resultId)
        ? reads.resultRequestId(resultId)
        : undefined;
      if (requestId === undefined)
        throw new CustomerApprovalError(
          texts.evidence.resultNotFound,
          "NOT_FOUND"
        );
      const issues: FieldIssue[] = [];
      const checked = checkEvidence(evidence, texts, issues, {
        required: true,
      });
      refuse(issues, texts.evidence.failed);
      const added = reads.evidenceByIds(insertEvidence(resultId, checked));
      audit("customerapproval.evidence.added", T.result.name, resultId, {
        requestId,
        evidence: added.map((item) => item.id),
      });
      emit({
        type: "customerapproval.evidence.added",
        requestId: requestId as RequestId,
        resultId,
        evidence: added,
      });
      return added;
    });

  const withdraw = (requestId: RequestId, reason: string): ApprovalRequest =>
    context.transaction(() => {
      const row = requireRow(requestId);
      ensureStatus(reads.view(row, context.now()), [
        "pending",
        "locked",
        "expired",
      ]);
      const why = optionalText(reason);
      if (why === null || why.length > LIMITS.note)
        throw invalidFields(
          [
            {
              field: "reason",
              message:
                why === null
                  ? texts.withdraw.reasonRequired
                  : fillText(texts.request.noteTooLong, { max: LIMITS.note }),
            },
          ],
          texts.withdraw.reasonRequired
        );
      const withdrawalId = stores.withdrawal.insert({
        request_id: row.id,
        reason: why,
        created_by: context.actor(),
      }).id as string;
      audit(
        "customerapproval.request.withdrawn",
        T.withdrawal.name,
        withdrawalId,
        {
          requestId: row.id,
          reason: why,
        }
      );
      const request = reads.view(row, context.now());
      emit({ type: "customerapproval.request.withdrawn", request });
      return request;
    });

  return Object.freeze({
    request,
    reissue,
    recordCoded,
    recordCodeless,
    addEvidence,
    withdraw,
    get: (requestId: RequestId) => {
      const row = isId(requestId) ? reads.requestRow(requestId) : undefined;
      return row === undefined ? null : reads.view(row, context.now());
    },
    list: (input: RequestListInput = {}) => reads.list(input, context.now()),
    counts: () => reads.counts(context.now()),
    lineHistory: (lineId: string) => reads.lineHistory(lineId),
  });
};

export { createCustomerApprovalService };
export type {
  CodeEntryOutcome,
  CustomerApprovalService,
  CustomerApprovalServiceOptions,
  RequestOutcome,
};
