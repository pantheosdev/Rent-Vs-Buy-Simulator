"""Runs the real app and checks that what the screen says matches what the engine was given."""

import re
from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

APP = str(Path(__file__).resolve().parents[1] / "app.py")


def open_app(**state):
    app = AppTest.from_file(APP, default_timeout=120)
    for key, value in state.items():
        app.session_state[key] = value
    app.run()
    assert not app.exception
    return app


def engine_result(app):
    """The table, cash to close, payment and win rate behind the current screen."""
    return list(app.session_state["_core_sim_cache"].values())[-1]


def page_text(app):
    raw = " ".join(str(e.value) for e in [*app.markdown, *app.caption])
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw))


def test_toronto_foreign_buyer_is_charged_what_the_screen_quotes():
    app = open_app(toronto=True, is_foreign_buyer=True)
    text = page_text(app)
    assert "$280,000" in text
    cash = engine_result(app)[1]
    assert cash == pytest.approx(458_775, abs=1)  # 160,000 down + 16,475 transfer tax + 2,300 fees + 280,000
    assert "Non-resident tax (Toronto) $80,000" in text
    assert "Engine Cash to Close" not in text  # shown only when the breakdown does not add up


def test_hbp_breakdown_adds_up():
    app = open_app(hbp_enabled=True, hbp_withdrawal=35_000.0)
    text = page_text(app)
    assert "Down payment from RRSP (HBP) $35,000" in text
    assert "Engine Cash to Close" not in text


def test_a_rate_drop_of_zero_is_respected():
    zero = engine_result(open_app(years=2, ird_enabled=True, ird_rate_drop_pp=0.0))[0]
    large = engine_result(open_app(years=2, ird_enabled=True, ird_rate_drop_pp=3.0))[0]
    # With no rate drop, only the three-month interest minimum applies.
    assert 0 < zero.attrs["phase_d_ird_penalty"] < 0.5 * large.attrs["phase_d_ird_penalty"]
