// Test helpers for programs and engines that build on the customer's approval. The list below IS
// the entry's public contract; this file holds no logic.
import approveAll from "./testing/approve-all";
import createEventLog from "./testing/event-log";
import type { EventLog } from "./testing/event-log";
import createFakeSender from "./testing/fake-sender";
import type { FakeSender, FakeSenderOptions } from "./testing/fake-sender";
import requestInput from "./testing/request-input";

export { approveAll, createEventLog, createFakeSender, requestInput };
export type { EventLog, FakeSender, FakeSenderOptions };
