# Chintapikkala Aata: Task Breakdown

Source of truth: `Chintapikkala_Aata_PRD.md`. This file splits the PRD into small
tasks. Each task ends with a **manual test** you can do in the browser, so you
can check progress before the next task begins.

## How to run and test

```bash
npm install        # once
npm run dev        # open the URL it prints (usually http://localhost:5173)
npm test           # automated tests, should always pass
npm run build      # production build, should always pass
```

Each task's **Manual test** section lists what you should see. If anything
differs, or the page shows the "Something went wrong" screen, report it with the
steps you took.

## Status legend

- `[ ]` not started
- `[~]` implemented and automatically tested; waiting for your manual test
- `[x]` done and manually tested by you
- `[!]` blocked, waiting on you (see **Stop gates** below)

---

## Stop gates (I need these from you before the task listed)

| # | What I need | Blocks |
|---|-------------|--------|
| G1 | ~~Original board image~~ **Received** (`reference/board-reference.png`). Safe cells transcribed: D1, B2, F2, C3, E3, A4, D4, G4, C5, E5, B6, F6, D7. Please confirm on the physical board. | Task 1A.4 |
| G2 | **Answered.** Score = number of cream faces: 0→14, 1→11, 2→2, 3→3, 4→4, 5→5, 6→6, 7→7. 14 is a power throw that draws 3. **Open:** draw counts of 5, 6, 7 (assumed 1 each). 12 cannot be thrown. | Task 1B.3 |
| G3 | Throw values confirmed: normal 2, 3, 4; power 5, 6, 7, 11, 14 (random, uniform placeholder). Power throws draw coins onto the start cell or move coins. 11 draws 2 (confirmed). **Open:** how many coins 5, 6 and 7 draw (assumed 1 each); extra turns. **New gap:** with no throw of 1, a coin on C4 can never reach C3, so a player with a coin stuck there can never win (see simulation stalls). | Task 1B.5 and 1B.8 |
| G4 | Whether the other seats' routes are rotations of Player 1's route (and the seat/home mapping for 2–3 players) | Task 1B.12 |
| G5 | Team Up rules (coin count, turns, teammate capture, victory) | Phase 3 only; Team Up stays "rules pending" until then |

Until a gate is answered, the affected rule stays configurable and labelled
"pending". Nothing is guessed.

---

## Phase 0: Setup and crash safety net

Goal: the project runs, tests run, and any unexpected error shows a recovery
screen instead of a blank page.

### [~] 0.1 Project scaffold
- Vite + React + TypeScript, Vitest, React Testing Library.
- **Manual test:** `npm run dev` opens a page titled "Chintapikkala Aata" with the
  Telugu title beneath it.
- **Done when:** `npm test` and `npm run build` both pass.

### [~] 0.2 Crash safety net
- A global error boundary shows "Something went wrong" with **Try again** and
  **Reload page** buttons.
- **Manual test:** in dev mode, click "Test the error screen (dev only)". You
  should see the recovery screen, not a blank page. Click **Try again**; the
  home page returns.
- **Done when:** the recovery screen appears on a deliberate crash, and the
  automated test for it passes.

---

## Phase 1A: Board and route prototype (no game rules yet)

Goal: the board looks like the traditional game, and Player 1's route is shown
and verified.

### [~] 1A.1 Coordinates and board config
- `src/game/boardConfig.ts`: 7×7 grid, columns A–G, rows 1–7, IDs like `D4`,
  home-extension definitions, final destination `D4`.
- Helpers: ID ↔ grid position, validity check.
- **Automated:** coordinate conversion and validity tests.
- **Manual test:** none (pure logic). Confirm `npm test` lists the new tests.

### [~] 1A.2 Board drawing (grid only)
- SVG board on a concrete-coloured background with chalk-white grid lines.
- Column letters A–G on top, row numbers 1–7 on the left.
- **Manual test:** a 7×7 grid appears with labels. Cell `A1` is top-left, `G7`
  bottom-right, and `D4` is the centre.
- **Done when:** it looks correct at desktop width.

### [~] 1A.3 Home extensions
- Four semicircles: Player 1 top, Player 2 right, Player 3 bottom, Player 4 left.
- **Manual test:** four chalk semicircles sit on the four sides of the grid, each
  with its player label. Top is Player 1, right is Player 2, bottom is Player 3,
  left is Player 4.

### [~] 1A.4 Safe-cell X marks (needs gate G1)
- Draw chalk X marks on the safe cells listed in `boardConfig.ts`.
- Until G1 is answered, the list is a placeholder, shown with a "UNVERIFIED"
  badge on screen.
- **Manual test:** X marks appear on the listed cells. Compare them with the
  original board image side by side; each mark should match. Report any mismatch.

### [~] 1A.5 Player 1 route overlay
- `src/game/pathConfig.ts` contains the exact 47-cell PRD sequence.
- Route view (a checkbox "Show Player 1 route"): numbered cells 1–47 drawn in
  order, with an arrow between them.
- **Manual test:** tick the checkbox. Cell 1 is `D1`, cell 47 is `C3`, and the
  numbers go up in order with no gaps or repeats. The route never enters `D3` or
  `D4`.

### [~] 1A.6 Route validation tests
- Automated checks: exactly 47 entries; no duplicates; every ID exists on the
  board; first is `D1`; last is `C3`; the special finish from `C3` leads to `D4`
  and requires throw `2`.
