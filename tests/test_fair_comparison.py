"""Checks that the rent-vs-buy comparison is fair, using answers worked out independently.

These tests do not reuse engine helpers to build the expected values. They exist because an
earlier suite with high coverage passed while closing costs were being counted twice.
"""

import numpy as np
import pytest

from rbv.core.engine import run_heatmap_mc_batch, run_simulation_core
from rbv.core.purchase_derivations import enrich_cfg_with_purchase_derivations

BASE = {
    "years": 25,
    "price": 800_000.0,
    "down": 160_000.0,
    "rent": 3_000.0,
    "rate": 4.75,
    "rent_inf": 0.025,
    "general_inf": 0.025,
    "sell_cost": 0.05,
    "p_tax_rate": 0.01,
    "maint_rate": 0.01,
    "repair_rate": 0.005,
    "condo": 0.0,
    "condo_inf": 0.04,
    "h_ins": 150.0,
    "o_util": 200.0,
    "r_ins": 30.0,
    "r_util": 100.0,
    "moving_cost": 2_000.0,
    "moving_freq": 5.0,
    "nm": 300,
    "province": "Ontario",
    "first_time": True,
    "toronto": False,
    "assume_sale_end": True,
    "is_principal_residence": True,
    "show_liquidation_view": True,
    "cg_tax_end": 22.5,
    "home_sale_legal_fee": 2_000.0,
    "discount_rate": 0.03,
    "asof_date": "2026-03-01",
    "prop_tax_growth_model": "Hybrid (recommended for Toronto)",
    "prop_tax_hybrid_addon_pct": 0.5,
    "purchase_legal_fee": 1_800.0,
    "home_inspection": 500.0,
    "canadian_compounding": True,
}
NOTHING_HAPPENS = {
    k: 0.0
    for k in (
        "rate rent_inf general_inf sell_cost p_tax_rate maint_rate repair_rate condo condo_inf h_ins o_util "
        "r_ins r_util moving_cost home_sale_legal_fee rent"
    ).split()
} | {"years": 1, "down": 800_000.0}


def make(**changes):
    return enrich_cfg_with_purchase_derivations({**BASE, **changes})


def run(cfg, buyer=7.0, renter=7.0, growth=3.5, renter_invests_closing=True, invest=True, **kw):
    return run_simulation_core(cfg, buyer, renter, growth, invest, renter_invests_closing, 0.8, **kw)


def advantage(df, view="Net Worth"):
    """Buyer minus renter at the end of the horizon."""
    return float(df[f"Buyer {view}"].iloc[-1] - df[f"Renter {view}"].iloc[-1])


def reference(c, ret=0.07, growth=0.035):
    """Separate, deliberately simple model: before tax, fixed rate, no optional programs."""

    def monthly(x):
        return (1 + x) ** (1 / 12) - 1

    i = (1 + c["rate"] / 200) ** (1 / 6) - 1
    loan, home, rent = c["mort"], c["price"], c["rent"]
    pay = loan * i / (1 - (1 + i) ** -c["nm"])
    renter, buyer = c["down"] + c["close"], 0.0  # same starting cash; the buyer has spent it
    assessed = c["price"]
    ins, util, r_ins, r_util, fees = c["h_ins"], c["o_util"], c["r_ins"], c["r_util"], c["condo"]
    infl = monthly(c["general_inf"])
    cap = (1 + infl) * 1.005 ** (1 / 12)
    months = c["years"] * 12
    for k in range(1, months + 1):
        assessed = min(assessed * cap, home) if home >= assessed else max(assessed / cap, home)
        own = (pay if loan > 1e-6 else 0) + assessed * c["p_tax_rate"] / 12
        own += home * (c["maint_rate"] + c["repair_rate"]) / 12 + ins + util + fees
        move = c["moving_cost"] if k % int(c["moving_freq"] * 12) == 0 and k != months else 0
        renting = rent + r_ins + r_util + move
        renter = (renter + max(0, own - renting)) * (1 + monthly(ret))
        buyer = (buyer + max(0, renting - own)) * (1 + monthly(ret))
        home *= 1 + monthly(growth)
        loan = max(0, loan - (pay - loan * i))
        ins, util, r_ins, r_util = (x * (1 + infl) for x in (ins, util, r_ins, r_util))
        fees *= 1 + monthly(c["condo_inf"])
        if k % 12 == 0:
            rent *= 1 + c["rent_inf"]
    return home * (1 - c["sell_cost"]) - c["home_sale_legal_fee"] - loan + buyer, renter


