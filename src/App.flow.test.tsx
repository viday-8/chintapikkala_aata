import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { saveSession } from './admin/session';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { BoardPreviewScreen } from './ui/screens/InfoScreens';

beforeEach(() => {
  window.localStorage.clear();
  saveSession(null);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Screens from home to a game', () => {
  it('start game → setup → first throw shows a movable coin', async () => {
    // 0.4 gives seven cream faces: a power throw, so the player throws again.
    vi.spyOn(Math, 'random').mockReturnValue(0.4);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pass and play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));

    // The game starts once the chalk has finished drawing (about 1.5 seconds after Start).
    expect(await screen.findByRole('button', { name: 'Throw' }, { timeout: 8000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Throw' }));
    // The numbers show once the seeds have settled (about 2.4 seconds).
    expect((await screen.findAllByText(/throws again/, {}, { timeout: 4000 })).length).toBeGreaterThan(0);
  }, 20000);

  it('adding a player turns a bot seat into a named player', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pass and play' }));
    expect(screen.getByText('1 player')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a player' }));
    expect(screen.getByText('2 players')).toBeInTheDocument();
    expect(screen.getByLabelText('Name for seat 2')).toBeInTheDocument();
  });
  it('Team Up offers pass and play or online; pass and play sets up teams, then starts', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Team Up/ }));
    fireEvent.click(screen.getByRole('button', { name: /Pass and play/ }));
    expect(screen.queryByText(/Rules pending/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Start game' })).toBeEnabled();
  });

  it('developer tools are for the admin account only', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.queryByRole('button', { name: 'Test the error screen' })).toBeNull();
    expect(screen.queryByText('Test mode on by default')).toBeNull();
  });

  it('the error screen appears on a deliberate crash (developer menu, admin)', () => {
    saveSession({ token: 't', user: 'admin', expiresAt: Date.now() + 3600_000, role: 'admin' });
    render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
    // Developer tools live in Settings.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Test the error screen' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    saveSession(null);
  });
  it('draws Player 1\'s route with 47 numbered cells and passes the route check', () => {
    render(<BoardPreviewScreen onBack={() => {}} />);
    expect(screen.getByText(/Route check: OK, 47 cells/)).toBeInTheDocument();
    expect(screen.getByText('47', { selector: 'text' })).toBeInTheDocument();
    expect(screen.getByText(/transcribed from the image/)).toBeInTheDocument();
  });
});
