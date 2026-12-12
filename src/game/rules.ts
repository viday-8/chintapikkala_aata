/**
 * The rules, in one place. The Rules screen, the in-game Rules sheet and the rule numbers shown beside
 * game messages all read this list, so a number always means the same rule.
 * Wording only: the engine decides what is legal.
 */
export interface Rule {
  n: number;
  title: string;
  text: string;
}

export const RULES: readonly Rule[] = [
  { n: 1, title: 'Your coins', text: 'Each player has 7 coins. They start at home, the half-circle on your side of the board.' },
  { n: 2, title: 'Throwing', text: 'Tap Throw to toss 7 seeds. Count the cream faces: 0 is 14, 1 is 11, and 2 to 7 score that number. Online, if you wait too long, the game throws for you.' },
  { n: 3, title: 'Power numbers', text: '5, 6, 7, 11 and 14 are power numbers: throw again. 2, 3 and 4 end your throwing. Then use your numbers in any order.' },
  { n: 4, title: 'Coming out of home', text: 'Until all 7 coins have come out once, a power number brings coins out by itself: 5, 6 and 7 bring one, 11 brings two, 14 brings three. A killed coin that goes home still counts as out. After that, a power number is your choice: bring a coin out, or move a coin on the board. If only one coin is left at home, an 11 or 14 brings it out and walks it to the nearest X.' },
  { n: 5, title: 'Opening', text: 'With all 7 coins at home, a 5 and an 11 (in either order) bring all 7 out at once.' },
  { n: 6, title: 'Moving', text: 'Each box is one step. Tap a coin, then a number if you are asked. A number that would overshoot is not offered, and a number with no move is cancelled.' },
  { n: 7, title: 'Safe and normal boxes', text: 'Boxes marked with an X are safe. Coins of different players can stand together on an X, and nobody is killed there. On any other box only one coin fits, so you cannot land on your own coin.' },
  { n: 8, title: 'Before your first kill', text: 'Until you make a kill, your coins stay on the outer ring.' },
  { n: 9, title: 'Kills', text: 'Land on an opponent\'s coin on a normal box (not an X) to send it home. You throw again, and the killed coin must come out of home again.' },
  { n: 10, title: 'The inner area', text: 'After your first kill, your coins may go into the inner area and round to the centre. Each player may bring in 3 coins; a fourth waits until every other player has made a kill.' },
  { n: 11, title: 'The centre', text: 'The centre is D4, two boxes past C3. You need the exact count, and a coin never stops on D3.' },
  { n: 12, title: 'Winning', text: 'Bring all 7 coins to the centre first to win. With 3 or 4 players the game goes on for 2nd and 3rd place. In Team Up a team shares 7 coins, takes one turn at a time, and its members take turns in order.' },
];

/** Rule numbers for the kinds of game message (see the log in gameEngine). */
export const RULE_OF = {
  throw: 2,
  throwAgain: 3,
  comeOut: 4,
  opening: 5,
  move: 6,
  safe: 7,
  kill: 9,
  centre: 11,
  win: 12,
} as const;
