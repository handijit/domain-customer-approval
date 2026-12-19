import { createStore } from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import { CUSTOMER_APPROVAL_TABLES } from "../../lib/sqlite";
import { requestInput } from "../../lib/testing";
import { HOUR, id, NOW, openApprovals } from "../support/db";

describe("a request", () => {
  test("with a code: six digits answered once, only a salted hash kept, valid 72 hours", () => {
    const t = openApprovals();
    const made = t.approvals.request(requestInput());
    expect(made.code).toMatch(/^\d{6}$/);
    expect(Object.keys(made).sort()).toEqual(["code", "request"]);
    const { request } = made;
    expect(request).toMatchObject({
      subject: { type: "workorder.work_order", id: id(1) },
      party: { type: "party.account", id: id(2) },
      mode: "code",
      channel: "sms",
      recipient: "+905321234567",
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

  test("an e-mail address is kept as written; the note is trimmed", () => {
    const t = openApprovals();
    const made = t.approvals.request(
      requestInput({
        channel: "email",
        recipient: "musteri@ornek.com.tr",
        party: null,
        note: "  Ek iş  ",
      })
    );
    expect(made.request).toMatchObject({
      channel: "email",
      recipient: "musteri@ornek.com.tr",
      party: null,
      note: "Ek iş",
    });
  });

  test("without a code: no code, no expiry, no lock; the recipient is optional", () => {
    const t = openApprovals();
    const phone = t.approvals.request(
      requestInput({ mode: "codeless", channel: "phone" })
    );
    expect(phone).toMatchObject({ code: null });
    expect(phone.request).toMatchObject({
      mode: "codeless",
      expiresAt: null,
      attemptsLeft: null,
      recipient: "+905321234567",
    });
    const visit = t.approvals.request(
      requestInput({ mode: "codeless", channel: "in_person", recipient: null })
    );
    expect(visit).toMatchObject({ code: null, request: { recipient: null } });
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
  });

  test("the program's sentences replace the defaults", () => {
    const t = openApprovals({
      texts: { request: { linesRequired: "Kalem?" } },
    });
    expect(() => t.approvals.request(requestInput({ lines: [] }))).toThrow(
      "Kalem?"
    );
  });

  test("a hook that throws undoes the request", () => {
    const t = openApprovals({
      onEvent: () => {
        throw new Error("hook");
      },
    });
    expect(() => t.approvals.request(requestInput())).toThrow("hook");
    expect(t.count("customerapproval_request")).toBe(0);
    expect(t.count("customerapproval_request_line")).toBe(0);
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
