/**
 * The base direction of a piece of text, read from its first strong letter
 * (QA8, T45; client B-14).
 *
 * `dir="auto"` on a container reads that letter from the container's first
 * child. A Persian warning under a "Google" chip therefore came out
 * left-to-right, with the chip at the far end of the line in a right-to-left
 * panel. The direction belongs to the message; the label next to it follows.
 */

// Arabic, Hebrew, Syriac, Thaana and the presentation forms written right to left.
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/
// Latin, Greek and Cyrillic letters.
const LTR_LETTER = /[A-Za-z\u00C0-\u024F\u0370-\u058F]/

export type TextDirection = 'rtl' | 'ltr'

export function textDirection(text: string | null | undefined): TextDirection {
  for (const char of String(text ?? '')) {
    if (RTL_LETTER.test(char)) return 'rtl'
    if (LTR_LETTER.test(char)) return 'ltr'
  }
  // No letter decides: digits, punctuation and symbols only.
  return 'ltr'
}
