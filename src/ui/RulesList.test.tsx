import { fireEvent, render, screen } from '@testing-library/react';
import { RulePopup, RulesList } from './RulesList';

describe('Rules list', () => {
  it('shows every rule and the seed demo turns flips into a number', () => {
    render(<RulesList />);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(12);
    fireEvent.click(screen.getAllByRole('button', { name: 'Try it' })[0]); // rule 2
    expect(screen.getByRole('status').textContent).toMatch(/2 cream faces = 2/);
    fireEvent.click(screen.getByRole('button', { name: /Seed 2: dark/ }));
    expect(screen.getByRole('status').textContent).toMatch(/3 cream faces = 3/);
  });

  it('opens the demo of the rule it is pointed at', () => {
    render(<RulesList focus={3} />);
    expect(screen.getByText('Tap a number.')).toBeTruthy();
  });
});

describe('Rule pop-up', () => {
  it('shows just the one rule, with its demo', () => {
    render(<RulePopup n={2} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Rule 2: Throwing' })).toBeTruthy();
    expect(screen.queryByText('Winning')).toBeNull();
    expect(screen.getByText('Tap a seed to flip it.')).toBeTruthy();
  });
});
