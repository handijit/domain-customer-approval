import { describe, expect, test } from "vitest";

import { requestInput, approveAll } from "../../lib/testing";
import { HOUR, id, openApprovals, otherThan } from "../support/db";

const codeless = { mode: "codeless", channel: "phone" } as const;

describe("evidence", () => {
  test("is added to an answer later and never removed; each addition is an audit event", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput(codeless));
    const result = t.approvals.recordCodeless(made.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: approveAll(made.request),
    });
    t.setActor(null);
    const added = t.approvals.addEvidence(result.id, [
      {
        kind: "file",
        fileHash: "b".repeat(64),
        fileName: " imzali-form.pdf ",
        mediaType: "application/pdf",
      },
    ]);
    expect(added).toMatchObject([
      {
        resultId: result.id,
        kind: "file",
        fileHash: "b".repeat(64),
        fileName: "imzali-form.pdf",
        mediaType: "application/pdf",
        text: null,
        createdBy: null,
      },
    ]);
    expect(t.approvals.get(made.request.id)?.result?.evidence).toEqual(added);
    expect(t.log.of("customerapproval.evidence.added")).toEqual([
      {
        type: "customerapproval.evidence.added",
        requestId: made.request.id,
        resultId: result.id,
        evidence: added,
      },
    ]);
  });

  test("is checked: a kind, a hash, a name, a type, a text, how many", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput(codeless));
    const result = t.approvals.recordCodeless(made.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: approveAll(made.request),
    });
    const fieldsOf = (evidence: unknown) => {
      try {
        t.approvals.addEvidence(result.id, evidence as never);
      } catch (error) {
        return (error as { fields: unknown[] }).fields;
      }
      throw new Error("not refused");
    };
    expect(fieldsOf([])).toEqual([
      { field: "evidence", message: "Eklenecek bir kanıt seçin." },
    ]);
    expect(fieldsOf("x")).toEqual([
      { field: "evidence", message: "Kanıt bir dosya ya da bir metin olmalı." },
    ]);
    expect(
      fieldsOf(Array.from({ length: 21 }, () => ({ kind: "text", text: "x" })))
    ).toEqual([
      { field: "evidence", message: "Bir seferde en çok 20 kanıt eklenir." },
    ]);
    expect(
      fieldsOf([
        null,
        { kind: "video" },
        { kind: "text", text: " " },
        { kind: "text", text: "x".repeat(4001) },
        { kind: "file", fileHash: "ABC", fileName: "", mediaType: " " },
      ])
    ).toEqual([
      {
        field: "evidence.0",
        message: "Kanıt bir dosya ya da bir metin olmalı.",
      },
      {
        field: "evidence.1",
        message: "Kanıt bir dosya ya da bir metin olmalı.",
      },
      { field: "evidence.2.text", message: "Kanıt metnini yazın." },
      {
        field: "evidence.3.text",
        message: "Kanıt metni en çok 4000 karakter olabilir.",
      },
      {
        field: "evidence.4.fileHash",
        message: "Kanıt dosyası tanınmadı; dosyayı yeniden ekleyin.",
      },
      {
        field: "evidence.4.fileName",
        message: "Kanıt dosyasının adı yok; dosyayı yeniden ekleyin.",
      },
      {
        field: "evidence.4.mediaType",
        message: "Kanıt dosyasının türü yok; dosyayı yeniden ekleyin.",
      },
    ]);
    expect(t.count("customerapproval_evidence")).toBe(0);
  });

  test("needs a recorded answer", () => {
    const t = openApprovals();
    for (const resultId of ["x", id(77)])
      expect(() =>
        t.approvals.addEvidence(resultId as never, [
          { kind: "text", text: "x" },
        ])
      ).toThrow(
        expect.objectContaining({
          code: "NOT_FOUND",
          message: "Yanıt bulunamadı; listeyi yenileyip yeniden seçin.",
        })
      );
  });
});

