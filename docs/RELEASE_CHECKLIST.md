# Release checklist (RBV)

This checklist is intended for maintainers preparing a public GitHub release.

## Preflight (required)
1. Create/activate a clean virtualenv.
2. Install runtime deps:
   - `pip install -r requirements.txt`
3. Run the app once:
   - `streamlit run app.py`
4. Run QA gates:
   - `python run_all_qa.py`
5. Run the preflight script:
   - `python scripts/preflight.py`

## Browser check (required)
- `make browser`
- Look at the screenshots in `tools/browser_output/`.

## Repo sanity (required)
- Confirm no secrets are present in the repo history.
- Confirm no absolute local paths remain (preflight checks common patterns).
- Confirm large binaries are not committed.

## Tag + release (required)
1. Update `VERSION.txt` (and `rbv.__version__`) if needed.
2. Update `CHANGELOG.md` with release notes.
3. Create an annotated tag:
   - `git tag -a v1.0.0 -m "v1.0.0"`
4. Push tag:
   - `git push origin v1.0.0`

A GitHub Actions workflow (`.github/workflows/release.yml`) will build and attach a release zip when a tag `v*` is pushed.