- **Manual test:** `npm test` shows these checks passing.

### [~] 1A.7 Mobile scaling
- The board scales to the screen width and keeps square cells.
- **Manual test:** in Chrome DevTools, pick an iPhone-sized viewport. The board
  fits the screen width, the cells stay square, and nothing overflows sideways.

**Phase 1A complete when:** 1A.1–1A.7 are all `[x]`, and the board and route look
right in the browser.

---

## Phase 1B: Local game

Goal: a playable pass-and-play game with bots. Build the engine first, with
tests, then the screens. Each engine task is testable in the browser through the
dev panel.

### Phase 1B-engine (logic, mostly tested automatically)

#### [~] 1B.1 Seat and player setup
- `playerConfig.ts`: total seats 2/3/4, human count 1..total, bots = total − humans.
- **Automated:** every row of the PRD table in section 4.1 gives the right bot count.
- **Manual test:** none yet; covered by 1B.2.

#### [~] 1B.2 Setup screen
- Choose total seats (2, 3, 4), human count, names (default "Player 1" etc.).
  Bot count updates live.
- Standard game or Team Up radio. Team Up shows a **"Rules pending"** label and
  no team gameplay.
- **Manual test:** pick 4 seats and 1 human. The screen shows 3 bots. Change to
  4 humans, and bots drop to 0. Type a name, and it appears in the player list.
  Team Up shows "Rules pending".

#### [~] 1B.3 Seed engine and test-mode selector (gate G2 for real scores)
- Seven seeds, each bright or dark. Configurable outcome→score mapping, with
  placeholders for unknown combinations. Unknown combinations return "unknown",
  never an invented score.
- Test mode: a dropdown to pick a throw value (1–14) manually.
- **Automated:** seven seeds represented; configured mapping works; test mode returns
  the selected value; unknown combinations are not scored.
- **Manual test:** on the game screen (after 1B.9), the test-mode dropdown sets the
  next throw value.

#### [~] 1B.4 Coins and game state
- Coin model: ID, owner, state (`HOME`, `ON_BOARD`, `FINISHED`), path index,
  coordinate, captured flag.
- Each player starts with 7 coins in their home.
- **Automated:** each player has 7 separate coin objects, all `HOME`.

#### [~] 1B.5 Entry engine (gate G3)
- Entry values 5, 6, 7, 11, 14 are the only ones that can bring a coin out.
  Whether each value enters a coin, and whether it grants another turn, is
  configurable and defaults to "no extra turn" in test mode.
- **Automated:** entry is refused for non-entry values, allowed for entry values
  under the configured rule, and the extra-turn flag defaults to off.

#### [~] 1B.6 Movement engine
- Moves along the path by throw value. Enforces: own turn, own coin, no landing on
  a friendly normal cell, finished coins cannot move.
- Special finish: from `C3`, only a throw of exactly `2` reaches `D4`. It is an
  explicit transition, not the next array entry.
- **Automated:** normal moves, blocked friendly landing, finish from C3 with 2,
  refused finish with any other value, finished coin can't move.

#### [~] 1B.7 Capture and safe cells
- A safe cell never captures and allows multiple players' coins.
- A normal cell holds one coin. Landing on an opponent's coin there captures it:
  the captured coin returns to its owner's home and must re-enter by entry rules.
- **Automated:** each rule in PRD section 7.3 and the occupancy tests in section 12.

#### [~] 1B.8 Turn engine
- Turn order, pass-to-next-player, extra-turn handling via the 1B.5 setting.
- **Automated:** order cycles correctly for 2, 3, and 4 seats; bots and humans
  can't act on each other's turns.

#### [~] 1B.9 Game screen (board with coins)
- Coins drawn as tamarind-seed shapes in player colours (with an outline or
  label, not colour alone).
- Seven seed-result indicators; throw button; test-mode dropdown; player list.
- Clicking a coin that can move highlights its legal destinations; clicking a
  destination moves it.
- **Manual test:** start a 2-seat, 1-human game. Throw (use test mode to pick 14
  to enter). Coins appear at home. Pick a coin, see its destinations, move it.
  Board updates.

#### [~] 1B.10 Pass-device screen
- Between human turns in a multi-human game, a "Pass the device to <name>" screen
  appears, with a Ready button.
- **Manual test:** 2 humans, 0 bots. After player 1's turn, the pass screen shows
  player 2's name. Press Ready to reveal the board.

#### [~] 1B.11 Bot turns
- Bots use the same engine and legal-move list as humans. Priority order from PRD
  section 8. A configurable delay (default 1 s) before each bot move.
- The UI shows "Bot 3 is thinking…" and then the move taken.
- **Manual test:** start a 4-seat, 1-human game. After your turn, bots play
  automatically, one at a time, with visible messages and the delay. You never
  act during a bot turn.

#### [~] 1B.12 Other seats' routes (gate G4)
- Derive routes for the other homes by rotating Player 1's route. Validate each
  one: all coordinates exist, no duplicates, correct start and end, the finish is
  at `D4` with throw `2`.
- If a rotation produces an invalid coordinate, stop and report it. Don't patch
  it silently.
- **Automated:** the validation tests above for each seat.
- **Manual test:** the route overlay (1A.5) can switch to show Player 2, 3, and 4.
  Each route starts at that player's home and ends at `C3`/`D4`.

#### [~] 1B.13 Win detection and game-over screen
- Victory only when all 7 of one player's coins reach `D4`. One finished coin
  does not win.
