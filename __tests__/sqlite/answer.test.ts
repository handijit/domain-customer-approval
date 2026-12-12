import { describe, expect, test } from "vitest";

import type { ApprovalRequest, LineDecisionInput } from "../../lib";
import { approveAll, requestInput } from "../../lib/testing";
import { HOUR, openApprovals, otherThan } from "../support/db";

const decisions = (request: ApprovalRequest): LineDecisionInput[] => [
  {
    lineId: request.lines[0]!.lineId,
    outcome: "partial",
    approvedAmount: 100_000,
  },
  { lineId: request.lines[1]!.lineId, outcome: "deferred", note: " kışa " },
];

describe("the code", () => {
  test("motor senaryo 2: five wrong codes lock the request; a new request takes the right code and keeps channel, responder and instant", () => {
    const t = openApprovals();
    const first = t.approvals.request(requestInput());
    const wrong = otherThan(first.code);
    const answers = [5, 4, 3, 2, 1].map(() =>
      t.approvals.recordCoded(first.request.id, {
        code: wrong,
        replyChannel: "sms",
        lines: approveAll(first.request),
      })
    );
    expect(
      answers.map((answer) =>
        answer.status === "wrong-code"
          ? [answer.attemptsLeft, answer.locked, answer.message]
          : null
      )
    ).toEqual([
      [4, false, "Onay kodu yanlış. 4 deneme hakkı kaldı."],
      [3, false, "Onay kodu yanlış. 3 deneme hakkı kaldı."],
      [2, false, "Onay kodu yanlış. 2 deneme hakkı kaldı."],
      [1, false, "Onay kodu yanlış. 1 deneme hakkı kaldı."],
      [
        0,
        true,
        "Onay kodu yanlış. 5 yanlış denemeden sonra istek kilitlendi; yeni onay isteği gönderin.",
      ],
    ]);
    expect(answers.at(-1)?.request).toMatchObject({
      status: "locked",
      wrongAttempts: 5,
      attemptsLeft: 0,
    });
    expect(t.count("customerapproval_attempt")).toBe(5);
    expect(t.log.of("customerapproval.attempt.recorded").at(-1)).toMatchObject({
      wrongAttempts: 5,
      attemptsLeft: 0,
      locked: true,
    });
    // Even the right code is refused now.
    expect(() =>
      t.approvals.recordCoded(first.request.id, {
        code: first.code!,
        replyChannel: "sms",
        lines: approveAll(first.request),
      })
    ).toThrow(
      expect.objectContaining({
        code: "WRONG_STATUS",
        details: { status: "locked" },
        message:
          "5 kez yanlış kod girildiği için istek kilitlendi. Yeni onay isteği gönderin.",
      })
    );
    expect(t.count("customerapproval_attempt")).toBe(5);

    const second = t.approvals.reissue(first.request.id);
    expect(second.request.supersedesId).toBe(first.request.id);
    expect(second.code).toMatch(/^\d{6}$/);
    expect(t.approvals.get(first.request.id)).toMatchObject({
      status: "superseded",
      supersededBy: second.request.id,
    });
    t.setActor("u2");
    const answer = t.approvals.recordCoded(second.request.id, {
      code: ` ${second.code!.slice(0, 3)}-${second.code!.slice(3)} `,
      replyChannel: "phone",
      responderName: "  Ayşe Yılmaz ",
      responderContact: "0532 123 45 67",
      respondedAt: second.request.createdAt,
      lines: approveAll(second.request),
    });
    if (answer.status !== "recorded") throw new Error("not recorded");
    expect(answer.result).toMatchObject({
      requestId: second.request.id,
      mode: "code",
      codeVerified: true,
      replyChannel: "phone",
      responderName: "Ayşe Yılmaz",
      responderContact: "0532 123 45 67",
      respondedAt: second.request.createdAt,
      recordedBy: "u2",
      approvedAmount: 200_000,
      evidence: [],
      note: null,
    });
    expect(answer.request.status).toBe("answered");
    // The answer stays as it was: a second answer is refused.
    expect(() =>
      t.approvals.recordCoded(second.request.id, {
        code: second.code!,
        replyChannel: "sms",
        lines: approveAll(second.request),
      })
    ).toThrow(
      expect.objectContaining({
        code: "WRONG_STATUS",
        details: { status: "answered" },
      })
    );
    expect(t.approvals.get(second.request.id)?.result).toEqual(answer.result);
    expect(t.count("customerapproval_result")).toBe(1);
  });

  test("expires 72 hours after the request: the code is refused and nothing is counted", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    t.advance(72 * HOUR - 10);
    expect(t.approvals.get(made.request.id)?.status).toBe("pending");
    t.advance(20);
    expect(t.approvals.get(made.request.id)?.status).toBe("expired");
    expect(() =>
      t.approvals.recordCoded(made.request.id, {
        code: made.code!,
        replyChannel: "sms",
        lines: approveAll(made.request),
      })
    ).toThrow(
      "Onay kodunun 72 saatlik süresi doldu. Yeni onay isteği gönderin."
    );
    expect(t.count("customerapproval_attempt")).toBe(0);
    // A new request for the same lines, by e-mail this time.
    const again = t.approvals.reissue(made.request.id, {
      channel: "email",
      recipient: "musteri@ornek.com.tr",
      note: "yeniden",
    });
    expect(again.request).toMatchObject({
      channel: "email",
      recipient: "musteri@ornek.com.tr",
      note: "yeniden",
      status: "pending",
      amount: 200_000,
    });
    expect(again.request.lines.map((line) => line.lineId)).toEqual(
      made.request.lines.map((line) => line.lineId)
    );
  });

  test("a malformed or missing code is refused without counting an attempt", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    for (const [code, message] of [
      ["12345", "Onay kodu altı rakamdan oluşur."],
      ["12a456", "Onay kodu altı rakamdan oluşur."],
      ["  ", "Müşterinin ilettiği altı haneli onay kodunu yazın."],
    ] as const)
      expect(() =>
        t.approvals.recordCoded(made.request.id, {
          code,
          replyChannel: "sms",
          lines: approveAll(made.request),
        })
      ).toThrow(
        expect.objectContaining({
          code: "INVALID",
          fields: [{ field: "code", message }],
        })
      );
    expect(t.count("customerapproval_attempt")).toBe(0);
  });

  test("an answer that is not valid is refused before the code is looked at", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    expect(() =>
      t.approvals.recordCoded(made.request.id, {
        code: otherThan(made.code),
        replyChannel: "fax" as never,
        lines: approveAll(made.request),
      })
    ).toThrow(expect.objectContaining({ code: "INVALID" }));
    expect(t.count("customerapproval_attempt")).toBe(0);
  });

  test("a wrong code is answered, not thrown: the attempt stays inside the caller's transaction", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    const outcome = t.data.transaction(() =>
      t.approvals.recordCoded(made.request.id, {
        code: otherThan(made.code),
        replyChannel: "sms",
        lines: approveAll(made.request),
      })
    );
    expect(outcome.status).toBe("wrong-code");
    expect(t.count("customerapproval_attempt")).toBe(1);
    expect(
      t.data.journal
        .read({ table: "customerapproval_request" })
        .filter((entry) => entry.op === "event")
        .map((entry) => entry.changes.event)
    ).toEqual([
      "customerapproval.request.created",
      "customerapproval.attempt.recorded",
    ]);
  });

  test("a code for a request without one, and an answer without a code for one with it, are refused", () => {
    const t = openApprovals();
    const coded = t.approvals.request(requestInput());
    const codeless = t.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    expect(() =>
      t.approvals.recordCoded(codeless.request.id, {
        code: "123456",
        replyChannel: "phone",
        lines: approveAll(codeless.request),
      })
    ).toThrow(
      expect.objectContaining({
        code: "WRONG_STATUS",
        details: { mode: "codeless" },
        message: "Bu istek kodsuz yapıldı; yanıtı kodsuz kaydedin.",
      })
    );
    expect(() =>
      t.approvals.recordCodeless(coded.request.id, {
        responderName: "Ayşe",
        replyChannel: "phone",
        lines: approveAll(coded.request),
      })
    ).toThrow(
      expect.objectContaining({
        code: "WRONG_STATUS",
        details: { mode: "code" },
      })
    );
  });

  test("an unknown request is NOT_FOUND", () => {
    const t = openApprovals();
    expect(() =>
      t.approvals.recordCoded("x" as never, {
        code: "123456",
        replyChannel: "sms",
        lines: [],
      })
    ).toThrow(
      expect.objectContaining({
        code: "NOT_FOUND",
        message: "Onay isteği bulunamadı; listeyi yenileyip yeniden seçin.",
      })
    );
  });
});

