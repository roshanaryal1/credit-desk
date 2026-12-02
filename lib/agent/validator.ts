import { isBusinessDate } from "@/lib/dates";
import { money } from "@/lib/format";

import type { EvidenceRecord, EvidenceRegistry } from "./evidence";
import {
  numericMentions,
  scaledInteger,
  unsupportedNumber,
  type NumericFact,
} from "./numeric-prose";
import {
  AgentOutputSchema,
  AgentSubmissionSchema,
  type AgentOutput,
} from "./schema";

export type ValidationResult =
  | { ok: true; value: AgentOutput }
  | { ok: false; errors: string[]; value?: AgentOutput };

const DOLLAR_FIELDS = new Set(["amount", "advance", "outstanding"]);
const DAY_FIELDS = new Set([
  "ageDays",
  "daysKnown",
  "daysOverdue",
  "daysToPay",
  "elapsedDays",
  "increaseDays",
  "meanDaysToPay",
  "paymentTermsDays",
  "priorMeanDays",
  "recentMeanDays",
  "thresholdDays",
]);
const FORBIDDEN =
  /\b(approved|has been funded|is funded|will be funded|we will fund)\b/i;
const PLACEHOLDER =
  /(?<![\p{L}\p{N}\p{M}\p{Dash}_+])\{([a-z][a-z0-9_]{0,39})\}(?![\p{L}\p{N}\p{M}\p{Dash}_+])/giu;

export function moneyMentions(text: string): number[] {
  return numericMentions(text).flatMap(({ fact }) =>
    fact?.kind === "cents" ? [fact.value] : [],
  );
}

export function dateMentions(text: string): string[] {
  return numericMentions(text).flatMap(({ fact }) =>
    fact?.kind === "date" ? [fact.value] : [],
  );
}

function fieldFact(key: string, value: unknown): NumericFact | undefined {
  if (/(?:^date$|Date$|^asOf$)/.test(key) && isBusinessDate(value))
    return { kind: "date", value };
  if (typeof value !== "number") return;
  if (DOLLAR_FIELDS.has(key)) {
    const cents = scaledInteger(String(value), 2);
    if (cents !== null) return { kind: "cents", value: cents };
  }
  if (!Number.isSafeInteger(value)) return;
  if (/cents$/i.test(key)) return { kind: "cents", value };
  if (/bps$/i.test(key)) return { kind: "bps", value };
  if (DAY_FIELDS.has(key)) return { kind: "days", value };
}

function recordFacts(records: EvidenceRecord[]) {
  const values = {
    cents: new Set<number>(),
    bps: new Set<number>(),
    days: new Set<number>(),
    date: new Set<string>(),
  };
  const identifiers = new Set<string>();
  function visit(value: unknown, key: string) {
    const fact = fieldFact(key, value);
    if (fact?.kind === "date") values.date.add(fact.value);
    else if (fact) values[fact.kind].add(fact.value);
    if (
      typeof value === "string" &&
      /^(?:id|.*(?:Id|Ids)|invoiceNumber|nzbn)$/.test(key)
    )
      identifiers.add(value);
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
    } else if (value && typeof value === "object") {
      for (const [field, item] of Object.entries(value)) visit(item, field);
    }
  }
  for (const record of records) visit(record, "");
  return { values, identifiers };
}

function displayFact(fact: NumericFact): string {
  if (fact.kind === "date") return fact.value;
  if (fact.kind === "cents") return money(fact.value);
  if (fact.kind === "bps") {
    const digits = String(Math.abs(fact.value)).padStart(3, "0");
    const fraction = digits.slice(-2);
    return `${fact.value < 0 ? "-" : ""}${digits.slice(0, -2)}${fraction === "00" ? "" : "." + fraction}%`;
  }
  return `${fact.value} ${Math.abs(fact.value) === 1 ? "day" : "days"}`;
}

function readFact(record: EvidenceRecord, path: string) {
  let value: unknown = record;
  const fields = path.split(".");
  for (const field of fields) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, field))
      return;
    value = (value as Record<string, unknown>)[field];
  }
  return fieldFact(fields.at(-1)!, value);
}

