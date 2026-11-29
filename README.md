# Snaky is a first-player win on 15 × 15

**▶ Play it: [snaky.gotrevor.org](https://snaky.gotrevor.org)** - you take White against Black's proved strategy, with move hints and a view of the proof's cards.

In Harary's achievement game for the Snaky hexomino (weak / maker-breaker version), the first
player wins on the empty 15 × 15 board, the board size in Harary's conjecture (OpenAI proved the
plane win in Lean in 2026; see `docs/notes/snaky.md`).  The evidence is an explicit
strategy-tree certificate checked by an independent checker:

```sh
./verify        # ~18 min and ~20 GB RAM, Python stdlib only
# VALID black wins 15x15 (25 node-positions checked, 25 nodes, plus 1749 cited files / 145906126 node-positions; 7 symmetric covers widened a support)
```

- `cert/snaky-15x15.tar.gz`: the certificate (1,750 JSON files, sha256 in `verify`)
- `checker/check.py`: the checker; `tests/`: its tests, including rejection of corrupted certificates
- `lean/`: the game and the theorem `Snaky.snaky_wins_15x15`, proved by a card checker that is proved sound and run on `cert/snaky-15x15-cards.txt` by the kernel, no `native_decide` (`tools/build-kernel`, about 9 min); `lean/Snaky/Controls.lean` holds falsification controls (Black wins a domino but not a straight tromino on 1 × 3; with no placements Black never wins, so a full board is a draw), and `lean/Comparator/` is a comparator harness
- **17 × 17 within 18 moves**, the best 17 × 17 bound we know of: `Snaky.snaky_wins_17x17_in_18` (`lean/Snaky/Result17s18.lean`) checks Nándor Sieben's 18-move proof sequence ([nandorsieben/Snaky](https://github.com/nandorsieben/Snaky)), which builds on the strategy in OpenAI's *Snaky in 21 Maker moves* ([openai/math](https://github.com/openai/math)), with the same card checker and kernel path; the cards are `third_party/sieben/cards-17x17-18.txt`, and the comparator harness is `lean/Comparator/Snaky17s18/`.  His earlier 20-move sequence is `Snaky.snaky_wins_17x17_in_20` (`lean/Snaky/Result17.lean`, `third_party/sieben/cards-17x17.txt`, `lean/Comparator/Snaky17/`)
- **9 × 9: Breaker wins** (2026-10-12): White prevents Black from ever completing Snaky on the empty 9 × 9 board, so Snaky's board number is between 10 and 15.  Certificate (115 MB) on the [`9x9-certs` release](https://github.com/gotrevor/snaky-15x15/releases/tag/9x9-certs), checked by the same `checker/check.py`, and checked in Lean as `Snaky.snaky_loses_9x9` in [`gotrevor/positional-games`](https://github.com/gotrevor/positional-games) by a checker proved sound (the run uses `native_decide`).  Details: `docs/notes/snaky-9x9.md`.
- `docs/notes/snaky.md`: the results, context and open questions, linking a page per result (`snaky-9x9.md`, `snaky-15x15.md`, `snaky-17x17.md`) and the checker's rules (`snaky-checker.md`)
- `web/`: a static page where you play White against Black's card strategy (`web/engine.js` follows the same card file the Lean theorem checks, asserting the soundness invariant at every move; tests in `web/test/`).  `tools/build-web` assembles `build/web/` for any static host; `tools/deploy-web --nine DIR` builds and deploys snaky.gotrevor.org, and refuses unless the checkout is a clean origin/main

Apache-2.0.