describe("an answer without a code", () => {
  test("V03: the responder's name is required; the line results, the channel, the instant and the user are kept", () => {
    const t = openApprovals();
    const made = t.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    expect(() =>
      t.approvals.recordCodeless(made.request.id, {
        responderName: " ",
        replyChannel: "phone",
        lines: decisions(made.request),
      })
    ).toThrow(
      expect.objectContaining({
        code: "INVALID",
        fields: [
          {
            field: "responderName",
            message: "Yanıtlayan kişinin adını yazın.",
          },
        ],
      })
    );
    t.advance(HOUR);
    const respondedAt = new Date(
      Date.parse(made.request.createdAt) + 60_000
    ).toISOString();
    const result = t.approvals.recordCodeless(made.request.id, {
      responderName: "Mehmet Kaya",
      replyChannel: "in_person",
      respondedAt,
      note: "Ön balatayı indirimli istedi",
      lines: decisions(made.request),
      evidence: [
        {
          kind: "file",
          fileHash: "a".repeat(64),
          fileName: "imza.jpg",
          mediaType: "image/jpeg",
        },
        { kind: "text", text: " 1 olur ama 1.000 TL, 2 sonra " },
      ],
    });
    expect(result).toMatchObject({
      mode: "codeless",
      codeVerified: false,
      replyChannel: "in_person",
      responderName: "Mehmet Kaya",
      responderContact: null,
      respondedAt,
      recordedBy: "u1",
      approvedAmount: 100_000,
      note: "Ön balatayı indirimli istedi",
    });
    expect(result.recordedAt > respondedAt).toBe(true);
    expect(
      result.lines.map((line) => [
        line.position,
        line.outcome,
        line.amount,
        line.approvedAmount,
        line.note,
      ])
    ).toEqual([
      [1, "partial", 125_000, 100_000, null],
      [2, "deferred", 75_000, 0, "kışa"],
    ]);
    expect(
      result.evidence.map((item) => [item.kind, item.fileName, item.text])
    ).toEqual([
      ["file", "imza.jpg", null],
      ["text", null, "1 olur ama 1.000 TL, 2 sonra"],
    ]);
    const [event] = t.log.of("customerapproval.result.recorded");
    expect(event?.result).toEqual(result);
    expect(event?.request.status).toBe("answered");
    const audit = t.data.journal
      .read({ table: "customerapproval_result" })
      .find((entry) => entry.op === "event");
    expect(audit?.changes).toMatchObject({
      event: "customerapproval.result.recorded",
    });
    // A second answer is refused: the ledger keeps the first.
    expect(() =>
      t.approvals.recordCodeless(made.request.id, {
        responderName: "Başkası",
        replyChannel: "phone",
        lines: approveAll(made.request),
      })
    ).toThrow(
      "Bu isteğin yanıtı kaydedildi; yanıt sonradan değiştirilemez. Değişiklik için yeni onay isteği açın."
    );
  });

  test("checks every line once, the amounts against the outcome, the instant and the lengths", () => {
    const t = openApprovals();
    const made = t.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    const [a, b] = made.request.lines.map((line) => line.lineId) as [
      string,
      string,
    ];
    const fieldsOf = (input: Record<string, unknown>) => {
      try {
        t.approvals.recordCodeless(made.request.id, {
          responderName: "Ayşe",
          replyChannel: "phone",
          lines: [],
          ...input,
        } as never);
      } catch (error) {
        return (error as { fields: { field: string; message: string }[] })
          .fields;
      }
      throw new Error("not refused");
    };
    expect(fieldsOf({})).toEqual([
      {
        field: "lines",
        message: "Her kalem için bir sonuç seçin: 1, 2. kalemin sonucu yok.",
      },
    ]);
    expect(
      fieldsOf({
        lines: [
          { lineId: a, outcome: "approved", approvedAmount: 1 },
          { lineId: a, outcome: "approved" },
          {
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000ff",
            outcome: "approved",
          },
          null,
          { lineId: b, outcome: "maybe" },
        ],
      })
    ).toEqual([
      {
        field: "lines.0.approvedAmount",
        message: "1. kalemin onaylanan tutarı sonuçla uyuşmuyor.",
      },
      { field: "lines.1", message: "1. kalem için iki sonuç seçilmiş." },
      {
        field: "lines.2",
        message: "Yanıttaki bir kalem bu istekte yok; isteği yeniden açın.",
      },
      {
        field: "lines.3",
        message: "Yanıttaki bir kalem bu istekte yok; isteği yeniden açın.",
      },
      {
        field: "lines.4.outcome",
        message: "2. kalem için onay, ret, kısmi ya da erteleme seçin.",
      },
    ]);
    const partial = (approvedAmount: number | undefined) =>
      fieldsOf({
        lines: [
          { lineId: a, outcome: "partial", approvedAmount },
          { lineId: b, outcome: "rejected", approvedAmount: 0 },
        ],
      });
    for (const amount of [undefined, 0, 125_000, 1.5])
      expect(partial(amount)).toEqual([
        {
          field: "lines.0.approvedAmount",
          message:
            "1. kalemde kısmi onay tutarı sıfırdan büyük, kalem tutarından küçük olmalı.",
        },
      ]);
    expect(
      fieldsOf({
        lines: [
          { lineId: a, outcome: "rejected", approvedAmount: 5 },
          { lineId: b, outcome: "deferred", note: "x".repeat(1001) },
        ],
      })
    ).toEqual([
      {
        field: "lines.0.approvedAmount",
        message: "1. kalemin onaylanan tutarı sonuçla uyuşmuyor.",
      },
      { field: "lines.1.note", message: "Not en çok 1000 karakter olabilir." },
    ]);
    const ok = approveAll(made.request);
    expect(
      fieldsOf({
        lines: ok,
        replyChannel: "fax",
        responderName: "x".repeat(201),
        responderContact: "y".repeat(201),
        respondedAt: "dün",
        note: "z".repeat(1001),
      })
    ).toEqual([
      {
        field: "replyChannel",
        message: "Yanıtın hangi kanaldan geldiğini seçin.",
      },
      {
        field: "responderName",
        message: "Yanıtlayanın adı en çok 200 karakter olabilir.",
      },
      {
        field: "responderContact",
        message: "Yanıtlayanın iletişim bilgisi en çok 200 karakter olabilir.",
      },
      { field: "respondedAt", message: "Yanıt zamanı geçersiz." },
      { field: "note", message: "Not en çok 1000 karakter olabilir." },
    ]);
    expect(
      fieldsOf({ lines: ok, respondedAt: "2026-11-13T08:00:00.000Z" })
    ).toEqual([
      {
        field: "respondedAt",
        message: "Yanıt zamanı onay isteğinden önce olamaz.",
      },
    ]);
    expect(
      fieldsOf({ lines: ok, respondedAt: "2026-11-14T08:00:00.000Z" })
    ).toEqual([
      { field: "respondedAt", message: "Yanıt zamanı ileri bir an olamaz." },
    ]);
    expect(fieldsOf({ lines: "x" })).toEqual([
      {
        field: "lines",
        message: "Her kalem için bir sonuç seçin: 1, 2. kalemin sonucu yok.",
      },
    ]);
    expect(t.count("customerapproval_result")).toBe(0);
  });

  test("a coded answer may leave the responder out", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    const answer = t.approvals.recordCoded(made.request.id, {
      code: made.code!,
      replyChannel: "sms",
      lines: [
        {
          lineId: made.request.lines[0]!.lineId,
          outcome: "approved",
          approvedAmount: 125_000,
        },
        { lineId: made.request.lines[1]!.lineId, outcome: "rejected" },
      ],
    });
    expect(answer.status === "recorded" && answer.result).toMatchObject({
      responderName: null,
      approvedAmount: 125_000,
    });
  });
});
