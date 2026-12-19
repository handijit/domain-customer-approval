import { describe, expect, test } from "vitest";

import { fillText } from "../lib/index";

// One test per fixed bug, named after the wrong behaviour; each goes red with its fix reverted.

describe("1.0.0", () => {
  test("fillText filled a mark named after an Object member with that member's source", () => {
    expect(
      fillText("{constructor} {toString} {__proto__} {name}", {
        name: "Balata",
      })
    ).toBe("{constructor} {toString} {__proto__} Balata");
  });
});
