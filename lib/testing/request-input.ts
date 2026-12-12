import type { RequestInput } from "@handijitcom/domain-customer-approval";

/** A fixed UUIDv7 for test records: the suffix fills the last group (12 hex digits). */
const testId = (suffix: number): string =>
  `0193a3c4-7e21-7a3b-9c4d-${suffix.toString(16).padStart(12, "0")}`;

/**
 * A request with valid ids: a work order (`workorder.work_order`), a customer (`party.account`),
 * two lines (1.250,00 TL and 750,00 TL) and an SMS with a code to `0532 123 45 67`, with
 * `overrides` over it.
 */
const requestInput = (overrides: Partial<RequestInput> = {}): RequestInput => ({
  subject: { type: "workorder.work_order", id: testId(1) },
  party: { type: "party.account", id: testId(2) },
  mode: "code",
  channel: "sms",
  recipient: "0532 123 45 67",
  lines: [
    {
      lineType: "workorder.line",
      lineId: testId(11),
      label: "Ön fren balatası değişimi",
      amount: 125_000,
    },
    {
      lineType: "workorder.line",
      lineId: testId(12),
      label: "Fren hidroliği yenileme",
      amount: 75_000,
    },
  ],
  ...overrides,
});

export default requestInput;
