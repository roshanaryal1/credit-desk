import { isBusinessDate } from "@/lib/dates";

// Match a whole candidate before checking its grammar. Digits left over after
// the scan are rejected, including digits in unsupported scripts or notation.
const SPACE = String.raw`[\p{Zs}\t]`;
const GAP = String.raw`[\s\p{White_Space}\p{Default_Ignorable_Code_Point}]`;
const NUMBER = String.raw`-?(?:\d+|\.\d+)(?:[,.]+\d+)*`;
const MONTH =
  "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const DATE_DAY = String.raw`\d{1,2}`;
const DATE = String.raw`\d{4}-\d{2}-\d{2}|(?<dayFirst>${DATE_DAY})${SPACE}+(?<monthSecond>${MONTH})${SPACE}+(?<yearLast>\d{4})|(?<monthFirst>${MONTH})${SPACE}+(?<daySecond>${DATE_DAY}),?${SPACE}+(?<yearAfterMonth>\d{4})`;
const START = String.raw`(?<![\p{L}\p{N}\p{M}\p{Sc}\p{Cf}_.,+\p{Dash}])`;
const TOKEN_FORMS = [
  `(?<date>${DATE})`,
  String.raw`(?<moneyPrefix>-?)(?:NZ\$|\$|NZD)${SPACE}*(?<prefixAmount>${NUMBER})`,
  String.raw`(?<suffixAmount>${NUMBER})${SPACE}*(?:NZD|(?:NZ${SPACE}+)?dollars?)`,
  String.raw`(?<percent>${NUMBER})${SPACE}*(?:%|percent|per${SPACE}+cent)`,
  String.raw`(?<bps>${NUMBER})${SPACE}*(?:bps|basis${SPACE}+points?)`,
  String.raw`(?<days>${NUMBER})(?:${SPACE}+|-)days?`,
];
const TOKEN = new RegExp(`${START}(?:${TOKEN_FORMS.join("|")})`, "giu");

const BEFORE_NUMBER = new RegExp(
  String.raw`(?:\p{N}(?:${GAP}+|\p{P}+)|[\p{Sc}+\p{Dash}\x2f*×÷^=]${GAP}*)$`,
  "u",
);
const AFTER_NUMBER = new RegExp(
  "^(" +
    [
      String.raw`[\p{L}\p{N}\p{M}\p{Sc}\p{Cf}_%‰‱+\p{Dash}]`,
      String.raw`\p{P}(?=\p{N})|[.,](?=[.,]|${GAP}+\p{N}{3})`,
      String.raw`${GAP}+(?:\p{N}|(?:[kmb]|hundreds?|thousands?|millions?|billions?|trillions?)\b)`,
      String.raw`${GAP}*[*×÷^=/]`,
      String.raw`${GAP}+[+x\p{Dash}]${GAP}*(?:\p{N}|\p{Sc})`,
    ].join("|") +
    ")",
  "iu",
);
const CURRENCY_CODES = new Set(Intl.supportedValuesOf("currency"));
const BEFORE_CURRENCY_CODE = new RegExp(
  String.raw`\b([A-Za-z]{3}|US|AU|CA|HK|SG)${GAP}+$`,
  "u",
);
const AFTER_CURRENCY_CODE = new RegExp(
  String.raw`^${GAP}+([A-Za-z]{3})\b`,
  "u",
);
const COMMON_CURRENCY_CODE =
  /^(?:NZD|USD|AUD|CAD|EUR|GBP|JPY|CHF|CNY|HKD|SGD)$/i;
const DOLLAR_REGIONS = new Set(["US", "AU", "CA", "HK", "SG"]);
const CURRENCY_WORD = String.raw`(?:dollars?|cents?|euros?|pounds?|yen|yuan|rupees?|won)`;
const AFTER_CURRENCY_WORD = new RegExp(
  String.raw`^${GAP}+${CURRENCY_WORD}\b`,
  "iu",
);
const AFTER_UNIT = new RegExp(
  String.raw`^${GAP}*(?:[%‰‱\p{Sc}]|(?:${CURRENCY_WORD}|days?|percent|per${SPACE}+cent|bps|basis${SPACE}+points?)\b)`,
  "iu",
);

