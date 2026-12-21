# Review and plan, December 2026

State reviewed: `main` at fa1d628 (PR #102). This file replaces earlier handoff prompts. No application code was changed during the review.

## Score: 48 / 100

| Area | Now | Target | Why it scores this today |
|---|---|---|---|
| Math correctness | 13 / 30 | 29 | Core mortgage and growth math is right. Closing costs are counted twice, HBP is modelled wrongly, views disagree |
| Policy data (taxes, rebates, premiums) | 10 / 15 | 15 | Transfer tax tables mostly right. Gaps in new-home HST, CMHC 30-year surcharge, Montreal, HBP dates |
| Reliability and tests | 7 / 15 | 15 | 413 tests pass, but none caught the bugs below. Errors are often silently swallowed |
| Architecture | 4 / 15 | 15 | 9,254-line `app.py`; the monthly simulation is written several times |
| Look and usability | 6 / 15 | 15 | 78 inputs, inputs before the answer, heavy custom styling |
| Features | 8 / 10 | 10 | Strong set, needs trimming rather than adding |

The ceiling is 99: future returns, rates and tax rules cannot be known, so no such tool can be perfectly right.

## Confirmed bugs

"Live" means reproduced in the running app. "Engine" means reproduced by calling the engine directly.

1. **Closing costs are counted twice** (live + engine). The renter is given the closing cash to invest, and the buyer also has it subtracted from net worth. Null test: both start with $810,775, nothing grows, closing costs are $10,775. The buyer should end with $800,000; the engine says $789,225. In five scenarios the engine differs from an independent model by exactly the closing costs. At $4,010 rent the app says renting leads by $5,860; corrected, buying leads by about $4,900. See `engine.py` around lines 3113 and 3417, plus the Monte Carlo and heatmap copies.
2. **HBP repayments are treated as money lost** (live + engine). They go back into the buyer's own RRSP. A $60,000 withdrawal is penalised by about $179,000 over 25 years at default returns.
3. **Toronto's 10% non-resident tax is shown but not charged** (live). The screen quotes about $280,000 on an $800,000 home; cash to close rises by $200,000. `_build_cfg` does not pass `toronto`.
4. **Toronto land transfer tax disappears when price or down payment is overridden** (engine, using the app's input set). Overriding the down payment with its own current value lowers cash to close by $8,000. This affects sensitivity results. Same cause as 3.
5. **The heatmap ignores HBP, FHSA, foreign-buyer tax and rent control** (engine). It returns the same number with each of them on or off.
6. **The IRD penalty is missing from the after-tax cash-out result** (engine). On and off give the same figure.
7. **False "Degenerate MC mismatch" error with HBP on** (engine).
8. **FHSA tax savings are only used to reduce closing costs**, so any excess is lost (code reading).
9. **Heatmap legend shows a stray "trace 1"** over the colour-bar title (live).

## Product problem

The before-tax and after-tax cards can name opposite winners. At $4,010 rent, before-tax says renting by $5,860 and after-tax says buying by $294,704. A user needs one answer.

## Policy gaps

- CMHC adds 0.20% for amortization over 25 years. The premium function has no amortization input.
- No GST/HST handling for new homes. Ontario relief reported for agreements from April 2026 to March 2027 makes this material (up to $130,000).
- HBP five-year repayment grace ends in the code on 2025-12-31. Secondary sources now say 2028-12-31. Confirm with CRA.
- Montreal presets use the Quebec baseline schedule, not Montreal's higher brackets.
- Rent-increase guidelines: Ontario 2.1% (2026) and 1.9% (2027); BC 2.3% and 2.2%. The app defaults to 2.5%.
- Quebec's tooltip text shows old thresholds although the calculation uses the 2026 ones.
- The federal foreign-buyer ban is not mentioned. It is due to end 2027-01-01, with an extension to 2029 proposed. Confirm.

Official government pages could not be opened from the review environment. Confirm every figure on the official page before coding it.

Checked and matching: Toronto MLTT on $4M ($105,475), BC first-time buyer thresholds, 2026 Quebec base thresholds, Quebec premium tax change in 2027.

## Resilience problems

- `app.py` has 280 `except` blocks, 137 of which do nothing. Failures are hidden.
- `theme.py` has 1,306 `!important` rules overriding Streamlit.
- Requirements are unpinned. Streamlit warns that `st.components.v1.html`, used by the app, is scheduled for removal.
- CI's mypy step finds no files in the excluded `rbv/qa` folder and stops without checking. `continue-on-error` hides it.
- CI runs `ruff format .`, which rewrites files instead of failing.
- 9 open PRs (three are duplicates: #103, #107, #108) and about 30 stale branches.

## Decisions

- **Provinces:** Ontario first, to a verified standard. Then BC, then Quebec. Hide the rest until verified, or let the user type their own transfer tax.
- **Approach:** build a small new engine and screen beside the current app in the same repo. Keep the live app running until the new one passes every check. Do not split `app.py` in place; that broke the page in PRs 44 and 45.
- **Stay on Streamlit.** It runs locally with one command. The look comes from overriding it, not from Streamlit itself.
- **One headline:** after tax, after selling, in today's dollars.

### Target structure

```
rbv2/
  inputs.py       one typed, validated input object; no guessing of units
  engine.py       one monthly loop, used by the headline, Monte Carlo and heatmap
  policy/         dated tables with source links: federal, ontario, bc, quebec
  results.py      verdict, breakeven, cash to close
  ui/             short files, one per screen section
```

No engine file over about 400 lines, and no silent `except`.

### Keep, move, remove

- **Main screen:** verdict in one sentence, net-worth chart, cash to close, monthly cost, break-even year. About 10 inputs.
- **"More assumptions":** remaining inputs, city presets, HBP, FHSA.
- **"What if" tab:** heatmap, sensitivity, likely range (Monte Carlo), A/B compare.
- **Keep:** save/load and PDF.
- **Remove:** gradients, glow, emoji, pill headings, nested cards, custom tooltips, Basic/Advanced switch, always-visible Stop button, performance profiles.
- **Look:** light and dark, system font, one accent colour, Streamlit's own theme settings, almost no custom CSS.

## Phases

One PR each. Each must pass its check before the next starts.

1. **Fix the live app's math.** Bugs 1 to 7 and 9. Check: the null test and independent-model test are added and pass; single run, Monte Carlo and heatmap agree with every option on.
2. **Clean the base.** Pin versions, make mypy and formatting really fail, close duplicate PRs and stale branches (with owner approval). Check: a deliberate type error turns CI red.
3. **New engine, Ontario.** Dated policy tables with sources, HST, CMHC surcharge, FHSA (bug 8). Check: matches the independent model to the cent and at least 10 hand-worked scenarios.
4. **New screen.** Check: usable on a phone, answer visible without scrolling, about 10 main inputs, owner approves the look from screenshots first.
5. **BC, then Quebec** including Montreal brackets. Check: every rate matched to an official page.
6. **Local use and switch-over.** One-command start on Windows and Mac, scenarios saved to a local file. Old app removed only after owner sign-off.

| After phase | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Expected score | 60 | 66 | 80 | 91 | 96 | 99 |

These are targets, to be re-scored after each phase.

## Appendix: independent model used for bug 1

Covers the before-tax result with no optional programs. `c` holds the engine's inputs; `close` is total closing costs.

```python
def reference(c, ret=0.07, growth=0.035):
    monthly = lambda x: (1 + x) ** (1 / 12) - 1
    i = (1 + c["rate"] / 200) ** (1 / 6) - 1
    loan, home, rent = c["mort"], c["price"], c["rent"]
    pay = loan * i / (1 - (1 + i) ** -c["nm"])
    renter, buyer = c["down"] + c["close"], 0.0   # same starting cash; buyer has spent it
    assessed = c["price"]
    ins, util, r_ins, r_util, fees = c["h_ins"], c["o_util"], c["r_ins"], c["r_util"], c["condo"]
    infl = monthly(c["general_inf"])
    cap = (1 + infl) * 1.005 ** (1 / 12)
    n = c["years"] * 12
    for k in range(1, n + 1):
        assessed = min(assessed * cap, home) if home >= assessed else max(assessed / cap, home)
        own = (pay if loan > 0 else 0) + assessed * c["p_tax_rate"] / 12
        own += home * (c["maint_rate"] + c["repair_rate"]) / 12 + ins + util + fees
        move = c["moving_cost"] if k % int(c["moving_freq"] * 12) == 0 and k != n else 0
        renting = rent + r_ins + r_util + move
        renter += max(0, own - renting)
        buyer += max(0, renting - own)
        renter *= 1 + monthly(ret); buyer *= 1 + monthly(ret); home *= 1 + monthly(growth)
        loan = max(0, loan - (pay - loan * i)) if loan > 0 else 0
        ins, util, r_ins, r_util = (x * (1 + infl) for x in (ins, util, r_ins, r_util))
        fees *= 1 + monthly(c["condo_inf"])
        if k % 12 == 0:
            rent *= 1 + c["rent_inf"]
    return home * (1 - c["sell_cost"]) - c["home_sale_legal_fee"] - loan + buyer, renter
```
