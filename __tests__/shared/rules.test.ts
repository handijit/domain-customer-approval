import { describe, expect, test } from "vitest";

import {
  checkRequest,
  composeApprovalMessage,
  CUSTOMER_APPROVAL_TEXTS,
  CustomerApprovalError,
  fillText,
  invalidFields,
  isCustomerApprovalError,
  isMessageChannel,
  isRecordType,
  mergeCustomerApprovalTexts,
  normalizeCode,
  reviveCustomerApprovalError,
  statusOf,
} from "../../lib";
import type { ApprovalRequest, RequestInput } from "../../lib";
import { requestInput } from "../../lib/testing";

const texts = mergeCustomerApprovalTexts();
const fieldsOf = (input: Partial<RequestInput>) =>
  checkRequest({ ...requestInput(), ...input } as RequestInput, texts).issues;

describe("the code", () => {
  test("is six digits; spaces, dashes and dots are ignored", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode(" 012 345 ")).toBe("012345");
    expect(normalizeCode("12-34.56")).toBe("123456");
    for (const bad of ["12345", "1234567", "12345a", "", 123456, null])
      expect(normalizeCode(bad)).toBeNull();
  });
});

describe("where a request stands", () => {
  const base = {
    mode: "code" as const,
    answered: false,
    withdrawn: false,
    superseded: false,
    wrongAttempts: 0,
    expiresAt: "2026-11-16T09:00:00.000Z",
    now: "2026-11-13T09:00:00.000Z",
  };
  test("answered before withdrawn before superseded before locked before expired", () => {
    expect(statusOf(base)).toBe("pending");
    expect(statusOf({ ...base, now: base.expiresAt })).toBe("pending");
    expect(statusOf({ ...base, now: "2026-11-16T09:00:00.001Z" })).toBe(
      "expired"
    );
    expect(
      statusOf({ ...base, wrongAttempts: 5, now: "2026-11-17T00:00:00.000Z" })
    ).toBe("locked");
    expect(statusOf({ ...base, wrongAttempts: 4 })).toBe("pending");
    expect(statusOf({ ...base, superseded: true, wrongAttempts: 5 })).toBe(
      "superseded"
    );
    expect(statusOf({ ...base, withdrawn: true, superseded: true })).toBe(
      "withdrawn"
    );
    expect(statusOf({ ...base, answered: true, withdrawn: true })).toBe(
      "answered"
    );
  });
  test("without a code a request neither locks nor expires", () => {
    expect(
      statusOf({
        ...base,
        mode: "codeless",
        wrongAttempts: 9,
        expiresAt: null,
        now: "2030-01-01T00:00:00.000Z",
      })
    ).toBe("pending");
    expect(statusOf({ ...base, expiresAt: null })).toBe("pending");
  });
});

