import type {
  ApprovalDelivery,
  ApprovalMessage,
  ApprovalSender,
} from "@handijitcom/domain-customer-approval";

/** Options of `createFakeSender`. */
type FakeSenderOptions = {
  /** What the port answers; default `{ status: "queued" }`. A function sees the message. */
  answer?: ApprovalDelivery | ((message: ApprovalMessage) => ApprovalDelivery);
  /** Answers with a promise, as a port in another process does. */
  async?: boolean;
};

/** An outbound port that keeps every message it is given. */
type FakeSender = ApprovalSender & {
  /** The messages, in order; a message with an idempotency key seen before is not kept again. */
  readonly messages: readonly ApprovalMessage[];
  /** The last message, or undefined. */
  readonly last: () => ApprovalMessage | undefined;
};

/**
 * An outbound port for tests: keeps the messages (once per idempotency key, as the message
 * family's outbox does) and answers `queued`, or what `answer` says, synchronously or with a
 * promise.
 */
const createFakeSender = (options: FakeSenderOptions = {}): FakeSender => {
  const messages: ApprovalMessage[] = [];
  const keys = new Set<string>();
  const answerOf = (message: ApprovalMessage): ApprovalDelivery => {
    const { answer = { status: "queued" } } = options;
    return typeof answer === "function" ? answer(message) : answer;
  };
  return {
    messages,
    last: () => messages.at(-1),
    send: (message) => {
      if (!keys.has(message.idempotencyKey)) {
        keys.add(message.idempotencyKey);
        messages.push(message);
      }
      const answer = answerOf(message);
      return options.async === true ? Promise.resolve(answer) : answer;
    },
  };
};

export type { FakeSender, FakeSenderOptions };
export default createFakeSender;
