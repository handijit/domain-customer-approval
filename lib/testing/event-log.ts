import type {
  CustomerApprovalEvent,
  CustomerApprovalEventType,
} from "@handijitcom/domain-customer-approval";

/** The service's events, kept for a test to read. */
type EventLog = {
  readonly events: readonly CustomerApprovalEvent[];
  readonly onEvent: (event: CustomerApprovalEvent) => void;
  /** The events of one type, in order. */
  readonly of: <T extends CustomerApprovalEventType>(
    type: T
  ) => Extract<CustomerApprovalEvent, { type: T }>[];
};

/** An event log to pass as the service's `onEvent`. */
const createEventLog = (): EventLog => {
  const events: CustomerApprovalEvent[] = [];
  return {
    events,
    onEvent: (event) => {
      events.push(event);
    },
    of: <T extends CustomerApprovalEventType>(type: T) =>
      events.filter(
        (event): event is Extract<CustomerApprovalEvent, { type: T }> =>
          event.type === type
      ),
  };
};

export type { EventLog };
export default createEventLog;