describe("a request's check", () => {
  test("keeps a phone recipient in E.164 whatever form it was written in", () => {
    const kept = (recipient: string, channel = "sms") =>
      checkRequest(requestInput({ recipient, channel } as never), texts).value
        ?.recipient;
    for (const written of [
      "0532 123 45 67",
      " +90 532 123 45 67 ",
      "532 123 45 67",
      "05321234567",
      "+90 (532) 123-45-67",
      "0090 532 123 45 67",
    ])
      expect(kept(written), written).toBe("+905321234567");
    expect(kept("0212 123 45 67", "whatsapp")).toBe("+902121234567");
    expect(
      checkRequest(
        requestInput({
          mode: "codeless",
          channel: "phone",
          recipient: "532 1234567",
        }),
        texts
      ).value?.recipient
    ).toBe("+905321234567");
    expect(kept(" musteri@ornek.com.tr ", "email")).toBe(
      "musteri@ornek.com.tr"
    );
    expect(
      checkRequest(
        requestInput({
          mode: "codeless",
          channel: "in_person",
          recipient: " masada ",
        }),
        texts
      ).value?.recipient
    ).toBe("masada");
  });

  test("a valid request comes back as the tables keep it", () => {
    const { issues, value } = checkRequest(
      requestInput({
        recipient: " 0532 123 45 67 ",
        lines: [
          {
            lineType: "workorder.line",
            lineId: "0193a3c4-7e21-7a3b-9c4d-00000000000b",
            label: "  Balata ",
            amount: 0,
          },
        ],
        attachments: [{ ref: " r ", name: " n ", contentType: " t " }],
      }),
      texts
    );
    expect(issues).toEqual([]);
    expect(value).toMatchObject({
      recipient: "+905321234567",
      recipientType: null,
      amount: 0,
      lines: [{ label: "Balata", amount: 0 }],
      attachments: [{ ref: "r", name: "n", contentType: "t" }],
      note: null,
    });
  });

  test("names every field to correct", () => {
    expect(
      fieldsOf({
        party: { type: "party.account", id: "x" },
        mode: "maybe" as never,
        channel: "fax" as never,
        recipientType: "X" as never,
        currency: "USD" as never,
        note: "x".repeat(1001),
        attachments: [{ ref: "", name: "a", contentType: "b" }],
      }).map((issue) => issue.field)
    ).toEqual([
      "party",
      "mode",
      "channel",
      "recipientType",
      "currency",
      "note",
      "attachments",
    ]);
    expect(
      fieldsOf({ attachments: "x" as never }).map((issue) => issue.field)
    ).toEqual(["attachments"]);
    expect(
      fieldsOf({
        attachments: Array.from({ length: 11 }, () => ({
          ref: "r",
          name: "n",
          contentType: "t",
        })),
      })
    ).toHaveLength(1);
    expect(fieldsOf({ subject: null as never })[0]?.field).toBe("subject");
  });

  test("a recipient fits its channel", () => {
    expect(fieldsOf({ recipient: "12" })[0]?.message).toBe(
      "Telefon numarasını ya da e-posta adresini kontrol edin."
    );
    expect(fieldsOf({ recipient: "+90 (532) 123-45-67" })).toEqual([]);
    // A Turkish number in a form @handijitcom/tr's normalizePhone reads; nothing else.
    for (const recipient of ["1-2-3-4-5-6-7", "+1 202 555 0100", "444 1 444"])
      expect(fieldsOf({ recipient })).toHaveLength(1);
    expect(
      fieldsOf({ channel: "email", recipient: "musteri@ornek" })
    ).toHaveLength(1);
    expect(
      fieldsOf({ channel: "email", recipient: "musteri@ornek.com" })
    ).toEqual([]);
    expect(
      fieldsOf({ mode: "codeless", channel: "in_person", recipient: "masada" })
    ).toEqual([]);
    expect(
      fieldsOf({ channel: "fax" as never, recipient: "x" }).map((i) => i.field)
    ).toEqual(["channel"]);
    expect(
      fieldsOf({
        channel: "email",
        recipient: `${"a".repeat(250)}@b.com`,
      })
    ).toHaveLength(1);
  });

  test("the lines: at least one, at most 200, each once, with a label and an amount", () => {
    expect(fieldsOf({ lines: [] })[0]?.message).toBe(
      "Onay istenecek en az bir kalem seçin."
    );
    expect(fieldsOf({ lines: "x" as never })[0]?.field).toBe("lines");
    const line = requestInput().lines[0]!;
    expect(
      fieldsOf({
        lines: Array.from({ length: 201 }, () => line),
      })[0]?.message
    ).toBe("Bir onay isteğinde en çok 200 kalem olabilir.");
    expect(
      fieldsOf({
        lines: [
          line,
          line,
          {
            ...line,
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000aa",
            label: " ",
          },
          {
            ...line,
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000ab",
            label: "x".repeat(301),
          },
          {
            ...line,
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000ac",
            amount: -1,
          },
          {
            ...line,
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000ad",
            amount: 1.5,
          },
          { ...line, lineType: "WorkOrderLine" },
          null as never,
        ],
      })
    ).toEqual([
      { field: "lines.1", message: "2. kalem istekte iki kez var." },
      { field: "lines.2.label", message: "3. kalemin açıklamasını yazın." },
      {
        field: "lines.3.label",
        message: "4. kalemin açıklaması en çok 300 karakter olabilir.",
      },
      {
        field: "lines.4.amount",
        message:
          "5. kalemin tutarı geçersiz; sıfır ya da daha büyük bir tutar yazın.",
      },
      {
        field: "lines.5.amount",
        message:
          "6. kalemin tutarı geçersiz; sıfır ya da daha büyük bir tutar yazın.",
      },
      {
        field: "lines.6",
        message: "7. kalem tanınmadı; iş emrini yeniden açıp deneyin.",
      },
      {
        field: "lines.7",
        message: "8. kalem tanınmadı; iş emrini yeniden açıp deneyin.",
      },
    ]);
    expect(
      fieldsOf({
        lines: [
          { ...line, amount: Number.MAX_SAFE_INTEGER },
          {
            ...line,
            lineId: "0193a3c4-7e21-7a3b-9c4d-0000000000aa",
            amount: Number.MAX_SAFE_INTEGER,
          },
        ],
      })
    ).toEqual([{ field: "lines", message: "Kalemlerin toplamı çok büyük." }]);
  });

  test("record types and channels", () => {
    expect(isRecordType("workorder.work_order")).toBe(true);
    expect(isRecordType("workorder")).toBe(false);
    expect(isRecordType(`a.${"b".repeat(63)}`)).toBe(false);
    expect(isRecordType(7)).toBe(false);
    expect(isMessageChannel("email")).toBe(true);
    expect(isMessageChannel("phone")).toBe(false);
  });
});