- Game-over screen: winner, number of captures per player, "New game" and "Home"
  buttons.
- **Manual test:** using the dev panel, mark six coins finished. The game does not
  end. Finish the seventh, and the game-over screen appears with the winner and a
  capture count.

### Phase 1B-screens check
**Phase 1B complete when:** 1B.1–1B.13 are `[x]` and a full 2-seat game
(1 human + 1 bot) can be played from setup to game over.

---

## Phase 1C: Quality

Goal: the game is pleasant to use and survives refreshes. Each task is
independent.

#### [~] 1C.1 Save and resume
- Save game state to localStorage after every move. A "Continue game" button
  appears on Home when a save exists.
- **Manual test:** start a game, make two moves, refresh the page, press
  **Continue game**. The board, turn, and coins are exactly as they were.

#### [~] 1C.2 New game and reset
- A visible "New game" action clears the save after confirmation.
- **Manual test:** press New game, confirm. The Home screen no longer offers
  Continue.

#### [~] 1C.3 Animations
- Coins animate along the path coordinate sequence, cell by cell.
- Respect reduced motion: jump instantly if the OS setting is on.
- **Manual test:** a move visibly slides the coin through each cell. In macOS
  Settings → Accessibility → Display → Reduce motion, the coin jumps instead.

#### [~] 1C.4 Accessibility pass
- Labels on all controls, visible focus rings, keyboard-only play, status
  messages in text (not just colour).
- **Manual test:** play one turn using only the Tab and Enter keys.

#### [~] 1C.5 Edge-case sweep
- Checked and fixed: refresh mid-bot-turn, double-clicking Throw, moving a coin
  onto a safe cell with an opponent already there, a capture that sends a coin
  home while it was on the final stretch.
- **Manual test:** each case listed above behaves as the PRD describes, with no
  error screen.

**Phase 1C complete when:** 1C.1–1C.5 are `[x]`.

---

## Phase 2: Online multiplayer (implemented locally; not deployed)

- Cloudflare deployment, room creation, invitation links, Durable Object rooms,
  WebSocket sync, server-authoritative validation, reconnection and cleanup.
- Phase 1 only prepares a `GameTransport` interface with a local adapter that
  makes no network requests (PRD section 11.2).

## Phase 3: Expansion (partly implemented)

- Confirmed Team Up rules (gate G5), more bot levels, game history, optional
  profiles, leaderboards or spectator features.

---

## Phase 3A: Fun features (first batch, implemented; awaiting manual test)

#### [~] 3A.1 Sound and vibration
- Synthesised sounds (no files): seeds, power throw, coin steps, kill, centre, your turn, no move, win,
  reactions and attacks. Switch in Settings (Game sounds, Vibration) and in the game menu (Sound).
- **Manual test:** play a pass-and-play game with sound on: every event above makes a sound. Turn Sound off in
  the menu: silence. On a phone with Vibration on, a kill and a power throw buzz.

#### [~] 3A.2 Rematch and game-over awards
- Pass and play: **Rematch** starts a fresh game with the same players and rules. Awards (top killer, luckiest
  thrower, unluckiest) and total throws show on the game-over card. Online rematch is not built yet.
- **Manual test:** finish a game (Settings → test mode helps). The card shows awards and Rematch; Rematch opens
  a new board with the same names.

#### [~] 3A.3 Live-feed commentary
- The live feed words kills, centre arrivals, power throws and cancelled numbers playfully. The Log in the menu
  stays plain.
- **Manual test:** kill a coin and bring one to the centre; the feed shows the playful lines, the menu Log the
  plain ones.

#### [~] 3A.4 Quick phrases and more attacks
- Eight one-tap phrases and three new attacks (banana peel, pie, confetti), online and pass and play.
- **Manual test:** open React: tap a phrase (a small bubble shows on your name); send each new attack at
  another player: it flies, bursts and leaves nothing behind.

#### [~] 3A.5 Online rematch
- After an online game, **Rematch** is a vote: it starts a fresh game with the same players once everyone still in
  the room has voted. A player who leaves does not block it.
- **Manual test:** play an online room to the end in two browser tabs. Press Rematch in one tab: the button shows
  waiting 1/2. Press it in the other: both tabs get a fresh board with the same names.

#### [~] 3A.6 Share the result
- **Share** on the game-over card makes a picture of the places and awards and opens the phone's share sheet, or
  saves a PNG on a computer.
- **Manual test:** press Share on the game-over card: a picture is shared or downloaded, with the winner, places,
  awards and totals.

#### [~] 3A.7 Replay
- **Watch the replay** on the game-over card steps through every move of the game, with play, pause, a slider and
  1x, 2x, 4x speed.
- **Manual test:** finish a game, open the replay: coins move step by step with a caption; the slider jumps to any
  point; Esc or the cross closes it.

## Phase 3B: Play aids (implemented; awaiting manual test)

#### [~] 3B.1 Move timer
- Settings → Move timer (Off, 20, 30 or 45 seconds). A thin bar under the current player's card runs down; at
  zero the best move is played for them. The 15-second throw timer is unchanged.
- **Manual test:** set 20 seconds, throw, then wait without moving: the bar empties and a move is played.

#### [~] 3B.2 Hint button
- When there is a choice of move, a **Hint** button appears beside the player's home. It pulses the suggested
  coin and says what to try. Switch it off in Settings.
