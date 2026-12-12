/**
 * Playful commentary for the live feed. The game log stays plain and exact; this only dresses the
 * same facts up for the live feed, so nothing about the rules or the log changes.
 * `n` picks which wording to use, so a line never changes once it is shown.
 */
/** Fills a wording with the captured parts, or hands it to a translator (the wording uses {1}, {2}, {3}). */
type Say = (template: string) => string;
type Rule = { match: RegExp; say: (m: RegExpMatchArray, T: Say) => string[] };

const RULES: Rule[] = [
  {
    match: /^(.+) killed (.+)'s coin (\d)(?:\. It goes home)?\.$/,
    say: (_m, T) => [
      T(`💥 {1} sends {2}'s coin packing!`),
      T(`😈 {1} kills {2}'s coin. Ouch!`),
      T(`🎯 Direct hit! {2}'s coin goes home.`),
      T(`🔥 {1} strikes! {2} starts again.`),
    ],
  },
  {
    match: /^(.+) brought a coin to the centre\.$/,
    say: (_m, T) => [
      T(`🏆 {1}'s coin makes it to the centre!`),
      T(`🎉 Home run! {1} scores a coin.`),
      T(`🌟 What a finish by {1}!`),
    ],
  },
  {
    match: /^(.+) threw (\d+) \(power\)\.$/,
    say: (_m, T) => [
      T(`🔥 {1} throws a {2}! Another go.`),
      T(`⚡ A power {2} for {1}!`),
      T(`🎲 {1} rolls a big {2}.`),
    ],
  },
  {
    match: /^(.+)'s (\d+) has no move, so it is cancelled\.$/,
    say: (_m, T) => [
      T(`🙈 {1}'s {2} has nowhere to go.`),
      T(`😅 {1} can't use that {2}.`),
      T(`🚫 No room for {1}'s {2}.`),
    ],
  },
  {
    match: /^(.+) draws all (\d+) coins with 5 and 11\.$/,
    say: (_m, T) => [T(`🚀 {1} brings out all {2} coins at once!`), T(`🤩 Jackpot! {1} opens with everything.`)],
  },
  {
    match: /^(.+) wins the game!$/,
    say: (_m, T) => [T(`👑 {1} wins the game!`), T(`🥳 Champion: {1}!`)],
  },
  {
    match: /^(.+) finished (\w+)\.$/,
    say: (_m, T) => [T(`🏁 {1} finishes {2}.`), T(`🎖️ {1} takes {2} place.`)],
  },
];

/** The live-feed wording for a log line. Lines with no playful version come back unchanged. */
export function commentate(text: string, n: number, tr?: (template: string, values: Record<string, string>) => string): string {
  for (const rule of RULES) {
    const m = text.match(rule.match);
    if (m) {
      const T: Say = (tpl) => (tr ? tr(tpl, { 1: m[1], 2: m[2] ?? '', 3: m[3] ?? '' }) : tpl.replace(/\{(\d)\}/g, (_h, i: string) => m[Number(i)] ?? ''));
      const lines = rule.say(m, T);
      return lines[Math.abs(n) % lines.length];
    }
  }
  return text;
}
