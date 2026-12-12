import { describe, expect, test } from "vitest";

import {
  composeApprovalMessage,
  fillText,
  mergeCustomerApprovalTexts,
} from "../lib/index";
import { openApprovals } from "./support/db";
import { requestInput } from "../lib/testing";

// One test per fixed bug, named after the wrong behaviour; each goes red with its fix reverted.

describe("1.0.0", () => {
  test("fillText filled a mark named after an Object member with that member's source", () => {
    expect(
      fillText("{constructor} {toString} {__proto__} {name}", {
        name: "Balata",
      })
    ).toBe("{constructor} {toString} {__proto__} Balata");
  });

  test("a program's sentence with an Object member's mark put that member's source in the customer's message", () => {
    const t = openApprovals({
      texts: { message: { greetingNoCompany: "Merhaba {valueOf}" } },
    });
    const made = t.approvals.request(requestInput());
    expect(t.sender.last()?.text.split("\n")[0]).toBe("Merhaba {valueOf}");
    expect(made.request.status).toBe("pending");
    const texts = mergeCustomerApprovalTexts({
      message: { line: "{position}) {label} {hasOwnProperty}" },
    });
    expect(
      composeApprovalMessage({
        request: made.request,
        code: null,
        companyName: null,
        attachments: [],
        texts,
      }).text.split("\n")[1]
    ).toBe("1) Ön fren balatası değişimi {hasOwnProperty}");
  });
});
