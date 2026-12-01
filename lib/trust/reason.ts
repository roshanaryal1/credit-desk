// The HIGH-risk override reason rule (#237), shared by the decision form and
// the decision transaction so both reject the same text. Pure, client-safe.

export const MIN_REASON_CHARACTERS = 5;
export const HIGH_RISK_REASON_MESSAGE = `Explain why you are approving an invoice with a HIGH finding. Enter at least ${MIN_REASON_CHARACTERS} visible, non-space characters.`;

// Default ignorables include the Hangul fillers. Other covers controls, formats,
// and code points without a standard glyph. Combining marks modify a base.
// The remaining exceptions are the Braille blank, object replacement anchor,
// Egyptian full and half blanks, and musical null notehead.
const meaningfulCharacter =
  /[^\p{White_Space}\p{Other}\p{Mark}\p{Default_Ignorable_Code_Point}\u2800\uFFFC\u{13441}\u{13442}\u{1D159}]/gu;

export function meetsReasonMinimum(reason: string): boolean {
  return (
    (reason.match(meaningfulCharacter)?.length ?? 0) >= MIN_REASON_CHARACTERS
  );
}
