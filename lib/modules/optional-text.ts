import { trimmed } from "../helpers/input.helper";

/** A trimmed text, or null when it is blank. */
const optionalText = (value: unknown): string | null => {
  const text = trimmed(value);
  return text === "" ? null : text;
};

export default optionalText;
