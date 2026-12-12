import { isId } from "@handijitcom/data";

import isRecordType from "../modules/is-record-type";
import type { RecordRef } from "../types/model";

/** A text trimmed; anything else (null, undefined, a number) is the empty text. */
const trimmed = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** Whether a value is one of a closed list's strings. */
const includes = <T extends string>(
  list: readonly T[],
  value: unknown
): value is T => typeof value === "string" && list.includes(value as T);

/** A polymorphic reference: a record type and a UUIDv7 id. */
const isRecordRef = (value: unknown): value is RecordRef =>
  typeof value === "object" &&
  value !== null &&
  isRecordType((value as RecordRef).type) &&
  isId((value as RecordRef).id);

export { includes, isRecordRef, trimmed };