describe("the default message", () => {
  const request = {
    channel: "sms",
    amount: 2_500,
    lines: [{ position: 1, label: "Silecek", amount: 2_500 }],
  } as unknown as ApprovalRequest;
  test("lists the lines, the total and the code; a program's sentences replace the defaults", () => {
    expect(
      composeApprovalMessage({
        request,
        code: "004213",
        companyName: null,
        attachments: [],
        texts,
      })
    ).toEqual({
      text: [
        "Aşağıdaki işler için onayınızı rica ederiz.",
        "1) Silecek: 25,00 TL",
        "Toplam: 25,00 TL",
        "Onay kodu: 004213 (72 saat geçerlidir)",
        "Onayladığınız kalem numaralarını ve onay kodunu bize yazın ya da telefonda söyleyin.",
      ].join("\n"),
    });
    const own = mergeCustomerApprovalTexts({
      message: { code: "Kod: {code}" },
    });
    expect(own.message.code).toBe("Kod: {code}");
    expect(own.message.total).toBe(CUSTOMER_APPROVAL_TEXTS.message.total);
    expect(
      composeApprovalMessage({
        request: { ...request, channel: "email" },
        code: null,
        companyName: "Usta",
        attachments: [{ ref: "r", name: "n", contentType: "t" }],
        texts: own,
      })
    ).toMatchObject({
      subject: "Usta onay isteği",
      attachments: [{ ref: "r" }],
    });
  });
});

describe("the sentences and the refusal", () => {
  test("fillText fills the marks it has values for", () => {
    expect(fillText("{a} ve {b}", { a: 1 })).toBe("1 ve {b}");
    expect(fillText("{a}")).toBe("{a}");
  });

  test("a refusal crosses a process with its class, code and fields", () => {
    const error = invalidFields(
      [{ field: "code", message: "Kod?" }],
      "Kaydedilemedi."
    );
    expect(error).toBeInstanceOf(CustomerApprovalError);
    expect(error).toMatchObject({
      name: "CustomerApprovalError",
      code: "INVALID",
      message: "Kod?",
    });
    expect(invalidFields([], "Kaydedilemedi.").message).toBe("Kaydedilemedi.");
    expect(isCustomerApprovalError(error)).toBe(true);
    expect(isCustomerApprovalError(new Error("x"))).toBe(false);
    const revived = reviveCustomerApprovalError({
      name: "CustomerApprovalError",
      message: "Kilitli.",
      code: "WRONG_STATUS",
      fields: [],
      details: { status: "locked" },
    } as never);
    expect(revived).toMatchObject({
      code: "WRONG_STATUS",
      details: { status: "locked" },
    });
    expect(new CustomerApprovalError("x", "NOT_FOUND").fields).toEqual([]);
  });
});
