import { formatLira } from "@handijitcom/tr";
import type { Kurus } from "@handijitcom/decimal";

import { CODE_VALIDITY_HOURS } from "../constants/customer-approval.constants";
import type { ComposedMessage, ComposeInput } from "../types/outbound";
import fillText from "./fill-text";

/** An amount as a customer reads it in a message: "1.250,00 TL". */
const money = (amount: Kurus): string =>
  `${formatLira(amount, { symbol: false })} TL`;

/**
 * The default request message: a greeting with the company's name, the numbered lines with their
 * amounts, the total, the code with its validity (with a code) and how to answer.
 */
const composeApprovalMessage = (input: ComposeInput): ComposedMessage => {
  const m = input.texts.message;
  const company = input.companyName;
  const lines = [
    company === null ? m.greetingNoCompany : fillText(m.greeting, { company }),
    ...input.request.lines.map((line) =>
      fillText(m.line, {
        position: line.position,
        label: line.label,
        amount: money(line.amount),
      })
    ),
    fillText(m.total, { amount: money(input.request.amount) }),
    ...(input.code === null
      ? [m.replyWithoutCode]
      : [
          fillText(m.code, { code: input.code, hours: CODE_VALIDITY_HOURS }),
          m.replyWithCode,
        ]),
  ];
  return {
    text: lines.join("\n"),
    ...(input.request.channel === "email"
      ? {
          subject:
            company === null
              ? m.subjectNoCompany
              : fillText(m.subject, { company }),
        }
      : {}),
    ...(input.attachments.length > 0 ? { attachments: input.attachments } : {}),
  };
};

export default composeApprovalMessage;
