import { CODE_LENGTH } from "../constants/customer-approval.constants";

const SEPARATORS = /[\s.-]/g;
const CODE = new RegExp(`^\\d{${CODE_LENGTH}}$`);

/**
 * The code a customer sent or said, as six digits: spaces, dashes and dots are ignored
 * ("123 456", "123-456"); anything else that is not six digits is null.
 */
const normalizeCode = (input: unknown): string | null => {
  if (typeof input !== "string") return null;
  const digits = input.replace(SEPARATORS, "");
  return CODE.test(digits) ? digits : null;
};

export default normalizeCode;
