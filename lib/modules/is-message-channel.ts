import { MESSAGE_CHANNELS } from "../constants/customer-approval.constants";
import { includes } from "../helpers/input.helper";
import type { MessageChannel } from "../types/model";

/** Whether a channel carries a message (SMS, WhatsApp, e-mail). */
const isMessageChannel = (value: unknown): value is MessageChannel =>
  includes(MESSAGE_CHANNELS, value);

export default isMessageChannel;