- **Manual test:** reach a turn with two or more moves: press Hint; a coin pulses and a line appears. Turn Hint
  off in Settings: no button.

#### [~] 3B.3 Colour-blind colours and larger text
- Settings → Colour-blind friendly colours (a safe set of four seat colours; coins keep their different shapes)
  and Larger text (the game screen grows a little less, to keep every box clear).
- **Manual test:** turn both on: every screen is readable, nothing overlaps, and the four players' colours look
  clearly different.

## Phase 3C: Themes and practice (implemented; awaiting manual test)

#### [~] 3C.1 Themes
- Settings → Theme: Chalkboard (original), Wooden board, Festival, Night. They change the background, chalk and
  gold colours only; no layout moves.
- **Manual test:** pick each theme, open the home screen and a game: text is readable, nothing overlaps, the
  choice is kept after a refresh.

#### [~] 3C.2 Practice lessons
- How to play → "practice on the real board": six hands-on lessons (throw, bring a coin out, move, safe boxes,
  kill, the exact count to the centre) on the real board with the real rules. Next unlocks once the lesson is done.
- **Manual test:** do all six lessons: each glowing coin can be tapped, Try again resets, the last lesson offers
  Start playing.

#### [~] 3C.3 Telugu and Hindi (first pass)
- Settings → Language: English, తెలుగు, हिन्दी. Translated so far: Home, Settings, the game screen (buttons, name
  boxes, menu, reactions, quick phrases, attacks), the game-over card and awards, the replay and practice buttons.
  Not translated yet: Rules and How to play text, the setup and online screens, the live-feed commentary, and
  screen-reader labels. Untranslated text shows in English.
- **Manual test:** switch to each language: Home, Settings and a game show the new language, nothing overlaps,
  the choice is kept after a refresh. Ask a native speaker to check the wording.

## Phase 4: Admin login, analytics, reports and suggestions (implemented; awaiting manual test)

#### [~] 4.1 Admin account
- One admin account, set up on your computer with `npm run admin:setup` (asks for a username and password;
  stores only a salted hash as server secrets, never the password; writes `server/.dev.vars` for local dev and,
  if you say yes, runs `wrangler secret put` for the live site). The person icon on Home → Log in. The Profile
  screen shows the account; adding an email and changing the password there comes later.
- **Manual test:** run `npm run admin:setup`, then `npm run api:dev` and `npm run dev`. Log in with a wrong
  password (refused), then the right one (Analytics opens). After 5 wrong tries the login locks for 5 minutes.

#### [~] 4.2 Analytics dashboard
- Admin-only. Overview: people (new and returning), visits, games started and finished, errors, busiest hour,
  visits/games/errors over time, arrivals by hour, game modes, devices, languages, screens, and who is playing
  right now. Errors tab groups errors. Range: 24 hours, 7 or 30 days. Refreshes every 30 seconds.
- Players can switch off "Share anonymous usage" in Settings. No names or chat are ever sent.
- **Manual test:** play a game, then open Analytics: your visit and game appear. Hover a chart for exact numbers.

#### [~] 4.3 Report a problem
- Report a problem (person icon, game menu, or the error screen) asks what went wrong and sends it with the last
  20 steps (screen opened, options offered, move chosen, how the game answered), a snapshot of the game and the
  device. The player can read what will be sent first. Names are replaced by Seat 1, Seat 2...
- In Analytics → Reports: step-by-step view, status (New/Seen/Done), and "Copy for fixing" (plain text to paste).
- **Manual test:** in a game press Throw, open Menu → Report a problem, write a sentence, Send. It appears in
  Reports with the steps; "Copy for fixing" copies a readable write-up.

#### [~] 4.4 Suggestions
- Suggest an idea (same menus) with a category. Analytics → Suggestions lists them with filters and status.
- **Manual test:** send an idea; it shows in Suggestions; mark it Seen then Done.

## Phase 5: Accounts, profile and Google sign-in (implemented; awaiting manual test)

Setup for Google sign-in (one time, done by the owner):
1. In Google Cloud Console, create an OAuth client of type "Web application". Add the site address as an
   Authorized redirect URI, with a trailing slash (for example `https://vgame.example.com/` and, for testing,
   `http://localhost:5173/`). The app asks Google for the `openid email` scope only.
2. Give the room server the client id (it is public, not a secret): in `server/wrangler.toml` uncomment `[vars]`
   and set `GOOGLE_CLIENT_ID`, or set it in the Cloudflare dashboard. For local testing put
   `GOOGLE_CLIENT_ID=...` in `server/.dev.vars`.
3. Until the client id is set, nothing changes: there is no Google button and no welcome question.

#### [~] 5.1 Guest and welcome
- First visit (and a shared invite link) asks once: Continue with Google, or Continue as guest. Guests play
  everything; their history stays on the device. The choice is remembered.
- **Manual test:** open the site in a private window: the question shows; choose guest; reload: it does not
  come back. Play a game as a guest.

#### [~] 5.2 Google sign-in (email only)
- The sign-in checks Google's signed token on the server (signature, app, expiry, one-time nonce) and keeps
  only the verified email. No name or picture is requested or stored.
- **Manual test:** Continue with Google, pick an account: you return signed in. Log out and sign in again: the
  same account (same profile and history).

