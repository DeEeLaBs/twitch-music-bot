# Chat Games

## Usage

Under **Chat Games**, choose a game and a content item, then click **Start Round**. Questions, words, hints, adventures, round duration, and number ranges are managed under **Settings & Content**. Valid changes are saved automatically. All game types include built-in sample content. At most one round runs channel-wide at a time; the existing prize wheel remains independent.

In the Overlay Designer under **Alerts -> Chat Games**, add, position, and scale the widget. Multiple overlay URLs display the same round. The designer preview is static and does not start a round. After evaluation, the result remains visible for eight seconds, then the output becomes transparent.

| Command | Permission / Effect |
| --- | --- |
| `!game start quiz` | Mods/Broadcaster: start the first saved quiz question |
| `!game start zahlen` | Mods/Broadcaster: start number guessing |
| `!game start wort` | Mods/Broadcaster: start the first saved word |
| `!game start abenteuer` | Mods/Broadcaster: start the first saved adventure |
| `!game finish` | Mods/Broadcaster: evaluate or close the current adventure vote; retry saving a failed evaluation |
| `!game cancel` | Mods/Broadcaster: cancel without awarding new points |
| `!game pause`, `!game resume` | Mods/Broadcaster: pause or resume an adventure |
| `!game choose 1` | Mods/Broadcaster: choose option 1 in a paused adventure |
| `!play <answer>` | Viewers: submit an answer, guess, or option number |
| `!points`, `!points top` | Viewers: own score / top 5; once per person every 30 seconds |

Aliases: `!spiel`, `!antwort`, `!punkte`. An optional third start parameter selects the saved content ID; in the dashboard, selection works without IDs. Commands are also registered under **Commands & Rules**. Management actions remain restricted to mods/broadcaster.

## Rules

- **Quiz:** Two to four choices; the first valid answer per person counts. Correct answers earn 10 points each when time expires or on manual evaluation.
- **Number Guessing:** Secret integer uniformly drawn with `crypto.randomInt` within the configured range. The first correct guess earns 10 points. Hints appear in the overlay and batched in chat.
- **Word Guess:** Guess the full word with `!play`; the first correct guess earns 10 points. NFKC normalization, German-aware lowercasing, punctuation removal, and whitespace collapsing apply. Umlauts and base letters stay distinct ("Äpfel" does not match "Apfel"). No fuzzy matching.
- **Adventure:** One vote per person per decision; vote changes are allowed. Majority wins; ties are broken uniformly at random and announced in chat. Without votes, the adventure pauses. Mods can pick an option or open a new voting window. No individual points. Ends after at most 30 decision steps.

Guesses and votes have a two-second per-person cooldown. Server processing order decides simultaneous correct guesses. Not every input produces a chat reply.

## Limits and Security

- Round duration: 10–300 seconds; number range within 1–10000.
- Up to 100 quiz questions, 100 words, 20 adventures with up to 50 scenes each and four choices per scene.
- Up to 1000 participants per round; up to 50000 persistently stored score accounts. Dashboard displays the top 100.
- Adventures require valid references and a path from every reachable scene to an ending. Cycles are allowed and bounded by the step limit.
- Only fresh IRC messages from the configured channel with a stable Twitch user ID are processed. Known duplicates, foreign shared-chat sources, bot echoes, and Channel Points inputs are excluded.
- Dedicated game output rate limit: at most 8 messages per 30 seconds, at least 2.5 seconds apart, max 380 UTF-8 bytes per message, bounded queue. Long contents are split.
- Settings and solutions are read only via the session-protected dashboard endpoint. The token-protected OBS endpoint never exposes settings, pre-evaluation solutions, participant IDs, or management tokens. Browser bundles also do not include server-side sample solutions.
- No extra permissions, external assets, downloads, or dependencies. Field text is rendered as React text.

Official Twitch limits: [Chat & Chatbots](https://dev.twitch.tv/docs/chat) and [IRC Concepts](https://dev.twitch.tv/docs/chat/irc/). Integration reuses the existing IRC login.

## Persistence and Recovery

`data/chat-games.json` stores settings, scores keyed by Twitch user ID, an active round marker, and the last 256 completion IDs. Display names are updated on subsequent point awards without creating duplicate accounts. Completion and points are written atomically together; results are only published after a successful write.

If saving an evaluation fails, the evaluation stays frozen and further answers are locked. Runtime controls or **Retry Save Evaluation** retry only that completion. Canceling discards the open evaluation without awarding points. On restart, interrupted rounds end without retroactive evaluation, while settings and saved scores are preserved.

An unreadable store is recovered from backup. If both are unreadable, files are preserved and write actions are blocked. There is no automatic leaderboard reset.

## Implementation and Verification

1. Shared model and validation in `chatGames.ts`; sample content exclusively in `server/gameDefaults.ts`.
2. `GameService`: rules, private solutions, timers, atomic completions, and rate-limited chat output.
3. `GameChat` and existing IRC parser: registered commands, roles, freshness, deduplication, and channel checks.
4. Protected API, dashboard content editor, and shared overlay widget.

Targeted tests verify all game types, vote changes, ties, cycles, timers, roles, the actual IRC parser, concurrent HTTP starts, stale adventure actions, private output, bundle boundaries, stable score identity, write failures, backup, restart, and chat limits with a controlled clock.
