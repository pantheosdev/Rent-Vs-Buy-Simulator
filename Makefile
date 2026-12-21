.PHONY: run check browser lock build-release

run:
	streamlit run app.py

# Everything CI runs, except the browser check
check:
	ruff format --check .
	ruff check .
	mypy rbv
	python run_all_qa.py
	pytest -q

browser:
	python tools/browser_check.py

lock:
	uv pip compile -q --universal --python-version 3.11 --upgrade requirements.txt -o requirements.lock --custom-compile-command "make lock"

build-release:
	python scripts/build_release_zip.py --name rent-vs-buy-simulator