#### [~] 5.3 Profile
- Profile: a picture the player chooses (made small in the browser), a display name (other players see it; it
  is not the login name), an optional contact email, the login name, and Google linking. The display name
  fills the first name box when starting a game. "Delete my account" removes the account and its history.
- **Manual test:** add a picture and a display name, Save, refresh: they stay and show on the account button.

#### [~] 5.4 Game history on the account
- Finished games of a signed-in player are saved to the account; games already on the device are added at
  sign-in. History shows "Saved to your account".
- **Manual test:** sign in, finish a game, sign in on another device: the game is in the history there.

#### [~] 5.5 Admin account
- The admin signs in with the username and password (Sign in → Admin login) and has the same Profile. Linking
  Google from the admin profile lets the same Google email open the admin account later.
- `server/.dev.vars` on this computer holds only the salted password hash for local testing. For the live site
  run `npm run admin:setup` and answer y.

#### [~] 5.6 One sign-in page for everyone
- Sign in / Create an account is one page: Google, or a username and password. The admin signs in on the same
  form (no separate admin login). Creating an account asks for a display name, a username (3 to 20 letters,
  numbers, dots or underscores), a password (8 or more characters) and an optional email. The Google button is
  always shown; until the Google client id is set it says "not set up yet".
- On the live site: deploy with the root `wrangler.toml` (it now has the TELEMETRY and ACCOUNTS objects), run
  `npm run admin:setup` (answer y) so the login secrets exist, and set `GOOGLE_CLIENT_ID` for Google.
- **Manual test:** Create an account with a username, log out, sign in again; wrong password is refused; sign in
  as the admin on the same form and open Analytics.

#### [~] 5.7 Report in the game, voice input, platform logo
- Report a problem is a flag icon in the game's top bar (between Home and the live line), only while playing. It
  asks "Tell us briefly what happened", has a microphone to speak in English (browsers with speech recognition),
  and sends the last 20 steps without showing them. It is no longer in the home menus. The crash screen keeps
  its own Report button. Suggest an idea stays in the account menu and the game menu.
- The VGames platform logo is on the About screen under "Chintapikkala Aata" and, very small, at the bottom right
  of the home screen only.
- **Manual test:** in a game tap the flag, tap the microphone and say a sentence in English: it appears in the
  box. Send. Check the logo on About and on Home.

#### [~] 5.8 Corner layout on every phone; Throw replaces React in pass and play
- The four-corner layout (clockwise from the bottom-right: bottom home, left home, top home, right home; right-hand
  boxes right-aligned, left-hand boxes left-aligned) now also applies to shorter phones (480px tall and up), with
  tighter spacing. Phones on their side keep the old side layout.
- Pass and play: there is no React button. Throw sits in that spot on the box of the player whose turn it is
  (the row is always reserved, so boxes never change size). Online play is unchanged (React on your own box,
  Throw beside your home).
- **Manual test:** on a 360x640 phone start a 4-player pass-and-play game: boxes in the four corners as above;
  Throw appears on the current player's box and moves to the next player's box after each turn.

#### [~] 5.9 React pop-up in normal and fullscreen mode
- The React panel is now centred by its own full-screen container, and opens inside the fullscreen element when
  the game is fullscreen (before, it opened in the page body, which fullscreen hides).
- **Manual test (online game, on the tablet and the phone):** tap React in the normal screen: the panel shows in
  the middle; tap outside it: it closes. Go fullscreen, tap React: the panel shows. Send an emoji from each.

## Phase 6: Game clock, player counts and the players list (implemented; awaiting manual test)

#### [~] 6.1 Game clock
- Once a game starts, a small clock at the top centre shows minutes and seconds since the start (00:00). It
  stops when the game ends. Online, every player sees the same time (the server says what time it is). A saved
  pass-and-play game does not count the time it sat closed.
- Each bug report carries the game time on the report and on every step ("game 12:05"), so a problem can be placed
  in the game.
- **Manual test:** start a game: the clock counts up. Report a problem: in Analytics → Reports each step shows the
  game time.

#### [~] 6.2 Registered players and guests in Analytics
- Overview shows **Registered players** (with how many use Google or a username, and how many are new in the
  range), **Guests** (devices that never signed in; one person on two devices counts twice) and **Avg game time**.
- Click **Registered players** (or the Players tab) for the list: name, login, how they sign in, games played,
  total time played, when they joined and last played; search and sort (newest, most games, most time, played
  recently). Click a player for their full game history with each game's time.
- Finished games now record how long they took, for signed-in players' history and for the History screen.
- **Manual test:** create two accounts, finish a game in each, then open Analytics → Players: both are listed with
  games and time; click one to see the games.

#### [~] 6.3 Visits counted once; date filters; total visits on Home
- A refresh of a tab is the same visit: a visit is counted once per tab and once on the server, and the charts
  count each visit once. The admin's own browsing is not counted.
- Analytics: Today, Yesterday, Last 24 hours, 7 days, 30 days, or Pick dates (one day, or From and To). A day or
  two shows hour by hour; longer shows day by day, with days starting at the viewer's midnight.
- The home screen shows "Total visits" (every visit ever counted).
- **Manual test:** open the game and refresh five times: Analytics shows one visit. Open it in a private window:
  two visits, two people. Pick yesterday, today, and a span of dates: the numbers follow.

#### [~] 6.4 Throw button steady and sized to the screen; roomier player boxes
- The online Throw button no longer slides sideways when pressed (the general button press style moved it; it is
  now centred without a transform and a press only dims it).