# --- Closing costs count exactly once ---------------------------------------------------------


@pytest.mark.parametrize("renter_invests_closing", [True, False])
@pytest.mark.parametrize("view", ["Net Worth", "Liquidation NW"])
def test_when_nothing_happens_the_gap_is_exactly_the_closing_costs(renter_invests_closing, view):
    cfg = make(**NOTHING_HAPPENS)
    df = run(cfg, 0.0, 0.0, 0.0, renter_invests_closing)[0]
    assert cfg["close"] > 5_000
    assert advantage(df, view) == pytest.approx(-cfg["close"], abs=0.01)


def test_when_nothing_happens_the_buyer_owns_the_house_and_the_renter_keeps_the_cash():
    cfg = make(**NOTHING_HAPPENS)
    last = run(cfg, 0.0, 0.0, 0.0)[0].iloc[-1]
    assert last["Buyer Net Worth"] == pytest.approx(800_000, abs=0.01)
    assert last["Renter Net Worth"] == pytest.approx(800_000 + cfg["close"], abs=0.01)


@pytest.mark.parametrize(
    "changes",
    [
        {},
        {"rent": 4_010.0},
        {"years": 5},
        {"price": 850_000.0, "down": 170_000.0, "toronto": True, "condo": 650.0, "p_tax_rate": 0.0066},
        {"province": "British Columbia", "price": 900_000.0, "down": 180_000.0, "condo": 575.0},
        {"price": 600_000.0, "down": 60_000.0, "rent": 2_800.0},
        {"first_time": False, "nm": 360, "years": 30},
    ],
)
def test_engine_matches_the_independent_model(changes):
    cfg = make(**changes)
    last = run(cfg)[0].iloc[-1]
    buyer, renter = reference(cfg)
    assert last["Buyer Net Worth"] == pytest.approx(buyer, abs=0.05)
    assert last["Renter Net Worth"] == pytest.approx(renter, abs=0.05)


# --- Home Buyers' Plan: repayments return to the buyer's own RRSP --------------------------------


@pytest.mark.parametrize("view", ["Net Worth", "Liquidation NW"])
@pytest.mark.parametrize("rent", [3_000.0, 9_000.0])
def test_hbp_matches_using_the_same_money_from_ordinary_savings(view, rent):
    hbp = run(make(hbp_enabled=True, hbp_withdrawal=60_000.0, rent=rent))[0]
    savings = run(make(down=220_000.0, rent=rent))[0]
    assert advantage(hbp, view) == pytest.approx(advantage(savings, view), abs=1.0)


def test_hbp_repayments_are_cash_out_but_not_a_cost():
    hbp = run(make(hbp_enabled=True, hbp_withdrawal=60_000.0))[0]
    savings = run(make(down=220_000.0))[0]
    month = 12 * 10
    assert hbp["Buy Payment"].iloc[month] - savings["Buy Payment"].iloc[month] == pytest.approx(60_000 / 180)
    assert hbp["Buyer Unrecoverable"].iloc[-1] == pytest.approx(savings["Buyer Unrecoverable"].iloc[-1], abs=0.01)


# --- Mortgage penalty, Toronto taxes, overrides --------------------------------------------------


@pytest.mark.parametrize("volatility", [False, True])
def test_mortgage_penalty_reduces_both_before_and_after_tax_results(volatility):
    extra = {"use_volatility": volatility, "num_sims": 60, "ret_std": 0.15, "apprec_std": 0.05, "years": 3}
    off = run(make(**extra), mc_seed=1)[0]
    on = run(make(ird_enabled=True, **extra), mc_seed=1)[0]
    penalty = on.attrs["phase_d_ird_penalty"]
    assert penalty > 1_000
    for view in ("Net Worth", "Liquidation NW"):
        change = off[f"Buyer {view}"].iloc[-1] - on[f"Buyer {view}"].iloc[-1]
        assert change == pytest.approx(penalty, abs=1.0)


def test_toronto_foreign_buyer_pays_provincial_and_city_tax():
    plain = run(make(toronto=True))[1]
    foreign = run(make(toronto=True, is_foreign_buyer=True))[1]
    assert foreign - plain == pytest.approx(800_000 * 0.35)


@pytest.mark.parametrize("key,value", [("price", 800_000.0), ("down", 160_000.0)])
def test_overriding_an_input_with_its_own_value_changes_nothing(key, value):
    cfg = make(toronto=True, purchase_legal_fee=2_500.0, other_closing_costs=900.0)
    base, changed = run(cfg), run(cfg, param_overrides={key: value})
    assert changed[1] == pytest.approx(base[1])
    assert advantage(changed[0]) == pytest.approx(advantage(base[0]))