const UNBOUND_NUMBER = /[\p{N}\p{Sc}%‰‱]+/u;
const NUMBER_WORD =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|half|quarter)(?:\s+of)?(?:\s+an?)?[\s\p{White_Space}\p{Dash}]+(?:(?:NZ\s+)?dollars?|NZD|cents?|percent|per\s+cent|(?:business\s+|calendar\s+|working\s+)?days?|basis\s+points?|bps)\b/iu;
const DIGITS = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

function isCurrencyCode(word: string | undefined) {
  return (
    word !== undefined &&
    (COMMON_CURRENCY_CODE.test(word) ||
      CURRENCY_CODES.has(word) ||
      DOLLAR_REGIONS.has(word))
  );
}

export function scaledInteger(text: string, places: 0 | 2): number | null {
  if (!DIGITS.test(text)) return null;
  const [whole, fraction = ""] = text.replaceAll(",", "").split(".");
  if (fraction.length > places) return null;
  const value = Number(whole + fraction.padEnd(places, "0"));
  return Number.isSafeInteger(value) ? value : null;
}

export type NumericFact =
  | { kind: "date"; value: string }
  | { kind: "cents" | "bps" | "days"; value: number };

function dateValue(token: string, groups: Record<string, string | undefined>) {
  const month = groups.monthSecond ?? groups.monthFirst;
  if (!month) return token;
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const monthIndex = months.findIndex(
    (name) => name.toLowerCase() === month.slice(0, 3).toLowerCase(),
  );
  const day = (groups.dayFirst ?? groups.daySecond)!.padStart(2, "0");
  const year = groups.yearLast ?? groups.yearAfterMonth;
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${day}`;
}

export function numericMentions(text: string) {
  return [...text.matchAll(TOKEN)].map((match) => {
    const token = match[0];
    const index = match.index;
    const g = match.groups!;
    const before = text.slice(0, index);
    const after = text.slice(index + token.length);
    const money = g.prefixAmount ?? g.suffixAmount;
    let fact: NumericFact | null = null;
    if (
      !BEFORE_NUMBER.test(before) &&
      !AFTER_NUMBER.test(after) &&
      !(money && isCurrencyCode(BEFORE_CURRENCY_CODE.exec(before)?.[1])) &&
      !(
        money &&
        (isCurrencyCode(AFTER_CURRENCY_CODE.exec(after)?.[1]) ||
          AFTER_CURRENCY_WORD.test(after))
      ) &&
      !(money && /\(\s*$/.test(before) && /^\s*\)/.test(after))
    ) {
      if (g.date) {
        const date = dateValue(token, g);
        if (isBusinessDate(date)) fact = { kind: "date", value: date };
      } else if (money) {
        const value = scaledInteger(
          g.moneyPrefix === "-" ? "-" + money : money,
          2,
        );
        if (value !== null) fact = { kind: "cents", value };
      } else {
        const value = scaledInteger(
          g.percent ?? g.bps ?? g.days,
          g.percent ? 2 : 0,
        );
        if (value !== null) fact = { kind: g.days ? "days" : "bps", value };
      }
    }
    return { token, index, fact, money: money !== undefined };
  });
}

// Identifiers starting with a number require a label so an amount or day count
// cannot pass as an identifier.
function withoutIdentifiers(text: string, identifiers: Set<string>) {
  return text.replace(/[\p{L}\p{M}\p{N}_-]+/gu, (token, index: number) => {
    if (!identifiers.has(token)) return token;
    const after = text.slice(index + token.length);
    if (
      !/^\p{L}/u.test(token) &&
      (!/\b(?:invoice(?: number)?|reference|NZBN)\s+#?\s*$/i.test(
        text.slice(0, index),
      ) ||
        AFTER_NUMBER.test(after) ||
        AFTER_UNIT.test(after) ||
        isCurrencyCode(AFTER_CURRENCY_CODE.exec(after)?.[1]))
    )
      return token;
    return " ";
  });
}

export function unsupportedNumber(text: string, identifiers: Set<string>) {
  const remaining = withoutIdentifiers(text, identifiers);
  return UNBOUND_NUMBER.test(remaining) || NUMBER_WORD.test(remaining);
}
