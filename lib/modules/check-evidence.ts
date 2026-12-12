import type { FieldIssue } from "@handijitcom/data";

import {
  EVIDENCE_KINDS,
  LIMITS,
} from "../constants/customer-approval.constants";
import type { CustomerApprovalTexts } from "../constants/texts.constants";
import { includes, trimmed } from "../helpers/input.helper";
import type { EvidenceInput } from "../types/inputs";
import type { EvidenceKind } from "../types/model";
import fillText from "./fill-text";

/** A piece of evidence as the tables keep it. */
type CheckedEvidence = {
  kind: EvidenceKind;
  fileHash: string | null;
  fileName: string | null;
  mediaType: string | null;
  text: string | null;
};

/** Options of `checkEvidence`. */
type CheckEvidenceOptions = {
  /** Whether at least one item is needed (`addEvidence`) or none is fine (an answer). */
  required: boolean;
  /** The field the issues are named under; default `evidence`. */
  field?: string;
};

const FILE_HASH = /^[0-9a-f]{64}$/;

/** Evidence checked: every problem as a field issue under `field`. */
const checkEvidence = (
  evidence: readonly EvidenceInput[] | undefined,
  texts: CustomerApprovalTexts,
  issues: FieldIssue[],
  { required, field = "evidence" }: CheckEvidenceOptions
): CheckedEvidence[] => {
  const e = texts.evidence;
  const list = evidence ?? [];
  if (!Array.isArray(list)) {
    issues.push({ field, message: e.kindInvalid });
    return [];
  }
  if (required && list.length === 0) {
    issues.push({ field, message: e.required });
    return [];
  }
  if (list.length > LIMITS.evidence) {
    issues.push({
      field,
      message: fillText(e.tooMany, { max: LIMITS.evidence }),
    });
    return [];
  }
  const checked: CheckedEvidence[] = [];
  list.forEach((item: EvidenceInput, index) => {
    const at = `${field}.${index}`;
    const kind: unknown =
      typeof item === "object" && item !== null ? item.kind : undefined;
    if (!includes(EVIDENCE_KINDS, kind)) {
      issues.push({ field: at, message: e.kindInvalid });
      return;
    }
    if (item.kind === "text") {
      const text = trimmed(item.text);
      if (text === "")
        issues.push({ field: `${at}.text`, message: e.textRequired });
      else if (text.length > LIMITS.evidenceText)
        issues.push({
          field: `${at}.text`,
          message: fillText(e.textTooLong, { max: LIMITS.evidenceText }),
        });
      else
        checked.push({
          kind: "text",
          fileHash: null,
          fileName: null,
          mediaType: null,
          text,
        });
      return;
    }
    const before = issues.length;
    if (typeof item.fileHash !== "string" || !FILE_HASH.test(item.fileHash))
      issues.push({ field: `${at}.fileHash`, message: e.fileInvalid });
    const fileName = trimmed(item.fileName);
    if (fileName === "" || fileName.length > LIMITS.fileName)
      issues.push({ field: `${at}.fileName`, message: e.fileNameRequired });
    const mediaType = trimmed(item.mediaType);
    if (mediaType === "" || mediaType.length > LIMITS.fileName)
      issues.push({ field: `${at}.mediaType`, message: e.mediaTypeRequired });
    if (issues.length === before)
      checked.push({
        kind: "file",
        fileHash: item.fileHash,
        fileName,
        mediaType,
        text: null,
      });
  });
  return checked;
};

export type { CheckedEvidence, CheckEvidenceOptions };
export default checkEvidence;
