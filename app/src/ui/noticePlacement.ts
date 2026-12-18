/**
 * Where a notice shows (design review 2026-12-15, finding 16). On a narrow
 * screen the notice bar takes height from the canvas, so a plain note that
 * asks nothing of the user (a diagram opened, p-values attached) shows as
 * the toast instead. A warning, or a notice with a button (Discard for a
 * restored diagram, Open for an offered one), stays in the bar.
 */

/** What a notice is for, as `main.ts`'s `showNotice` takes it. */
export type NoticeKind = 'restored' | 'offer' | 'opened';

export function noticePlace(kind: NoticeKind, warning: boolean, narrow: boolean): 'bar' | 'toast' {
  return narrow && kind === 'opened' && !warning ? 'toast' : 'bar';
}
