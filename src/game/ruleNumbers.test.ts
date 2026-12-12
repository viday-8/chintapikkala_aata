import { applyAction } from './gameEngine';
import { makeGame } from './fixtures';
import { RULES, RULE_OF } from './rules';
import { NORMAL_THROWS, POWER_THROWS, throwKind } from './seedEngine';

describe('Rule numbers', () => {
  it('are numbered 1 upwards in order, and every number used by the game exists', () => {
    expect(RULES.map((r) => r.n)).toEqual(Array.from({ length: RULES.length }, (_, i) => i + 1));
    for (const n of Object.values(RULE_OF)) expect(RULES.some((r) => r.n === n)).toBe(true);
  });

  it('a throw is logged with its rule number', () => {
    const g = makeGame({ total: 2, humans: 2 });
    const r = applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value: 6 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const threw = r.state.log.find((e) => e.text.includes('threw 6'));
    expect(threw?.rule).toBe(RULE_OF.throw);
    expect(r.state.log.find((e) => e.text.includes('throws again'))?.rule).toBe(RULE_OF.throwAgain);
  });

  it('power numbers are 5, 6, 7, 11, 14 and normal numbers are 2, 3, 4; 12 cannot be thrown', () => {
    expect([...POWER_THROWS]).toEqual([5, 6, 7, 11, 14]);
    expect([...NORMAL_THROWS]).toEqual([2, 3, 4]);
    expect(throwKind(12)).toBeNull();
  });
});
