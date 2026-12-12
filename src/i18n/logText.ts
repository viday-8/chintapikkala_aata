import { t } from './index';

/**
 * The game log is stored and sent in English (it is saved with games and sent between players).
 * These helpers turn a log line into the player's language when it is shown, by matching the
 * engine's sentences. A line that matches nothing is shown as it is.
 */
const ORDINAL = /^\d+(st|nd|rd|th)$/;
const part = (v: string): string => (ORDINAL.test(v) ? t(v) : v);

type Pattern = { match: RegExp; text: (m: RegExpMatchArray) => string };

const PATTERNS: Pattern[] = [
  { match: /^Game started\.$/, text: () => t('Game started.') },
  { match: /^(.+) finished (\d+(?:st|nd|rd|th))\.$/, text: (m) => t('{name} finished {place}.', { name: m[1], place: t(m[2]) }) },
  { match: /^(.+) wins the game!$/, text: (m) => t('{name} wins the game!', { name: m[1] }) },
  { match: /^(.+) threw (\d+) \((power|normal|unknown)\)\.$/, text: (m) => t('{name} threw {n} ({kind}).', { name: m[1], n: m[2], kind: t(m[3]) }) },
  { match: /^(.+) throws again\.$/, text: (m) => t('{name} throws again.', { name: m[1] }) },
  { match: /^(.+) draws all (\d+) coins with 5 and 11\.$/, text: (m) => t('{name} draws all {n} coins with 5 and 11.', { name: m[1], n: m[2] }) },
  { match: /^(.+)'s (\d+) has no move, so it is cancelled\.$/, text: (m) => t("{name}'s {n} has no move, so it is cancelled.", { name: m[1], n: m[2] }) },
  { match: /^(.+) has no legal move with (.+)\.$/, text: (m) => t('{name} has no legal move with {list}.', { name: m[1], list: m[2] }) },
  { match: /^(.+) killed (.+)'s coin (\d+)\. It goes home\.$/, text: (m) => t("{name} killed {victim}'s coin {n}. It goes home.", { name: m[1], victim: m[2], n: m[3] }) },
  { match: /^(.+) killed (.+)'s coin (\d+)\.$/, text: (m) => t("{name} killed {victim}'s coin {n}.", { name: m[1], victim: m[2], n: m[3] }) },
  { match: /^(.+) brought a coin to the centre\.$/, text: (m) => t('{name} brought a coin to the centre.', { name: m[1] }) },
  { match: /^(.+) moved coin (\d+) (\d+) steps\.$/, text: (m) => t('{name} moved coin {n} {steps} steps.', { name: m[1], n: m[2], steps: m[3] }) },
  { match: /^(.+) drew (\d+) coin\(s\) to the home place\.$/, text: (m) => t('{name} drew {n} coin(s) to the home place.', { name: m[1], n: m[2] }) },
];

/** A game log line in the player's language. */
export function tLog(text: string): string {
  for (const p of PATTERNS) {
    const m = text.match(p.match);
    if (m) return p.text(m);
  }
  return text;
}

/** Fills a commentary wording ({1}, {2}, {3}) in the player's language. */
export function tCommentary(template: string, values: Record<string, string>): string {
  return t(template, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, part(v)])));
}

/** An error or notice from the game or the room server, in the player's language. */
export function tError(message: string): string {
  const turn = message.match(/^It is (.+)'s turn\.$/);
  if (turn) return t("It is {name}'s turn.", { name: turn[1] });
  const seeds = message.match(/^A seed throw needs exactly (\d+) seeds\.$/);
  if (seeds) return t('A seed throw needs exactly {n} seeds.', { n: seeds[1] });
  return t(message);
}
