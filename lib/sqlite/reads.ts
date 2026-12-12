import type { SqlConnection, SqlValue } from "@handijitcom/data/sqlite";
import { asKurus } from "@handijitcom/decimal";

import {
  LIMITS,
  MAX_WRONG_ATTEMPTS,
  STATUSES,
  statusOf,
} from "@handijitcom/domain-customer-approval";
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
  EvidenceId,
  EvidenceKind,
  LineAnswer,
  LineOutcome,
  RecipientType,
  RecordRef,
  RequestId,
  RequestLineId,
  RequestListInput,
  ResultId,
  ResultLineId,
  WithdrawalId,
} from "@handijitcom/domain-customer-approval";

/** A request row as the table keeps it. */
type RequestRow = {
  id: string;
  created_at: string;
  subject_type: string;
  subject_id: string;
  party_type: string | null;
  party_id: string | null;
  mode: ApprovalMode;
  channel: ApprovalChannel;
  recipient: string | null;
  recipient_type: RecipientType | null;
  amount: number;
  currency: "TRY";
  code_hash: string | null;
  expires_at: string | null;
  supersedes_id: string | null;
  note: string | null;
  created_by: string | null;
};

type LineRow = {
  id: string;
  position: number;
  line_type: string;
  line_id: string;
  label: string;
  amount: number;
};

type ResultRow = {
  id: string;
  request_id: string;
  created_at: string;
  mode: ApprovalMode;
  code_verified: number;
  reply_channel: ApprovalChannel;
  responder_name: string | null;
  responder_contact: string | null;
  responded_at: string;
  approved_amount: number;
  note: string | null;
  created_by: string | null;
};

type EvidenceRow = {
  id: string;
  result_id: string;
  created_at: string;
  created_by: string | null;
  kind: EvidenceKind;
  file_hash: string | null;
  file_name: string | null;
  media_type: string | null;
  text: string | null;
};

/** The module's reads over one connection. */
type Reads = {
  readonly requestRow: (id: string) => RequestRow | undefined;
  readonly view: (row: RequestRow, now: string) => ApprovalRequest;
  readonly resultRequestId: (resultId: string) => string | undefined;
  readonly evidenceByIds: (ids: readonly string[]) => ApprovalEvidence[];
  readonly list: (input: RequestListInput, now: string) => ApprovalRequestPage;
  readonly counts: (now: string) => Record<ApprovalStatus, number>;
  readonly lineHistory: (lineId: string) => LineAnswer[];
};

const ref = (type: string | null, id: string | null): RecordRef | null =>
  type === null || id === null ? null : { type, id };

/**
 * Where a request stands, in SQL, at the instant bound as the first parameter: the same order as
 * `statusOf` (answered, withdrawn, superseded, locked, expired, pending).
 */
const STATUS_SQL = `CASE
    WHEN EXISTS (SELECT 1 FROM customerapproval_result x WHERE x.request_id = r.id) THEN 'answered'
    WHEN EXISTS (SELECT 1 FROM customerapproval_withdrawal w WHERE w.request_id = r.id) THEN 'withdrawn'
    WHEN EXISTS (SELECT 1 FROM customerapproval_request n WHERE n.supersedes_id = r.id) THEN 'superseded'
    WHEN r.mode = 'code' AND (SELECT COUNT(*) FROM customerapproval_attempt a WHERE a.request_id = r.id) >= ${MAX_WRONG_ATTEMPTS} THEN 'locked'
    WHEN r.mode = 'code' AND r.expires_at < ? THEN 'expired'
    ELSE 'pending'
  END`;

/** Every request with its status and its counts, at the instant bound as the first parameter. */
const SUMMARY_SQL = `SELECT r.id, r.created_at, r.created_by, r.subject_type, r.subject_id,
    r.party_type, r.party_id, r.mode, r.channel, r.amount, r.currency, r.expires_at,
    (SELECT COUNT(*) FROM customerapproval_request_line l WHERE l.request_id = r.id) AS line_count,
    (SELECT COUNT(*) FROM customerapproval_attempt a WHERE a.request_id = r.id) AS wrong_attempts,
    (SELECT MIN(x.created_at) FROM customerapproval_result x WHERE x.request_id = r.id) AS recorded_at,
    ${STATUS_SQL} AS status
  FROM customerapproval_request r`;

type SummaryRow = Omit<
  RequestRow,
  "recipient" | "recipient_type" | "code_hash" | "supersedes_id" | "note"
> & {
  line_count: number;
  wrong_attempts: number;
  recorded_at: string | null;
  status: ApprovalStatus;
};