function checkProse(
  text: string,
  label: string,
  facts: ReturnType<typeof recordFacts>,
  errors: string[],
) {
  const { values, identifiers } = facts;
  let remainder = "";
  let cursor = 0;
  for (const { token, index, fact, money: isMoney } of numericMentions(text)) {
    remainder += text.slice(cursor, index) + " ";
    cursor = index + token.length;
    if (!fact) {
      errors.push(
        `${label} contains an invalid ${isMoney ? "dollar amount" : "numeric value"}: ${token}`,
      );
      continue;
    }
    const grounded =
      fact.kind === "date"
        ? values.date.has(fact.value)
        : values[fact.kind].has(fact.value);
    if (!grounded) {
      const display =
        fact.kind === "cents"
          ? money(fact.value).replaceAll(",", "")
          : displayFact(fact);
      errors.push(
        `${label} states ${display}, which is not in its cited records`,
      );
    }
  }
  remainder += text.slice(cursor);
  if (unsupportedNumber(remainder, identifiers))
    errors.push(`${label} contains unsupported numeric or currency text`);
  if (FORBIDDEN.test(text))
    errors.push(
      `${label} says something is approved or funded; the agent never approves or funds`,
    );
}

// Extract the first JSON object from model text, including code fences.
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in output");
  return JSON.parse(text.slice(start, end + 1));
}

// Both replay paths use the same prose checks as rendered new explanations.
// New submissions additionally require references to exact evidence fields.
export function validateOutput(
  raw: string,
  evidence: EvidenceRegistry,
  mode: "stored" | "submission" = "stored",
): ValidationResult {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch (err) {
    return {
      ok: false,
      errors: [`output is not valid JSON: ${(err as Error).message}`],
    };
  }
  const submission =
    mode === "submission" ? AgentSubmissionSchema.safeParse(json) : undefined;
  const parsed = submission ?? AgentOutputSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (i) => `schema: ${i.path.join(".") || "(root)"}: ${i.message}`,
      ),
    };
  }
  const { data } = parsed;
  const out: AgentOutput = data;
  const errors: string[] = [];
  const getRecords = (ids: string[], label: string) => {
    const records: EvidenceRecord[] = [];
    for (const id of new Set(ids)) {
      const record = evidence.get(id);
      if (record) records.push(record);
      else
        errors.push(
          `${label} cites ${id}, which was not returned by a tool in this run`,
        );
    }
    return records;
  };
  const allRecords = getRecords(
    [
      ...out.cited_evidence_ids,
      ...out.claims.flatMap((claim) => claim.evidence_ids),
    ],
    "output",
  );
  const allFacts = recordFacts(allRecords);
  const bindings = new Map<string, { evidenceId: string; text: string }>();
  if (submission?.success) {
    const seen = new Set<string>();
    for (const binding of submission.data.facts) {
      const { ref, evidence_id: evidenceId, field } = binding;
      const record = allRecords.find(({ id }) => id === evidenceId);
      const fact = record && readFact(record, field);
      if (seen.has(ref))
        errors.push(`numeric reference {${ref}} is duplicated`);
      else if (!fact)
        errors.push(
          `numeric reference {${ref}} needs a supported field from a cited record`,
        );
      else bindings.set(ref, { evidenceId, text: displayFact(fact) });
      seen.add(ref);
    }
  }

  function checkText(
    text: string,
    label: string,
    records: EvidenceRecord[],
    facts = allFacts,
  ) {
    if (mode === "submission") {
      const template = text.replace(PLACEHOLDER, " ");
      if (
        /[{}]/.test(template) ||
        unsupportedNumber(template, facts.identifiers)
      ) {
        errors.push(
          `${label} must use cited numeric references instead of literal numbers or currency`,
        );
      }
      text = text.replace(PLACEHOLDER, (token, ref: string) => {
        const binding = bindings.get(ref);
        if (binding && records.some(({ id }) => id === binding.evidenceId)) {
          return binding.text;
        }
        errors.push(
          `${label} uses ${token} without a binding to one of its cited records`,
        );
        return token;
      });
    }
    checkProse(text, label, facts, errors);
    return text;
  }

  const value: AgentOutput = {
    summary: checkText(out.summary, "summary", allRecords),
    risk_level: out.risk_level,
    recommendation: out.recommendation,
    questions_for_client: out.questions_for_client.map((text, i) =>
      checkText(text, `question ${i + 1}`, allRecords),
    ),
    claims: out.claims.map((claim, i) => {
      const label = `claim ${i + 1}`;
      const records = getRecords(claim.evidence_ids, label);
      return {
        ...claim,
        text: checkText(claim.text, label, records, recordFacts(records)),
      };
    }),
    cited_evidence_ids: out.cited_evidence_ids,
  };

  // The stored representation also has to fit the explanation schema after
  // a reference expands into formatted evidence.
  if (mode === "submission" && !AgentOutputSchema.safeParse(value).success)
    errors.push("rendered explanation exceeds the output limits");

  return errors.length === 0
    ? { ok: true, value }
    : { ok: false, errors, value };
}
