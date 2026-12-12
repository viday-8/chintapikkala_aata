import { commentate } from '../game/commentary';
import { setLanguage } from './index';
import { tCommentary, tError, tLog } from './logText';

afterEach(() => setLanguage('en'));

const LINES = [
  'Game started.',
  'Ann finished 2nd.',
  'Ann wins the game!',
  'Ann threw 6 (power).',
  'Ann threw 3 (normal).',
  'Ann throws again.',
  'Ann draws all 7 coins with 5 and 11.',
  "Ann's 3 has no move, so it is cancelled.",
  'Ann has no legal move with 2, 3.',
  "Ann killed Bob's coin 2. It goes home.",
  "Ann killed Bob's coin 2.",
  'Ann brought a coin to the centre.',
  'Ann moved coin 1 4 steps.',
  'Ann drew 2 coin(s) to the home place.',
];

describe('Game log in other languages', () => {
  it('stays the same in English', () => {
    for (const line of LINES) expect(tLog(line)).toBe(line);
  });

  it('is translated for every line the engine writes, keeping the names', () => {
    for (const lang of ['te', 'hi'] as const) {
      setLanguage(lang);
      for (const line of LINES) {
        const out = tLog(line);
        expect(out, line).not.toBe(line);
        if (/Ann/.test(line)) expect(out).toContain('Ann');
      }
    }
  });

  it('translates the live commentary and keeps the English one unchanged', () => {
    const line = "Ann killed Bob's coin 2. It goes home.";
    expect(commentate(line, 0, tCommentary)).toBe(commentate(line, 0));
    setLanguage('te');
    const te = commentate(line, 0, tCommentary);
    expect(te).not.toBe(commentate(line, 0));
    expect(te).toContain('Bob');
    setLanguage('hi');
    expect(commentate('Ann finished 2nd.', 0, tCommentary)).not.toMatch(/finishes/);
  });
});

describe('Errors in other languages', () => {
  it('translate engine and room messages, including ones with a name or a number', () => {
    setLanguage('te');
    expect(tError('The game is paused.')).not.toBe('The game is paused.');
    expect(tError("It is Ann's turn.")).toContain('Ann');
    setLanguage('hi');
    expect(tError('This room is full.')).not.toBe('This room is full.');
    expect(tError('A seed throw needs exactly 7 seeds.')).toContain('7');
    expect(tError('Something nobody wrote a translation for.')).toBe('Something nobody wrote a translation for.');
  });
});
