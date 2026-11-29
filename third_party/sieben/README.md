# Sieben's Snaky proof sequences, as cards

Nándor Sieben's proof sequences for Snaky ([nandorsieben/Snaky](https://github.com/nandorsieben/Snaky)),
converted to the card text format by `tools/sieben2cards.py`.  Both build on OpenAI's strategy (*Snaky in 21 Maker
moves*, [openai/math](https://github.com/openai/math)).

## The 18-move sequence: `cards-17x17-18.txt`

From `proof-sequence-18.html.gz` at `da8236f`, sha256 `a49656b8…fd1926d7`.  The 17 × 17 page
(`web/17x17.html`) plays it.

- His HTML: 1,658 situations.  The root has one Maker stone at depth 17, so Maker wins within 18
  moves; its region (248 cells plus the stone) spans 17 × 17.
- Converted: 1,973 cards, root height 18.
- Checked: `lean/.lake/build/bin/cardcheck third_party/sieben/cards-17x17-18.txt` prints
  `VALID cards=1973 root=1972 board=17x17`.
- Proved: `Snaky.snaky_wins_17x17_in_18` (`lean/Snaky/Result17s18.lean`), the kernel running that
  checker on this set (`lean/Snaky/Gen17s18/`, from `tools/cards2lean.py --name=Gen17s18`).

Regenerate: `tools/sieben2cards.py proof-sequence-18.html.gz third_party/sieben/cards-17x17-18.txt`.

## The 20-move sequence: `cards-17x17.txt`

From `proof-sequence-20.html.gz` at `a0a36dd`, sha256 `0485b874…dc082d55`.  `web/17x17-20.html`
plays it.  Published with his permission (email to Trevor Morris, 2026-10-08).

- His HTML: 1,510 situations, each "Maker's stones, Breaker to move", every region cell labelled
  with the situation after Breaker plays there and Maker answers.  The root has one Maker stone
  at depth 19, so Maker wins within 20 moves; its region (250 cells plus the stone) spans 17 × 17.
- Converted: 1,738 cards, root height 20 (heights recomputed as the longest line).
- Checked: `lean/.lake/build/bin/cardcheck third_party/sieben/cards-17x17.txt` prints
  `VALID cards=1738 root=1737 board=17x17`, the same checker as `Snaky.snaky_wins_15x15` uses,
  compiled.
- Proved: `Snaky.snaky_wins_17x17_in_20` (`lean/Snaky/Result17.lean`), the kernel running that
  checker on this set (`lean/Snaky/Gen17/`, from `tools/cards2lean.py --name=Gen17`).  The Lean
  proof is posted with his permission (email, 2026-10-09).

Regenerate: `tools/sieben2cards.py proof-sequence-20.html.gz third_party/sieben/cards-17x17.txt`.