describe("withdrawing", () => {
  test("takes back a waiting, a locked or an expired request with its reason; then nothing answers it", () => {
    const t = openApprovals();
    const waiting = t.approvals.request(requestInput(codeless));
    const withdrawn = t.approvals.withdraw(
      waiting.request.id,
      "  İş emri iptal  "
    );
    expect(withdrawn).toMatchObject({
      status: "withdrawn",
      withdrawal: { reason: "İş emri iptal", createdBy: "u1" },
    });
    expect(t.log.of("customerapproval.request.withdrawn")[0]?.request).toEqual(
      withdrawn
    );
    expect(() =>
      t.approvals.recordCodeless(waiting.request.id, {
        responderName: "Ayşe",
        replyChannel: "phone",
        lines: approveAll(waiting.request),
      })
    ).toThrow("Bu onay isteği geri alındı.");
    expect(() => t.approvals.withdraw(waiting.request.id, "yine")).toThrow(
      expect.objectContaining({ details: { status: "withdrawn" } })
    );
    expect(() => t.approvals.reissue(waiting.request.id)).toThrow(
      expect.objectContaining({ code: "WRONG_STATUS" })
    );

    const coded = t.approvals.request(requestInput());
    t.advance(73 * HOUR);
    expect(t.approvals.withdraw(coded.request.id, "süresi doldu").status).toBe(
      "withdrawn"
    );
  });

  test("needs a reason of at most 1000 characters", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput(codeless));
    expect(() => t.approvals.withdraw(made.request.id, " ")).toThrow(
      expect.objectContaining({
        fields: [
          { field: "reason", message: "İsteği neden geri aldığınızı yazın." },
        ],
      })
    );
    expect(() =>
      t.approvals.withdraw(made.request.id, "x".repeat(1001))
    ).toThrow(
      expect.objectContaining({
        fields: [
          { field: "reason", message: "Not en çok 1000 karakter olabilir." },
        ],
      })
    );
    expect(t.count("customerapproval_withdrawal")).toBe(0);
  });
});

describe("a new request in place of an old one", () => {
  test("may change the mode: a locked coded request is taken by phone without a code", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    for (let i = 0; i < 5; i++)
      t.approvals.recordCoded(made.request.id, {
        code: otherThan(made.code),
        replyChannel: "sms",
        lines: approveAll(made.request),
      });
    const phone = t.approvals.reissue(made.request.id, {
      mode: "codeless",
      channel: "phone",
      recipientType: "TACIR",
    });
    expect(phone).toMatchObject({ code: null, delivery: null });
    expect(phone.request).toMatchObject({
      mode: "codeless",
      recipient: "+905321234567",
      recipientType: "TACIR",
      party: made.request.party,
      subject: made.request.subject,
    });
    // An answered request is not replaced; a superseded one neither.
    t.approvals.recordCodeless(phone.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: approveAll(phone.request),
    });
    expect(() => t.approvals.reissue(phone.request.id)).toThrow(
      expect.objectContaining({ details: { status: "answered" } })
    );
    expect(() => t.approvals.reissue(made.request.id)).toThrow(
      "Bu isteğin yerine yenisi gönderildi; yanıtı yeni isteğe girin."
    );
  });

  test("is checked like a new request", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput(codeless));
    expect(() =>
      t.approvals.reissue(made.request.id, { mode: "code", recipient: null })
    ).toThrow(expect.objectContaining({ code: "INVALID" }));
    expect(t.count("customerapproval_request")).toBe(1);
  });
});

