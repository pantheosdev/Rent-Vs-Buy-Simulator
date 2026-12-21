# Review and plan, December 2026

State reviewed: `main` at fa1d628 (PR #102). This file replaces earlier handoff prompts. Phase 1 was completed in v2.95.0 and Phase 2 in v2.96.0; the score and bug list below describe the app before it.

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
5. **The heatmap ignores HBP, FHSA and foreign-buyer tax** (engine). It returns the same number with each of them on or off. Correction: an earlier version of this list included rent control, but the app does apply that itself.
6. **The IRD penalty is missing from the after-tax cash-out result** (engine). On and off give the same figure.
7. **False "Degenerate MC mismatch" error with HBP on** (engine).
8. **FHSA tax savings are only used to reduce closing costs**, so any excess is lost (code reading).
9. **Heatmap legend shows a stray "trace 1"** over the colour-bar title (live).

Fixed in v2.95.0: 1 to 7 and 9, plus problems found while fixing them (listed in the changelog). Bug 8 is planned for Phase 4.

Why the old tests missed bug 1: every engine suite ran with "renter invests closing costs" off, while the app has it on.

## Product problem

The before-tax and after-tax cards can name opposite winners. At $4,010 rent, before-tax says renting by $5,860 and after-tax says buying by $294,704. A user needs one answer.

## Policy gaps

- CMHC adds 0.20% for amortization over 25 years. The premium function has no amortization input.
- No GST/HST handling for new homes. Ontario relief reported for agreements from April 2026 to March 2027 makes this material (up to $130,000).
- HBP five-year repayment grace ended in the code on 2025-12-31. Fixed in v2.96.1: Bill C-30 extended it to 2028-12-31.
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

## Blueprint: the whole product

Four layers. Each may only use the ones below it, and CI enforces that.

```
rbv2/
  app.py                 page layout only
  ui/                    draws things; contains no math and no tax rules
    theme.py             colours, sizes, chart style: the only place they are defined
    inputs_main.py       the main questions
    inputs_more.py       "More assumptions"
    answer.py            verdict sentence and key numbers
    charts.py            every chart
    tab_costs.py  tab_what_if.py  tab_method.py
    text.py              all labels and help text
  outputs/               pdf.py, csv.py, scenario_file.py
  model/                 the math; never imports Streamlit
    inputs.py            one typed, validated input object
    mortgage.py          payments, renewals, penalty
    purchase.py          cash to close
    simulate.py          the only monthly loop
    results.py           verdict, break-even, costs, sensitivity
    risk.py              many runs of simulate.py for the likely range and heatmap
  policy/                dated tables, each with an official link
    federal.py  ontario.py  toronto.py  bc.py  quebec.py  montreal.py
```

How they talk: the screen builds one `Inputs` object, the model returns one `Results` object, and every card, chart, table, PDF and export reads that same object. Two parts of the screen therefore cannot disagree.

Rules: no file over about 400 lines; no silent `except`; the same rule is never written twice; a wrong or missing input shows a plain message instead of a number.

### Every input and where it goes

Current keys in brackets. Unkeyed controls are described in words.

**Main screen (11)**

| Question | Replaces |
|---|---|
| Where is the home? | `province`, `toronto`, `city_preset`; fills typical local values |
| Home price | `price` |
| Down payment | `down` |
| Mortgage rate | `rate` |
| Amortization | `amort` |
| First-time buyer? | `first_time` |
| Condo fees | `condo` |
| Rent for a similar home | `rent` |
| How long will you stay? | `years` |
| Home price growth | `apprec` |
| Investment return | `buyer_ret`, `renter_ret` as one number |

**More assumptions, four closed groups**

| Group | Fields |
|---|---|
| Buying | `purchase_legal_fee`, `home_inspection`, `other_closing_costs`, `sell_cost_pct`, `home_sale_legal_fee`, `p_tax_rate_pct`, `maint_rate_pct` merged with `repair_rate_pct`, `h_ins`, `o_util`, condo fee growth as one field (`condo_inf_mode`, `condo_inf_spread`, `condo_inf_custom`), special assessment amount and year (`special_assessment_amount`, `special_assessment_year`), `new_construction`, `is_foreign_buyer`, `down_payment_source` |
| Renting | `rent_inf`; rent control as one choice of guideline, custom or none (`rent_control_enabled`, `rent_control_frequency`, `rent_control_cap_pct`); `moving_cost`, `moving_freq`, `r_ins`, `r_util` |
| Programs | HBP: `hbp_enabled`, `hbp_withdrawal`. FHSA: `fhsa_enabled`, then balance and amount contributed instead of `fhsa_years_contributed`, `fhsa_annual_contribution`, `fhsa_return_pct` |
| Taxes and money | One marginal tax rate replacing `investment_tax_mode`, `tax_r`, `cg_tax_end`, `fhsa_marginal_tax_rate_pct`; registered room (`reg_shelter_enabled`, `reg_initial_room`, `reg_annual_room`) as two fields; `is_principal_residence`; `general_inf`; `invest_surplus_input` becomes "How much of the monthly difference would you really invest?" from 0 to 100% |

**What if tab**

| Tool | Fields |
|---|---|
| Rates at renewal | `rate_mode`, `rate_reset_years`, `rate_reset_to`, `rate_reset_step_pp`, the +2% stress test, and breaking the mortgage early (`ird_enabled`, `mortgage_term_years`, `ird_rate_drop_pp`) |
| Likely range | on/off, `ret_std_pct_ui`, `apprec_std_pct_ui`, `market_corr_input` |
| Low, middle, high outlook | `scenario_select` |
| Heatmap | `hm_axes` and its metric |
| What matters most | sensitivity ranking, always in the headline measure |
| Compare A and B | two saved scenarios side by side |

**Removed**

| Item | Why |
|---|---|
| `ui_mode`, `expert_mode` | One screen with closed groups does this job |
| `num_sims`, `hm_grid_size`, `hm_mc_sims`, `bias_mc_sims`, `public_seed_mode`, `mc_seed` | Technical settings the app should choose |
| `renter_uses_closing_input` | Switching it off makes the comparison unfair |
| `discount_rate` | Today's dollars will use inflation |
| `show_liquidation_view`, `assume_sale_end` | The headline always sells at the end; a "if you keep the home" line is shown beside it |
| `tax_rules_asof` | Shown as a "rules checked on" date instead |
| `cg_inclusion_policy`, `cg_inclusion_threshold` | Models a tax change that was cancelled |
| `nw_show_be_marker`, `nw_shade_negative`, `hm_visual_smooth`, `buyer_series_mode`, `rent_series_mode`, `uc_view`, `bias_dash_mode`, `bias_dash_mc_metric`, `bias_dash_use_pv`, monthly/yearly table switch | The app should pick one good view |
| `city_preset_filter_region`, `city_preset_filter_type`, `city_preset_filter_query` | One searchable list is enough |
| `special_assessment_month_in_year` | No useful precision |
| `assessed_value`, `ns_deed_transfer_rate_pct` | Only for provinces that are hidden for now |

**Owner to decide:** the income and budget limits (`budget_enabled`, `budget_allow_withdraw` and three amounts), the crisis event (`crisis_enabled` and four settings), and the share link. Recommendation: remove the first, keep the crisis as a single "market crash" button in What if, and drop the link in favour of the scenario file.

### Every result and where it goes

| Today | New place |
|---|---|
| Before-tax and after-tax banners | One verdict sentence, plus the break-even year |
| Eight detail cards | Four: cash to close, monthly cost of each, net worth of each |
| Net-worth chart | Directly under the verdict |
| Cash-to-close breakdown | Opens from the cash-to-close number |
| Net-worth table with present-value columns | Yearly table, closed by default |
| Costs tab: 3 charts, 5 tables | One "where the money goes" chart and one table |
| Heatmap, bias dashboard, A/B compare | What if tab |
| Assumptions, clarifications, province notes | "How this is calculated": every rule, its value, official link, date checked |
| Diagnostics, effective inputs, run snapshot | Removed from the screen; covered by tests |
| 12 download buttons | Three: PDF, yearly CSV, scenario file |

### Look

- **Eight colour roles only:** background, surface, text, quiet text, line, Buy, Rent and a warning colour for problems. Today the theme file has 43 solid and 175 semi-transparent colours.
- Buy and Rent colours are used only for data, are the same everywhere including the PDF, and always have a word beside them. Red and green are not used for who wins.
- Four text sizes, 16px body text. Today most custom text is 12px.
- Space and headings separate sections, not boxes. Light and dark both designed.
- Exact colours are chosen from the mock-ups, not in this document.

### Wording and numbers

- Plain questions, no "NW", "PV", "Δ", "pp" or "CapEx".
- Verdict rounded to the nearest $1,000. Exact amounts in the table and exports.
- If a small change in the assumptions flips the result, say "Too close to call". The threshold is set and tested in Phase 4.
- Results state the assumptions they depend on most.

### How it renders

- Changing an input updates the answer at once, with no Run button.
- The heatmap and likely range run only when their tab is open, so they never slow the main answer.
- The answer stays visible while editing: beside the inputs on a computer, above them on a phone.
- Targets, on the same machine as this review: first load under 4 seconds (now about 10), change to answer under 0.5 seconds (now about 0.55).
- Keyboard and screen-reader labels on every input, and readable contrast in both modes.

## Phases

One PR each. Each must pass its check before the next starts.

1. **Done (v2.95.0). Fix the live app's math.** Bugs 1 to 7 and 9. Check: the null test and independent-model test are added and pass; single run, Monte Carlo and heatmap agree with every option on.
2. **Clean the base.** Done in v2.96.0, except deleting merged branches, which needs the owner. Pin versions, make mypy and formatting really fail, close duplicate PRs and stale branches (with owner approval). Check: a deliberate type error turns CI red.
3. **Design first.** Clickable mock-up of the whole product, computer and phone, light and dark, with real corrected numbers. Check: owner approves fields, colours, wording and layout. This comes before the new engine because the screen decides which inputs and results the engine needs.
4. **New model and policy tables, Ontario.** HST, CMHC surcharge, FHSA (bug 8). Check: matches the independent model to the cent and at least 10 hand-worked scenarios.
5. **New screen** built to the approved mock-up. Check: usable on a phone, answer visible without scrolling, every item in this blueprint accounted for.
6. **BC, then Quebec** including Montreal brackets. Check: every rate matched to an official page.
7. **Local use and switch-over.** One-command start on Windows and Mac, scenarios saved to a local file, old scenario files still open. Old app removed only after owner sign-off.

| After phase | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Expected score | 60 | 66 | 66 | 80 | 91 | 96 | 99 |

These are targets, to be re-scored after each phase.

## Appendix: independent model used for bug 1

Covers the before-tax result with no optional programs. `c` holds the engine's inputs; `close` is total closing costs.

```python
def reference(c, ret=0.07, growth=0.035):
    monthly = lambda x: (1 + x) ** (1 / 12) - 1
    i = (1 + c["rate"] / 200) ** (1 / 6) - 1
    loan, home, rent = c["mort"], c["price"], c["rent"]
    pay = loan * i / (1 - (1 + i) ** -c["nm"])
    renter, buyer = c["down"] + c["close"], 0.0  # same starting cash; buyer has spent it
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
        renter *= 1 + monthly(ret)
        buyer *= 1 + monthly(ret)
        home *= 1 + monthly(growth)
        loan = max(0, loan - (pay - loan * i)) if loan > 0 else 0
        ins, util, r_ins, r_util = (x * (1 + infl) for x in (ins, util, r_ins, r_util))
        fees *= 1 + monthly(c["condo_inf"])
        if k % 12 == 0:
            rent *= 1 + c["rent_inf"]
    return home * (1 - c["sell_cost"]) - c["home_sale_legal_fee"] - loan + buyer, renter
```
