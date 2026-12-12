import { CUSTOMER_APPROVAL_TEXTS } from "../constants/texts.constants";
import type {
  CustomerApprovalTextOverrides,
  CustomerApprovalTexts,
} from "../constants/texts.constants";

/** The sentences with a program's replacements over them. */
const mergeCustomerApprovalTexts = (
  overrides: CustomerApprovalTextOverrides = {}
): CustomerApprovalTexts => {
  const merged: Record<string, Record<string, string>> = {};
  for (const [group, sentences] of Object.entries(CUSTOMER_APPROVAL_TEXTS))
    merged[group] = {
      ...sentences,
      ...(overrides[group as keyof CustomerApprovalTexts] as Record<
        string,
        string
      >),
    };
  return merged as CustomerApprovalTexts;
};

export default mergeCustomerApprovalTexts;