describe("the queue", () => {
  const world = () => {
    const t = openApprovals();
    const workOrder = { type: "workorder.work_order", id: id(500) };
    const pending = t.approvals.request(requestInput({ subject: workOrder }));
    t.advance(1000);
    const answered = t.approvals.request(requestInput(codeless));
    t.approvals.recordCodeless(answered.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: [
        { lineId: answered.request.lines[0]!.lineId, outcome: "approved" },
        { lineId: answered.request.lines[1]!.lineId, outcome: "rejected" },
      ],
    });
    t.advance(1000);
    const withdrawn = t.approvals.request(
      requestInput({
        ...codeless,
        party: { type: "party.account", id: id(600) },
      })
    );
    t.approvals.withdraw(withdrawn.request.id, "vazgeçildi");
    t.advance(1000);
    const old = t.approvals.request(requestInput());
    const newer = t.approvals.reissue(old.request.id);
    return { t, workOrder, pending, answered, withdrawn, old, newer };
  };

  test("lists by status, record and customer, oldest first or newest first, a page at a time", () => {
    const { t, workOrder, pending, answered, withdrawn, old, newer } = world();
    const ids = (page: { rows: readonly { id: string }[] }) =>
      page.rows.map((row) => row.id);
    expect(ids(t.approvals.list())).toEqual([
      pending.request.id,
      answered.request.id,
      withdrawn.request.id,
      old.request.id,
      newer.request.id,
    ]);
    const queue = t.approvals.list({ status: "pending" });
    expect(queue.total).toBe(2);
    expect(queue.rows[0]).toEqual({
      id: pending.request.id,
      createdAt: pending.request.createdAt,
      createdBy: "u1",
      subject: workOrder,
      party: pending.request.party,
      mode: "code",
      channel: "sms",
      amount: 200_000,
      currency: "TRY",
      expiresAt: pending.request.expiresAt,
      lineCount: 2,
      status: "pending",
      wrongAttempts: 0,
      recordedAt: null,
    });
    expect(
      ids(
        t.approvals.list({ status: ["answered", "superseded"], order: "desc" })
      )
    ).toEqual([old.request.id, answered.request.id]);
    expect(t.approvals.list({ status: "answered" }).rows[0]?.recordedAt).toBe(
      t.approvals.get(answered.request.id)?.result?.recordedAt
    );
    expect(ids(t.approvals.list({ subject: workOrder }))).toEqual([
      pending.request.id,
    ]);
    expect(
      ids(t.approvals.list({ party: { type: "party.account", id: id(600) } }))
    ).toEqual([withdrawn.request.id]);
    expect(t.approvals.list({ limit: 2, offset: 2 })).toMatchObject({
      total: 5,
      rows: [{ id: withdrawn.request.id }, { id: old.request.id }],
    });
    t.advance(73 * HOUR);
    expect(ids(t.approvals.list({ status: "expired" }))).toEqual([
      pending.request.id,
      newer.request.id,
    ]);
  });

  test("counts each status, with the same rules as a single read", () => {
    const { t, pending, newer } = world();
    expect(t.approvals.counts()).toEqual({
      pending: 2,
      answered: 1,
      locked: 0,
      expired: 0,
      withdrawn: 1,
      superseded: 1,
    });
    for (let i = 0; i < 5; i++)
      t.approvals.recordCoded(newer.request.id, {
        code: otherThan(newer.code),
        replyChannel: "sms",
        lines: approveAll(newer.request),
      });
    t.advance(73 * HOUR);
    expect(t.approvals.counts()).toMatchObject({
      pending: 0,
      locked: 1,
      expired: 1,
    });
    for (const row of t.approvals.list().rows)
      expect(t.approvals.get(row.id)?.status).toBe(row.status);
    expect(t.approvals.get(pending.request.id)?.status).toBe("expired");
  });

  test("refuses a filter a program got wrong", () => {
    const { t } = world();
    expect(() => t.approvals.list({ status: "open" as never })).toThrow(
      TypeError
    );
    expect(() => t.approvals.list({ limit: 0 })).toThrow(TypeError);
    expect(() => t.approvals.list({ limit: 501 })).toThrow(TypeError);
    expect(() => t.approvals.list({ offset: -1 })).toThrow(TypeError);
    expect(() => t.approvals.list({ order: "up" as never })).toThrow(TypeError);
  });

  test("a line's history: every answer it was given, newest first", () => {
    const t = openApprovals();
    const first = t.approvals.request(requestInput(codeless));
    const lineId = first.request.lines[1]!.lineId;
    t.approvals.recordCodeless(first.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: [
        { lineId: first.request.lines[0]!.lineId, outcome: "approved" },
        { lineId, outcome: "deferred" },
      ],
    });
    t.advance(HOUR);
    const later = t.approvals.request(
      requestInput({ ...codeless, lines: [first.request.lines[1]!] })
    );
    t.approvals.recordCodeless(later.request.id, {
      responderName: "Ayşe",
      replyChannel: "in_person",
      lines: [{ lineId, outcome: "partial", approvedAmount: 50_000 }],
    });
    expect(
      t.approvals
        .lineHistory(lineId)
        .map((answer) => [
          answer.requestId,
          answer.outcome,
          answer.amount,
          answer.approvedAmount,
        ])
    ).toEqual([
      [later.request.id, "partial", 75_000, 50_000],
      [first.request.id, "deferred", 75_000, 0],
    ]);
    expect(t.approvals.lineHistory(id(404))).toEqual([]);
  });
});

describe("two computers' answers to one request", () => {
  test("both stay in the ledger; the first recorded counts", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput(codeless));
    const first = t.approvals.recordCodeless(made.request.id, {
      responderName: "Ayşe",
      replyChannel: "phone",
      lines: approveAll(made.request),
    });
    // Another computer's answer arrives with the sync package, written as its apply step would.
    const lineIds = t.db
      .prepare("SELECT id FROM customerapproval_request_line ORDER BY position")
      .all() as { id: string }[];
    const at = "2026-11-13T10:00:00.000Z";
    t.db
      .prepare(
        `INSERT INTO customerapproval_result (id, version, created_at, updated_at, request_id, mode, code_verified, reply_channel, responder_name, responded_at, approved_amount)
         VALUES (?, 1, ?, ?, ?, 'codeless', 0, 'phone', 'Mehmet', ?, 0)`
      )
      .run(id(900), at, at, made.request.id, at);
    for (const [index, line] of lineIds.entries())
      t.db
        .prepare(
          `INSERT INTO customerapproval_result_line (id, version, created_at, updated_at, result_id, request_line_id, outcome, approved_amount)
           VALUES (?, 1, ?, ?, ?, ?, 'rejected', 0)`
        )
        .run(id(901 + index), at, at, id(900), line.id);
    expect(t.approvals.get(made.request.id)?.result?.id).toBe(first.id);
    expect(t.count("customerapproval_result")).toBe(2);
  });
});