- The Throw button's size follows the screen: about 144x50 on a small phone, 157x50 on a large phone, up to 240x55
  on a tablet; the pass-and-play Throw (on the player's box) grows from 87x38 to 138x42 the same way.
- Player boxes keep more room from the screen edges (22 to 41px at the sides on phones and tablets) and a little
  more space between their name, counts and Throw.
- **Manual test (online, on the phone):** press and hold Throw: it stays where it is, then the seeds fly. Check the
  boxes have clear space at the left, right and bottom and nothing overlaps.

#### [~] 6.5 Tablet layout and pop-ups in fullscreen
- Tablet (portrait): the board is centred at its full size (an old 920px cap had pushed it off centre), and the
  top player's box keeps clear of the Home and Report buttons, with its name and counts next to the board.
- The Report dialog now opens inside the fullscreen area, like the React panel and the leave-game question, so
  pop-ups show in fullscreen.
- **Manual test (tablet, fullscreen on):** open Report, the Home question and (online) React: each shows.

#### [~] 6.6 Pass and play: Throw beside each home, turned to face the player; red "yet to draw" dot
- In pass and play, Throw sits just beside the home semicircle of the player whose turn it is, turned to face
  them: upright for the bottom player, upside down for the top player, turned left for the left player and right
  for the right player (the device lies between the players). The player boxes are shorter again and start
  close to the board.
- Rule (unchanged, now visible): until every one of a player's 7 coins has come out of home at least once, a power
  number draws coins by itself and cannot move a running coin. A **red dot** by the player's home shows that some
  coins have never come out; it disappears once every coin has been drawn (one by one or together). A coin that
  is killed and goes home again does not bring the dot back. After that the player chooses: draw, or move.
- **Manual test:** start a 4-player pass-and-play game: each player's Throw appears by their own home, facing
  them. Red dots show at all four homes; a player's dot goes when their 7th coin has come out.

#### [~] 6.7 Phone clean-up: menus, icons, throw numbers, password eye
- Home (phone): Rules is an icon. The burger menu holds Sign in (or Profile / Analytics for the admin / Log out),
  Suggest an idea, Board and routes and About; the separate person icon is only on wide screens. Tapping outside
  closes the menu.
- Game: the top icons (Home, Sound, Fullscreen, three dots, the idea bulb) are plain icons with no circle, each a
  40px square tap area. The Report flag became a Sound on/off icon. The three-dots menu holds Report a problem,
  Suggest an idea and the Log (Home, New game and Sound are gone from it), opens on a tap and closes on a tap
  outside.
- Throw numbers shrink to fit beside the home, show "+N" for earlier ones in a very long run, and stay on screen and
  off the board. The red "yet to draw" dot now sits next to the player's name in their box.
- Sign in and Create account password boxes have a show/hide eye.
- **Manual test (phone):** open the burger menu on Home and the three-dots menu in a game: tap outside to close.
  Toggle the sound icon. Type a password and tap the eye.

#### [~] 6.8 Menus with icons, messages, game settings, red dot beside the home
- Every menu entry has an icon and a name. Log out is always the last entry. Only one menu is open at a time (opening
  the person menu closes the burger menu, and the other way round).
- A short message tells what happened: "Signed in as ...", "Signed in with Google", "You are signed out", "Google
  linked", "Your account was deleted".
- The three-dots menu in a game: Report a problem, Suggest an idea, Settings (theme, game sounds, vibration, changed
  right there) and Game log (shown only when tapped).
- The red "yet to draw" dot is back beside each home (the mirror of the gold dot), outside the grid; none is in a
  player box.
- **Manual test:** sign in and out and watch the messages; open the person menu then the burger menu (only one
  stays open); in a game open Settings, change the theme, close; open Game log.

#### [~] 6.9 Centre walk, no-move check, and the 5-second timer
- A coin going into the centre now walks every box on the way, including the box just before the centre, instead of
  stopping at C3 and jumping. The route and the counting are unchanged (the confirmed route: E3, E4, E5, D5, C5, C4,
  C3, D3, then the centre).
- Numbers bigger than any coin can use (one coin or several, power or normal) are cancelled by themselves with
  "no move"; tests cover several coins near the centre.
- The waiting timers (auto-throw, and the optional move timer) now start after 5 seconds: the bar appears after 5
  seconds of waiting and then runs down.
- **Manual test:** bring a coin into the centre and watch it pass D3. Leave the Throw button alone: nothing happens
  for 5 seconds, then the bar appears and runs down.

#### [~] 7.0 Rename to Ashta Chamma
- The game is now called **Ashta Chamma** (Telugu: అష్టాచెమ్మా) in the tab title, Home, About, board label and share
  image. The Cloudflare Worker is named `ashtachamma` in both `wrangler.toml` files (no "-api": one Worker serves the
  game and `/api/*`). Saved-data keys (`chintapikkala.*`) are kept so players do not lose saved games or sign-in.
- **Manual test:** open the app: the tab, Home and About show Ashta Chamma; share a result and check the image title.

#### [~] 7.1 Box numbers in reports, and fit to the visible page
- Every step and snapshot in a bug report now says where each coin is: its box (like D5) and step number, "home" or
  "centre", plus a box-by-box list of who stands where.
- The page height follows the visible area between the browser's bars (dvh), so nothing hides behind them.
- **Manual test:** play a few moves, open Report a problem, send it, and check the report in Admin shows the coin
  boxes. On a phone and tablet, open the game in the browser (bars showing): the whole screen is visible, and the
  bottom player and Throw button are not cut off.

#### [~] 7.2 Finer graphs, emails, per-player analytics, who raised a report
- Analytics: choose the graph detail (Auto, 1 min, 5 min, 15 min, Hour, Day); a new "Time spent playing" graph and a
  "Time played" total. Very fine steps over a long range are made coarser automatically (at most about 1500 points).
- Creating an account with a username now needs an email address (Google accounts already have one). We keep it only
  to reach the player; the form says so. A password account cannot remove its only email.
- Play time is counted per signed-in player while a game is on screen (a hidden tab does not count). The server works
  out who it is from the login token; the app never sends who it is.
- Reports and suggestions show who raised them: the login name (username or Google email), or a "Guest user" tag.
- Players list shows email, play time and last seen. Opening a player shows time played, games, visits, last seen,
  a 30-day graph, their reports and suggestions, and their game history.
- Not done: sending an email or push notification after Google sign-in (needs a mail service). The sign-in message
  inside the app now names the email.
- **Manual test (after deploy):** create an account without an email (blocked), then with one. Play a game for a
  minute, send a report and a suggestion, then sign out and send another as a guest. In Admin: Reports show your
  login name and "Guest user"; Players shows your email and about a minute of play; open your row to see the detail.
  In Overview, pick "1 min" and see the graph change.

#### [~] 7.3 The owner's devices are not visitors
- When the owner (admin) signs in on a device, that device is remembered as the owner's. From then on its visits, its
  device and its screens are left out of People, Visits, Guests, Devices and the home "Total visits" (what it added
  earlier is taken back once). Its games, game time and play time still count in the analytics.
- Not by IP address: people on the same wifi would be hidden too.
- **Manual test (after deploy):** note People, Visits and the home Total visits. Sign in as admin on a device, play a
  game for a minute, sign out, open the game again as a guest. People and Visits do not go up (the first sign-in on a
  device that was already counted lowers them by one). Games started and Time played include your game.

#### [~] 7.4 Home tidy, sound timing, revenge kill, badges
- Home: "How to play" now appears once, at the bottom (the desktop top-bar copy is gone).
- The seeds clatter is timed to when the seeds hit the ground (about 1.8 s after the throw), not when the result shows.
  The shadows under the seeds in the air are removed, so the seeds look sharp.
- The kill sound plays when the killer's coin has reached the cell, not while it is still walking.
- Revenge kill: the game keeps a kill matrix (who killed whose coins). A kill is a revenge kill when the victim has
  killed more of the killer's coins than the killer has killed of theirs. It shows the word "Revenge!" and plays a
  falling "faaah" (made with the browser's audio; no sound file). This is a label for sound and badges only: no rule.
- Badges (recognition only, no effect on play): First to draw, First kill, First into the pivot, First to the centre
  (one player each per game) and Revenge (once per player). A message appears when one is earned. The game-over screen
  shows how many the winner earned and a star for each badge; hover (computer) or tap (phone) a star for the reason.
- **Manual test:** play a game: listen that the clatter comes as the seeds land. Make a kill: the sound comes when your
  coin lands. Get killed, then kill back: "Revenge!" and the long sound. Finish a game and check the stars and notes.

#### [~] 7.5 Voice clips
- The clips in `assets/audio clips` are in the game. They play on their own: a kill (Fahhhh), a double kill (Sairam
  sairam), a triple or longer kill streak (Thaggedhe Le), a revenge kill (Sukhibava, instead of the other kill clip) and
  the first coin to the centre in the game (Party leda pushpa; later coins keep the chime). The clip starts when the
  killer's coin lands on the cell.
- A new speaker icon beside React (online games, like React) opens a list of the other ten clips. Picking one closes the
  list, plays it for everyone at the table (louder from the left or right side of the speaker), and shows the clip's name
  with a speaker on the speaker's own name card for a few seconds. The game carries on.
- Sound off in Settings silences the clips too. Four or more kills in a row also use the triple-kill clip (my choice).
- **Manual test:** online with two devices: tap the speaker icon, pick a clip: both hear it and both see the name on the
  sender's card. Make a kill, a double kill (two kills in one turn), a revenge kill, and bring the first coin to the
  centre: each plays its clip.

#### [~] 7.6 Even voice-clip levels
- Every clip is played at its own measured volume so they all sound equally loud (about -22 LUFS, a calm speaking level),
  with a safety limiter. Before: Fahhhh was at -2.9 LUFS (nearly full scale), Manchodivi at -25.6 LUFS. The sound files
  are untouched; the levels are in `src/audio/clips.ts`.
- **Manual test:** trigger every clip (kill, double kill, triple kill, revenge, first to the centre, and the ten from the
  speaker list): none should be louder or quieter than the others.

#### [~] 7.7 Smooth start and end of voice clips (the fade out was lengthened later: see 7.9)
- Each clip fades in and out, but only over the quiet part at that end of the recording (more than 26 dB below the voice),
  so no word is dimmed. Clips that start on the first syllable or stop right after the last get only a few milliseconds
  (enough to remove the click). A clip cut by a newer one fades out in 60 ms. Values are in `src/audio/clips.ts`.
- **Manual test:** play each clip (kill, double, triple, revenge, first to centre, and the speaker list): no click at the
  start or end, and the first and last words are fully heard.

#### [~] 7.8 Online Throw button beside the player's home (phone and tablet)
- In an online game on a phone or tablet, the Throw button now sits beside the player's own home, the same place and
  size as in pass and play, instead of the bottom-centre dock. Computers keep their place beside the home; a phone
  on its side (very short screen) keeps the corner button.
- **Manual test:** online on a phone and a tablet: on your turn, Throw appears beside your home on the home row, close to
  the thumb, and does not cover the throw numbers or the board edge. Pressing it throws.

#### [~] 7.9 A clear fade out on every voice clip
- Every clip now ends with a 0.3 second fade out (at most a third of a very short clip), even if it dims the last
  syllable a little: an abrupt end sounded bad. A clip cut by a newer one fades over 0.25 s while the new one starts.
  The fade in is unchanged (short, so the first word stays whole).
- **Manual test:** play several clips, and pick one clip right after another: every ending is smooth, with no cut.

#### [~] 7.10 Fix: a queued number was cancelled before another number could make it usable
- Bug report #2: with every coin at home, a 5 then a 4 were thrown. The game cancelled the 4 ("no move") before the
  5 had drawn a coin, so the 4 was lost even though it could move the newly drawn coin. Now a number with no move is
  kept while using the other queued numbers could make it usable, and is cancelled only when nothing can ever use it.
- **Manual test:** get every coin back home (or use test throws), throw a 5 then a 4: the 5 draws a coin and the 4 moves
  it. A lone 4 with every coin at home is still cancelled at once.

#### [~] 7.11 No bonus throw for a power number that cannot be used
- A power number now gives "throw again" only if it can be used somewhere: by a coin now, or after using the other
  numbers already waiting (see 7.10). Otherwise it is cancelled ("has no move") and the turn passes on, with no bonus.
  This works for every number, power or normal, and every position, not just a 5 and a 4.
- Replaces the earlier behaviour (a cancelled power number still gave an extra throw); the tests were changed to match.
- **Manual test:** bring your last coins to 4 boxes from the centre with nothing at home, then throw a 5, 6, 7, 11 or 14:
  it is cancelled and the turn passes with no extra throw. With a coin still at home, a 5 or 6 still draws it and gives
  the bonus throw.

#### [~] 7.12 Every screen has its own web address
- Each page now has its own address: /setup, /team-up, /team-up/choose, /team-up/online, /online, /board, /history,
  /rules, /about, /how-to-play, /practice, /login, /admin, /profile, /settings, /game. Refreshing, opening a link and
  the browser's Back and Forward buttons stay on (or return to) that page. Previously every refresh went home.
- /game resumes the saved pass-and-play game (home if there is none). An online lobby or game keeps its room code in
  the address (/online?room=CODE, /game?room=CODE), so a refresh rejoins it. Old invite links (/?room=CODE) still work.
  Unknown addresses open home.
- The Worker returns the game's page for page addresses (files and /api/* are untouched), and the build now uses an
  absolute base ("/") so nested addresses find their files.
- **Manual test (after deploy):** open the live site, go to Settings, Rules, About and others: refresh each: it stays.
  Press Back and Forward. Refresh in a game. Open https://your-site/rules directly in a new tab.

#### [~] 7.13 Admin manages emojis, phrases and voice clips; players keep favourites
- Admin dashboard has a new **Reactions** tab: add an emoji, add a quick phrase, upload a voice clip (mp3, m4a, wav, ogg; up
  to 20 seconds and 600 KB; its volume is set automatically to match the others). Any item, built-in or added, can be taken
  out of the list ("Shown / Hidden", reversible); items the admin added can also be deleted. The five clips that play on
  their own are not in this list.
- Players see the current list in React and the speaker button. The room server only accepts reactions from the current list
  (a hidden item cannot be sent).
- Signed-in players can star up to 5 emojis, 5 phrases and 5 voice clips. Their favourites are listed first in each panel,
  then the whole list with a star on each. Guests see the list without stars. Favourites are kept on the account.
- Needs a deploy: a new storage object (Catalog) is created by the migration in `wrangler.toml` (tag v3).
- **Manual test (after deploy):** admin: Analytics > Reactions: add an emoji, a phrase, and upload a clip; hide a built-in
  emoji. Two devices online: the new items appear in React / the speaker list; the hidden one is gone. Signed in: star a few
  (a sixth is refused), reopen: favourites come first. Send a custom emoji, phrase and clip: the other player sees/hears them.

#### [~] 7.14 No automatic voice clips: game sound effects instead, and every clip is a normal reaction
- The automatic voice clips are gone, and so is the admin's "Automatic game sounds" assignment. All 15 recorded clips
  (including Fahhhh, Sairam sairam, Thaggedhe Le, Sukhibava and Party leda pushpa) are ordinary voice reactions in the
  speaker list, available to every player (and to favourite).
- The game now makes its own sound effects: a single kill, a double kill, a triple (or longer) kill streak, a revenge
  kill and the first coin to the centre of the game (a level-up fanfare; later coins keep the chime). They use the
  browser's audio, so they need no files.
- **Manual test:** play: every kill makes a game-style hit, a double kill two hits, a triple kill three hits with a
  sparkle, a revenge a heavy boom; the first coin to the centre plays a fanfare. No voice clip plays by itself. Open the
  speaker list: all 15 clips are there. In Reactions (admin) the old "Automatic game sounds" box is gone.
