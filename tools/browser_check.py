"""Open the app in a real browser and fail if a person would not get an answer.

Usage: python tools/browser_check.py
Set CHROMIUM_PATH to use a browser that is already installed.
Screenshots are saved in tools/browser_output/.
"""

from __future__ import annotations

import os
import re
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "tools" / "browser_output"
SCREENS = {"computer": (1440, 900), "phone": (390, 844)}
VERDICT = re.compile(r"(Buying|Renting) leads by\s+\$[\d,]+")
READY = "() => /(Buying|Renting) leads by\\s+\\$[\\d,]+/.test(document.body.innerText)"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_until_up(url: str, app: subprocess.Popen, seconds: int = 60) -> None:
    deadline = time.time() + seconds
    while time.time() < deadline:
        if app.poll() is not None:
            raise SystemExit(f"The app stopped during startup (exit code {app.returncode}).")
        try:
            with urllib.request.urlopen(f"{url}/_stcore/health", timeout=2):
                return
        except OSError:
            time.sleep(0.25)
    raise SystemExit("The app did not start in time.")


def check(page: Page, name: str, url: str) -> list[str]:
    problems: list[str] = []
    page.goto(url)
    try:
        page.wait_for_function(READY, timeout=60_000)
    except Exception:
        problems.append("no verdict appeared")
    page.wait_for_timeout(1_500)  # let charts finish drawing
    page.screenshot(path=str(OUTPUT / f"{name}.png"), full_page=True)
    text = page.locator("body").inner_text()
    if page.locator('[data-testid="stException"]').count():
        problems.append("an error is shown on the page")
    if page.locator(".js-plotly-plot").count() == 0:
        problems.append("no chart appeared")
    if page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"):
        problems.append("the page scrolls sideways")
    found = VERDICT.search(text)
    print(f"{name}: {' '.join(found.group(0).split()) if found else 'no verdict'}")
    return [f"{name}: {p}" for p in problems]


def main() -> int:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    command = [sys.executable, "-m", "streamlit", "run", "app.py", "--server.headless=true", f"--server.port={port}"]
    problems: list[str] = []
    app = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_until_up(url, app)
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            for name, (width, height) in SCREENS.items():
                page = browser.new_page(viewport={"width": width, "height": height})
                problems += check(page, name, url)
                page.close()
            browser.close()
    finally:
        app.terminate()
        app.wait(timeout=15)
    for problem in problems:
        print(f"FAIL {problem}")
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
