import Snaky.CardsSound
import Snaky.Gen17s18.All

/-!
# Snaky is a first-player win on 17 × 17, within 18 Black moves

The strategy is Nándor Sieben's 18-move proof sequence for Snaky
([github.com/nandorsieben/Snaky](https://github.com/nandorsieben/Snaky),
`proof-sequence-18.html.gz`), which builds on OpenAI's Maker strategy (*Snaky in 21 Maker moves*,
2026, problem 187 in [github.com/openai/math](https://github.com/openai/math)).  It is converted to
cards by `../tools/sieben2cards.py` (`../third_party/sieben/cards-17x17-18.txt`, 1,973 cards, root
height 18); the conversion is untrusted.  The cards are generated as Lean data (`Snaky/Gen17s18/`,
by `../tools/cards2lean.py --name=Gen17s18`), the kernel evaluates the checker `cardOK` on every
card in chunks (`decide +kernel`, no `native_decide`), and `CTree.sound_in` proves an accepted card
set whose root card has height at most `k` gives `BlackWinsIn … k`.  This is the same checker and
soundness proof as `snaky_wins_15x15` and `snaky_wins_17x17_in_20` (`Result17.lean`, which also
holds the 17 × 17 non-vacuity anchors).
-/
namespace Snaky

/-- The root card 1972 of the 18-move 17 × 17 set has height at most 18. -/
theorem Gen17s18.root_height : (Gen17s18.getK 1972).all (fun c => decide (c.h ≤ 18)) = true := by
  decide +kernel

/-- **Snaky is a first-player win on 17 × 17 within 18 Black moves.**  On the empty 17-row ×
17-column board Black (Maker), moving first, forces a copy of Snaky by her 18th move.

English proof: as for `snaky_wins_17x17_in_20`, each card (A, S, p, h) says "Black owns A, White
owns nothing in S, Black plays p and wins within h moves"; the checker verifies that each White
reply inside S, and a White move outside S, is answered by a card of lower height, and that the
root card (A empty, h = 18) fits on the board. -/
theorem snaky_wins_17x17_in_18 : BlackWinsIn (placements 17 17 snaky) (17 * 17) 18 [] [] :=
  CTree.sound_in Gen17s18.tree_ok Gen17s18.root_ok Gen17s18.root_height

end Snaky
