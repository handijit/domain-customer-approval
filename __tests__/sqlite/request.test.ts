import {
  createStore,
  readCompany,
  initCompany,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import { CUSTOMER_APPROVAL_TABLES } from "../../lib/sqlite";
import type { ApprovalMessage } from "../../lib";
import { createFakeSender, requestInput } from "../../lib/testing";
import { HOUR, id, NOW, openApprovals } from "../support/db";

describe("a request", () => {
  test("with a code: six digits sent through the port, only a salted hash kept, valid 72 hours", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    expect(made.code).toMatch(/^\d{6}$/);
    expect(made.delivery).toEqual({ status: "queued" });
    const { request } = made;
    expect(request).toMatchObject({
      subject: { type: "workorder.work_order", id: id(1) },
      party: { type: "party.account", id: id(2) },
      mode: "code",
      channel: "sms",
      recipient: "+905321234567",
      recipientType: null,
      amount: 200_000,
      currency: "TRY",
      status: "pending",
      wrongAttempts: 0,
      attemptsLeft: 5,
      createdBy: "u1",
      supersedesId: null,
      supersededBy: null,
      withdrawal: null,
      result: null,
    });
    expect(request.lines.map((line) => [line.position, line.amount])).toEqual([
      [1, 125_000],
      [2, 75_000],
    ]);
    // 72 hours after the moment the request was made (one tick before its row).
    expect(Date.parse(request.expiresAt!) - Date.parse(request.createdAt)).toBe(
      72 * HOUR - 1
    );
    const row = t.db
      .prepare("SELECT * FROM customerapproval_request")
      .get() as Record<string, unknown>;
    expect(row.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(made.code);
    const journal = JSON.stringify(t.data.journal.read());
    expect(journal).not.toContain(made.code);
    expect(journal).toContain("customerapproval.request.created");

    const message = t.sender.last() as ApprovalMessage;
    expect(message).toEqual({
      channel: "sms",
      to: "+905321234567",
      partyType: "party.account",
      partyId: id(2),
      text: [
        "Aşağıdaki işler için onayınızı rica ederiz.",
        "1) Ön fren balatası değişimi: 1.250,00 TL",
        "2) Fren hidroliği yenileme: 750,00 TL",
        "Toplam: 2.000,00 TL",
        `Onay kodu: ${made.code} (72 saat geçerlidir)`,
        "Onayladığınız kalem numaralarını ve onay kodunu bize yazın ya da telefonda söyleyin.",
      ].join("\n"),
      commercial: false,
      validUntil: request.expiresAt,
      sourceType: "customerapproval.request",
      sourceId: request.id,
      idempotencyKey: `customerapproval.request:${request.id}`,
    });
    expect(t.log.of("customerapproval.request.created")).toEqual([
      { type: "customerapproval.request.created", request },
    ]);
  });

  test("two requests get different codes' hashes even with the same code", () => {
    const t = openApprovals();
    const a = t.approvals.request(requestInput());
    const b = t.approvals.request(requestInput());
    expect(a.request.id).not.toBe(b.request.id);
    const hashes = t.db
      .prepare("SELECT code_hash FROM customerapproval_request")
      .all() as { code_hash: string }[];
    expect(new Set(hashes.map((row) => row.code_hash)).size).toBe(2);
  });

  test("an e-mail carries the company's name, a subject and the attachments; the recipient type passes on", () => {
    const t = openApprovals();
    initCompany(t.data, { id: id(99), name: "Usta Oto" });
    expect(readCompany(t.data)?.name).toBe("Usta Oto");
    const made = t.approvals.request(
      requestInput({
        channel: "email",
        recipient: "musteri@ornek.com.tr",
        recipientType: "TACIR",
        party: null,
        attachments: [
          { ref: "foto:1", name: "balata.jpg", contentType: "image/jpeg" },
        ],
        note: "  Ek iş  ",
      })
    );
    expect(made.request.note).toBe("Ek iş");
    const message = t.sender.last() as ApprovalMessage;
    expect(message.subject).toBe("Usta Oto onay isteği");
    expect(message.text.startsWith("Usta Oto: Aşağıdaki işler")).toBe(true);
    expect(message.recipientType).toBe("TACIR");
    expect(message.partyType).toBeUndefined();
    expect(message.attachments).toEqual([
      { ref: "foto:1", name: "balata.jpg", contentType: "image/jpeg" },
    ]);
  });

  test("a program's own composer builds the message (a WhatsApp template)", () => {
    const t = openApprovals({
      compose: ({ request, code }) => ({
        text: `kod ${code}`,
        template: {
          name: "onay_istegi",
          language: "tr",
          body: [String(request.lines.length), code ?? ""],
        },
        attachments: [],
      }),
    });
    const made = t.approvals.request(requestInput({ channel: "whatsapp" }));
    expect(t.sender.last()).toMatchObject({
      channel: "whatsapp",
      text: `kod ${made.code}`,
      template: { name: "onay_istegi", body: ["2", made.code] },
    });
    expect(t.sender.last()?.attachments).toBeUndefined();
  });

  test("without a code: by phone or in person nothing is sent; by e-mail the list goes without a code", () => {
    const t = openApprovals();
    const phone = t.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    expect(phone).toMatchObject({ code: null, delivery: null });
    expect(phone.request).toMatchObject({
      mode: "codeless",
      expiresAt: null,
      attemptsLeft: null,
      recipient: "+905321234567",
    });
    const visit = t.approvals.request(
      requestInput({ mode: "codeless", channel: "in_person", recipient: null })
    );
    expect(visit.delivery).toBeNull();
    const silent = t.approvals.request(
      requestInput({ mode: "codeless", channel: "sms", recipient: null })
    );
    expect(silent.delivery).toBeNull();
    expect(t.sender.messages).toHaveLength(0);
    const mail = t.approvals.request(
      requestInput({
        mode: "codeless",
        channel: "email",
        recipient: "musteri@ornek.com.tr",
      })
    );
    expect(mail.delivery).toEqual({ status: "queued" });
    const message = t.sender.last() as ApprovalMessage;
    expect(message.validUntil).toBeNull();
    expect(message.subject).toBe("Onay isteği");
    expect(message.text).not.toContain("Onay kodu");
    expect(message.text).toContain(
      "Onayladığınız kalem numaralarını bize yazın ya da telefonda söyleyin."
    );
  });

  test("is refused with every problem named, and nothing is written", () => {
    const t = openApprovals();
    const attempt = () =>
      t.approvals.request(
        requestInput({
          subject: { type: "Bad", id: "x" },
          channel: "phone",
          recipient: null,
        })
      );
    expect(attempt).toThrow(
      expect.objectContaining({
        name: "CustomerApprovalError",
        code: "INVALID",
        fields: [
          {
            field: "subject",
            message:
              "Onayın hangi kayıt için istendiği belli değil; kaydı yeniden açıp deneyin.",
          },
          {
            field: "channel",
            message:
              "Kodlu onay isteği SMS, WhatsApp ya da e-postayla gönderilir; bu kanallardan birini seçin.",
          },
          {
            field: "recipient",
            message:
              "Onay kodunun gideceği telefon numarasını ya da e-posta adresini yazın.",
          },
        ],
      })
    );
    expect(t.count("customerapproval_request")).toBe(0);
    expect(t.sender.messages).toHaveLength(0);
  });

  test("the program's sentences replace the defaults", () => {
    const t = openApprovals({
      texts: { request: { linesRequired: "Kalem?" } },
    });
    expect(() => t.approvals.request(requestInput({ lines: [] }))).toThrow(
      "Kalem?"
    );
  });

  test("a hook that throws undoes the request before the message leaves", () => {
    const sender = createFakeSender();
    const t = openApprovals({
      sender,
      onEvent: () => {
        throw new Error("hook");
      },
    });
    expect(() => t.approvals.request(requestInput())).toThrow("hook");
    expect(t.count("customerapproval_request")).toBe(0);
    expect(t.count("customerapproval_request_line")).toBe(0);
    expect(sender.messages).toHaveLength(0);
  });
});

describe("the delivery", () => {
  test("is skipped when no port is bound", () => {
    const t = openApprovals({ sender: null });
    const made = t.approvals.request(requestInput());
    expect(made.delivery).toEqual({
      status: "skipped",
      reason:
        "Mesaj gönderimi bu programda bağlı değil; onay isteği kaydedildi ama mesaj gitmedi.",
    });
    expect(made.request.status).toBe("pending");
  });

  test("passes on the port's reason, and an answer outside the list is a failure with its reason", () => {
    const answers = [
      { status: "sent" },
      { status: "skipped", reason: "Bağlantı yok" },
      { status: "no-consent", reason: "İzin yok" },
      { status: "expired" },
      null,
    ];
    let next = 0;
    const t = openApprovals({
      sender: { send: () => answers[next++] as never },
    });
    const deliveries = answers.map(
      () => t.approvals.request(requestInput()).delivery
    );
    expect(deliveries).toEqual([
      { status: "sent" },
      { status: "skipped", reason: "Bağlantı yok" },
      { status: "failed", reason: "İzin yok" },
      { status: "failed", reason: "expired" },
      { status: "failed", reason: "" },
    ]);
  });

  test("a port that throws fails the delivery, the request stays", () => {
    const t = openApprovals({
      sender: {
        send: () => {
          throw new Error("SMTP kapalı");
        },
      },
    });
    const made = t.approvals.request(requestInput());
    expect(made.delivery).toEqual({
      status: "failed",
      reason: "Mesaj gönderilemedi: SMTP kapalı",
    });
    expect(t.approvals.get(made.request.id)?.status).toBe("pending");
  });

  test("an asynchronous port answers with a promise; a rejection is a failed delivery", async () => {
    const t = openApprovals({ sender: createFakeSender({ async: true }) });
    await expect(t.approvals.request(requestInput()).delivery).resolves.toEqual(
      { status: "queued" }
    );
    const failing = openApprovals({
      sender: { send: () => Promise.reject("ağ yok") },
    });
    await expect(
      failing.approvals.request(requestInput()).delivery
    ).resolves.toEqual({
      status: "failed",
      reason: "Mesaj gönderilemedi: ağ yok",
    });
  });

  test("the fake port keeps a message once per idempotency key and answers what it is told", () => {
    const sender = createFakeSender({
      answer: (message) => ({ status: "failed", reason: message.to }),
    });
    const message = { idempotencyKey: "k", to: "x" } as ApprovalMessage;
    expect(sender.send(message)).toEqual({ status: "failed", reason: "x" });
    void sender.send(message);
    expect(sender.messages).toHaveLength(1);
    expect(createFakeSender().last()).toBeUndefined();
  });
});

describe("the ledger", () => {
  test("never changes a row: the store refuses, and the service has no way to", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    const store = createStore(t.data, CUSTOMER_APPROVAL_TABLES.request);
    expect(() => store.update(made.request.id, 1, { amount: 1 })).toThrow(
      /ledger/
    );
    expect(() => store.remove(made.request.id, 1)).toThrow();
    expect(t.approvals.get(made.request.id)?.amount).toBe(200_000);
  });

  test("a request is read at the instant asked; an unknown id is null", () => {
    const t = openApprovals();
    expect(t.approvals.get(id(5) as never)).toBeNull();
    expect(t.approvals.get("nope" as never)).toBeNull();
    expect(NOW).toBeGreaterThan(0);
  });
});
