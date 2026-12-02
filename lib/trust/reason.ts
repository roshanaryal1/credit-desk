// The HIGH-risk override reason rule (#237), shared by the decision form and
// the decision transaction so both reject the same text. Pure, client-safe.

export const MIN_REASON_CHARACTERS = 5;
export const HIGH_RISK_REASON_MESSAGE = `Explain why you are approving an invoice with a HIGH finding. Enter at least ${MIN_REASON_CHARACTERS} visible, non-space characters.`;

// Default ignorables include the Hangul fillers. Other covers controls, formats,
// and code points without a standard glyph. Combining marks modify a base.
// The remaining exceptions are the Braille blank, object replacement anchor,
// Egyptian full and half blanks, and musical null notehead.
const meaningfulCodePoint =
  /[^\p{White_Space}\p{Other}\p{Mark}\p{Default_Ignorable_Code_Point}\u2800\uFFFC\u{13441}\u{13442}\u{1D159}]/u;

// Count user-perceived characters (grapheme clusters), not code points, so a
// flag or a joined emoji built from several code points counts once.
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function meetsReasonMinimum(reason: string): boolean {
  let visible = 0;
  for (const { segment } of graphemes.segment(reason)) {
    if (meaningfulCodePoint.test(segment)) {
      visible += 1;
      if (visible >= MIN_REASON_CHARACTERS) return true;
    }
  }
  return false;
}
