[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-rent--vs--buy--canada.streamlit.app-14D8FF?style=for-the-badge)](https://rent-vs-buy-canada.streamlit.app/)
[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

# Rent vs Buy Simulator (Canada-focused)

A Streamlit-based **Rent vs Buy** financial simulator with a premium dark fintech UI and both deterministic + Monte Carlo analysis.

> **Disclaimer:** This tool is for educational purposes only and is not financial, tax, or legal advice.

## Key features
- Deterministic and Monte Carlo evaluation of rent vs buy outcomes
- Before-tax and after-tax reporting
- Breakeven solvers (deterministic + volatility-aware)
- Heatmap exploration with selectable comparison axes
- Scenario save/load with stable `st.session_state` keys
- Custom dark tooltip system (avoids Streamlit native help popovers)
- Playwright snapshot harness for UI regression safety
- **Expert mode** hides advanced sensitivity toggles (hypothetical policy + registered shelter approximation)

## Expert mode (advanced toggles)
The **Taxes & Cash-out** panel includes an **Expert mode** switch. When off (default), the app hides advanced sensitivity knobs like hypothetical capital-gains inclusion changes and the registered-shelter approximation, ensuring baseline behavior stays conservative.

## Quick start
### 1) Install
- Python **3.11 or newer**

```bash
pip install -r requirements.txt
```

For reproducible builds (CI / production):
```bash
pip install -r requirements.lock
```

### 2) Run
```bash
streamlit run app.py
```

## Docker

Build and run with Docker:
```bash
docker build -t rbv-simulator .
docker run -p 8501:8501 rbv-simulator
```

Or use Docker Compose:
```bash
docker-compose up
```

Then open http://localhost:8501.

## Checks
Install the tools once, then run everything CI runs:
```bash
pip install -r requirements.lock -r requirements-dev.txt
make check
```

Open the app in a real browser, at computer and phone size, and fail if no answer appears:
```bash
python -m playwright install --with-deps chromium
make browser
```

`requirements.txt` is what Streamlit Cloud installs. After editing it, run `make lock`.

## Release process
See `docs/RELEASE_CHECKLIST.md` for the full checklist (checks, tagging, and GitHub release automation).

## Project layout
- `app.py`: Streamlit UI orchestrator
- `rbv/`: modular core (engine, UI theme, helpers)
- `rbv/qa/` + `run_all_qa.py`: QA gates
- `tools/browser_check.py`: opens the app in a real browser
- `scripts/preflight.py`: repo sanity + QA checks before pushing


## Screenshots

> **Note:** Screenshots are captured from the live app. To update, run `make browser` and look in `tools/browser_output/`.

### Main Interface
The dark fintech-themed interface with all core inputs visible:

![Main Interface](docs/media/main.png)

### Monte Carlo Analysis  
Net worth trajectories with confidence bands from correlated Monte Carlo simulation:

![Monte Carlo Chart](docs/media/mc.png)

### Sensitivity Heatmap
Dual-axis parameter sweep showing buy vs rent outcomes across different scenarios:

![Heatmap](docs/media/heatmap.png)

### Sidebar Settings
Advanced configuration including province selection, mortgage parameters, and economic assumptions:

![Sidebar](docs/media/sidebar.png)

## License
MIT — see `LICENSE`.