def test_premium_sales_tax_is_not_left_over_when_a_program_removes_the_insurance():
    cfg = make(down=120_000.0, hbp_enabled=True, hbp_withdrawal=60_000.0)
    direct = make(down=180_000.0)
    assert cfg["pst"] > 0
    assert run(cfg)[1] == pytest.approx(run(direct)[1])


# --- Every way of calculating gives the same answer ----------------------------------------------

HBP = {"hbp_enabled": True, "hbp_withdrawal": 60_000.0}
FHSA = {"fhsa_enabled": True, "fhsa_years_contributed": 5}
FOREIGN = {"is_foreign_buyer": True, "toronto": True}
SHOCK = {
    "rate_shock_enabled_eff": True,
    "rate_shock_pp_eff": 2.0,
    "rate_shock_start_year_eff": 5,
    "rate_shock_duration_years_eff": 5,
}
RENT_CONTROL = {"rent_control_enabled": True, "rent_control_cap": 0.01, "rent_control_frequency_years": 2}
SPECIAL = {"special_assessment_amount": 20_000.0, "special_assessment_month": 30}
OPTIONS = {
    "defaults": {},
    "hbp": HBP,
    "fhsa": FHSA,
    "foreign": FOREIGN,
    "penalty": {"ird_enabled": True, "years": 3},
    "rent_control": RENT_CONTROL,
    "rate_shock": SHOCK,
    "tax_drag": {"investment_tax_mode": "Annual return drag", "tax_r": 20.0},
    "not_principal_residence": {"is_principal_residence": False},
    "insured": {"down": 80_000.0},
    "everything": {**HBP, **FHSA, **FOREIGN, **SHOCK, **RENT_CONTROL, **SPECIAL, "ird_enabled": True, "years": 4},
}


@pytest.mark.parametrize("renter_invests_closing", [True, False])
@pytest.mark.parametrize("invest", [True, False])
@pytest.mark.parametrize("name", OPTIONS)
def test_headline_monte_carlo_and_heatmap_agree(name, invest, renter_invests_closing):
    cfg = make(**OPTIONS[name], use_volatility=True, num_sims=4, ret_std=0.0, apprec_std=0.0)
    kw = {"invest": invest, "renter_invests_closing": renter_invests_closing}
    headline = run(cfg, force_deterministic=True, **kw)[0]
    expected = advantage(headline)

    monte_carlo = run(cfg, mc_seed=1, **kw)[0]
    assert "mc_error" not in monte_carlo.attrs
    assert advantage(monte_carlo) == pytest.approx(expected, abs=2.0)
    assert advantage(monte_carlo, "Liquidation NW") == pytest.approx(advantage(headline, "Liquidation NW"), abs=2.0)

    summary = run(cfg, mc_seed=1, mc_summary_only=True, **kw)[0]
    assert advantage(summary, "Liquidation NW") == pytest.approx(advantage(headline, "Liquidation NW"), abs=2.0)

    legacy = run({**cfg, "vectorized_mc": False}, mc_seed=1, **kw)[0]
    assert advantage(legacy) == pytest.approx(expected, abs=2.0)

    # The heatmap stores 32-bit numbers, so allow for rounding on multi-million-dollar balances.
    tolerance = max(5.0, 5e-5 * abs(float(headline["Renter Net Worth"].iloc[-1])))
    for axis, y in (("renter_ret", 7.0), ("rent_inf", 2.5)):
        grid = run_heatmap_mc_batch(
            cfg, 7.0, 7.0, np.array([3.5]), np.array([y]), invest, renter_invests_closing, 0.8, y_axis=axis, num_sims=1
        )[1]
        assert grid[0, 0] == pytest.approx(expected, abs=tolerance), axis


def test_heatmap_and_monte_carlo_agree_with_real_volatility():
    cfg = make(**HBP, use_volatility=True, num_sims=20_000, ret_std=0.15, apprec_std=0.05, years=10)
    mc = run(cfg, mc_seed=7)[0]
    mc_gap = float(mc["Buyer NW Mean"].iloc[-1] - mc["Renter NW Mean"].iloc[-1])
    grid = run_heatmap_mc_batch(
        cfg, 7.0, 7.0, np.array([3.5]), np.array([2.5]), True, True, 0.8, num_sims=20_000, mc_seed=7
    )[1]
    assert grid[0, 0] == pytest.approx(mc_gap, rel=0.02)