const createReads = (db: SqlConnection): Reads => {
  const get = <T>(sql: string, ...params: SqlValue[]): T | undefined =>
    db.prepare(sql).get(...params) as T | undefined;
  const all = <T>(sql: string, ...params: SqlValue[]): T[] =>
    db.prepare(sql).all(...params) as T[];

  const requestRow = (id: string): RequestRow | undefined =>
    get<RequestRow>("SELECT * FROM customerapproval_request WHERE id = ?", id);

  const linesOf = (requestId: string): ApprovalRequestLine[] =>
    all<LineRow>(
      "SELECT * FROM customerapproval_request_line WHERE request_id = ? ORDER BY position, id",
      requestId
    ).map((line) => ({
      id: line.id as RequestLineId,
      position: line.position,
      lineType: line.line_type,
      lineId: line.line_id,
      label: line.label,
      amount: asKurus(line.amount),
    }));

  const evidenceView = (row: EvidenceRow): ApprovalEvidence => ({
    id: row.id as EvidenceId,
    resultId: row.result_id as ResultId,
    createdAt: row.created_at,
    createdBy: row.created_by,
    kind: row.kind,
    fileHash: row.file_hash,
    fileName: row.file_name,
    mediaType: row.media_type,
    text: row.text,
  });

  const evidenceOf = (resultId: string): ApprovalEvidence[] =>
    all<EvidenceRow>(
      "SELECT * FROM customerapproval_evidence WHERE result_id = ? ORDER BY created_at, id",
      resultId
    ).map(evidenceView);

  const evidenceByIds = (ids: readonly string[]): ApprovalEvidence[] =>
    ids.map((id) =>
      evidenceView(
        get<EvidenceRow>(
          "SELECT * FROM customerapproval_evidence WHERE id = ?",
          id
        ) as EvidenceRow
      )
    );

  const resultView = (
    row: ResultRow,
    lines: readonly ApprovalRequestLine[]
  ): ApprovalResult => {
    const byId = new Map(lines.map((line) => [line.id as string, line]));
    const resultLines = all<{
      id: string;
      request_line_id: string;
      outcome: LineOutcome;
      approved_amount: number;
      note: string | null;
    }>(
      "SELECT id, request_line_id, outcome, approved_amount, note FROM customerapproval_result_line WHERE result_id = ?",
      row.id
    )
      .map((line): ApprovalResultLine => {
        // A result line names a line of its own request (a foreign key the tables hold).
        const asked = byId.get(line.request_line_id) as ApprovalRequestLine;
        return {
          id: line.id as ResultLineId,
          requestLineId: asked.id,
          position: asked.position,
          lineType: asked.lineType,
          lineId: asked.lineId,
          label: asked.label,
          amount: asked.amount,
          outcome: line.outcome,
          approvedAmount: asKurus(line.approved_amount),
          note: line.note,
        };
      })
      .sort((a, b) => a.position - b.position);
    return {
      id: row.id as ResultId,
      requestId: row.request_id as RequestId,
      recordedAt: row.created_at,
      recordedBy: row.created_by,
      mode: row.mode,
      codeVerified: row.code_verified === 1,
      replyChannel: row.reply_channel,
      responderName: row.responder_name,
      responderContact: row.responder_contact,
      respondedAt: row.responded_at,
      approvedAmount: asKurus(row.approved_amount),
      note: row.note,
      lines: resultLines,
      evidence: evidenceOf(row.id),
    };
  };

  /** A request with everything that happened to it, read at `now`. */
  const view = (row: RequestRow, now: string): ApprovalRequest => {
    const lines = linesOf(row.id);
    const wrongAttempts = (
      get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM customerapproval_attempt WHERE request_id = ?",
        row.id
      ) as { n: number }
    ).n;
    // Two computers may each record an answer before their files meet; the first one counts.
    const resultRow = get<ResultRow>(
      "SELECT * FROM customerapproval_result WHERE request_id = ? ORDER BY created_at, id LIMIT 1",
      row.id
    );
    const withdrawalRow = get<{
      id: string;
      created_at: string;
      created_by: string | null;
      reason: string;
    }>(
      "SELECT id, created_at, created_by, reason FROM customerapproval_withdrawal WHERE request_id = ? ORDER BY created_at, id LIMIT 1",
      row.id
    );
    const successor = get<{ id: string }>(
      "SELECT id FROM customerapproval_request WHERE supersedes_id = ? ORDER BY created_at, id LIMIT 1",
      row.id
    );
    const withdrawal: ApprovalWithdrawal | null =
      withdrawalRow === undefined
        ? null
        : {
            id: withdrawalRow.id as WithdrawalId,
            createdAt: withdrawalRow.created_at,
            createdBy: withdrawalRow.created_by,
            reason: withdrawalRow.reason,
          };
    const status = statusOf({
      mode: row.mode,
      answered: resultRow !== undefined,
      withdrawn: withdrawal !== null,
      superseded: successor !== undefined,
      wrongAttempts,
      expiresAt: row.expires_at,
      now,
    });
    return {
      id: row.id as RequestId,
      createdAt: row.created_at,
      createdBy: row.created_by,
      subject: { type: row.subject_type, id: row.subject_id },
      party: ref(row.party_type, row.party_id),
      mode: row.mode,
      channel: row.channel,
      recipient: row.recipient,
      recipientType: row.recipient_type,
      amount: asKurus(row.amount),
      currency: row.currency,
      expiresAt: row.expires_at,
      supersedesId: row.supersedes_id as RequestId | null,
      note: row.note,
      lines,
      status,
      wrongAttempts,
      attemptsLeft:
        row.mode === "code"
          ? Math.max(0, MAX_WRONG_ATTEMPTS - wrongAttempts)
          : null,
      supersededBy: (successor?.id ?? null) as RequestId | null,
      withdrawal,
      result: resultRow === undefined ? null : resultView(resultRow, lines),
    };
  };

  const resultRequestId = (resultId: string): string | undefined =>
    get<{ request_id: string }>(
      "SELECT request_id FROM customerapproval_result WHERE id = ?",
      resultId
    )?.request_id;

  const summaryView = (row: SummaryRow): ApprovalRequestSummary => ({
    id: row.id as RequestId,
    createdAt: row.created_at,
    createdBy: row.created_by,
    subject: { type: row.subject_type, id: row.subject_id },
    party: ref(row.party_type, row.party_id),
    mode: row.mode,
    channel: row.channel,
    amount: asKurus(row.amount),
    currency: row.currency,
    expiresAt: row.expires_at,
    lineCount: row.line_count,
    status: row.status,
    wrongAttempts: row.wrong_attempts,
    recordedAt: row.recorded_at,
  });

  /** A page of requests matching a filter, read at `now`. */
  const list = (input: RequestListInput, now: string): ApprovalRequestPage => {
    const statuses =
      input.status === undefined
        ? []
        : typeof input.status === "string"
          ? [input.status]
          : [...input.status];
    for (const status of statuses)
      if (!STATUSES.includes(status))
        throw new TypeError(`list: unknown status "${String(status)}"`);
    const limit = input.limit ?? 100;
    const offset = input.offset ?? 0;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > LIMITS.page)
      throw new TypeError(
        `list: limit must be a whole number from 1 to ${LIMITS.page}`
      );
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new TypeError("list: offset must be a whole number, 0 or more");
    const order = input.order ?? "asc";
    if (order !== "asc" && order !== "desc")
      throw new TypeError('list: order must be "asc" or "desc"');
    const where: string[] = [];
    const params: SqlValue[] = [now];
    if (statuses.length > 0) {
      where.push(`status IN (${statuses.map(() => "?").join(", ")})`);
      params.push(...statuses);
    }
    for (const [prefix, value] of [
      ["subject", input.subject],
      ["party", input.party],
    ] as const) {
      if (value === undefined) continue;
      where.push(`${prefix}_type = ? AND ${prefix}_id = ?`);
      params.push(value.type, value.id);
    }
    const filtered = `SELECT * FROM (${SUMMARY_SQL}) ${
      where.length === 0 ? "" : `WHERE ${where.join(" AND ")}`
    }`;
    const total = (
      get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (${filtered})`,
        ...params
      ) as { n: number }
    ).n;
    const direction = order === "asc" ? "ASC" : "DESC";
    const rows = all<SummaryRow>(
      `${filtered} ORDER BY created_at ${direction}, id ${direction} LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    ).map(summaryView);
    return { rows, total };
  };

  /** How many requests stand in each status at `now`. */
  const counts = (now: string): Record<ApprovalStatus, number> => {
    const result = Object.fromEntries(
      STATUSES.map((status) => [status, 0])
    ) as Record<ApprovalStatus, number>;
    for (const row of all<{ status: ApprovalStatus; n: number }>(
      `SELECT status, COUNT(*) AS n FROM (${SUMMARY_SQL}) GROUP BY status`,
      now
    ))
      result[row.status] = row.n;
    return result;
  };

  /** The answers one line was given, newest first. */
  const lineHistory = (lineId: string): LineAnswer[] =>
    all<{
      request_id: string;
      result_id: string;
      line_type: string;
      line_id: string;
      outcome: LineOutcome;
      amount: number;
      approved_amount: number;
      responded_at: string;
      created_at: string;
    }>(
      `SELECT l.request_id, x.id AS result_id, l.line_type, l.line_id, o.outcome, l.amount,
              o.approved_amount, x.responded_at, x.created_at
         FROM customerapproval_request_line l
         JOIN customerapproval_result_line o ON o.request_line_id = l.id
         JOIN customerapproval_result x ON x.id = o.result_id
        WHERE l.line_id = ?
        ORDER BY x.created_at DESC, x.id DESC`,
      lineId
    ).map((row) => ({
      requestId: row.request_id as RequestId,
      resultId: row.result_id as ResultId,
      lineType: row.line_type,
      lineId: row.line_id,
      outcome: row.outcome,
      amount: asKurus(row.amount),
      approvedAmount: asKurus(row.approved_amount),
      respondedAt: row.responded_at,
      recordedAt: row.created_at,
    }));

  return {
    requestRow,
    view,
    resultRequestId,
    evidenceByIds,
    list,
    counts,
    lineHistory,
  };
};

export { createReads };
export type { RequestRow };
