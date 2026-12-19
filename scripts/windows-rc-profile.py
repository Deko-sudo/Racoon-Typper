# SPDX-License-Identifier: Apache-2.0
"""Exercise only an ephemeral Windows Actions user's profile."""
from contextlib import closing
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
import tomllib

if (sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") != "true"
        or os.getenv("RUNNER_ENVIRONMENT") != "github-hosted"):
    sys.exit("Disposable Windows CI only")
spec = importlib.util.spec_from_file_location("desktop", Path(__file__).with_name("desktop-runtime-smoke.py"))
desktop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(desktop)
exe, stage = sys.argv[1:]
profile = desktop.profile_directory()
db = profile / "data.db"
settings = profile / "settings.toml"
seed = Path("evidence/seed.json")
lang = "ru" if stage == "input-ru" else "en"
text = "фыва" if lang == "ru" else "asdf"


def launch(typing=False):
    proc = subprocess.Popen([exe])
    try:
        for _ in range(300):
            if proc.poll() is not None:
                raise RuntimeError("Premature exit")
            if db.exists() and desktop.visible_window(proc.pid, None):
                break
            time.sleep(.2)
        else:
            raise TimeoutError("No visible app or database")
        time.sleep(3)
        if typing:
            subprocess.run(["pwsh", "-NoProfile", "-File", "scripts/windows-ui-probe.ps1",
                            "-AppProcessId", str(proc.pid), "-Evidence", "evidence",
                            "-InputLanguage", lang, "-TypingOnly"], check=True, timeout=100)
        if proc.poll() is not None:
            raise RuntimeError("App stopped unexpectedly")
    finally:
        desktop.stop_owned_process(proc)


def snapshot():
    with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as con:
        if con.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or con.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("SQLite integrity")
        rows = [list(row) for row in con.execute("SELECT * FROM tests ORDER BY id")]
        return dict(rows=rows, settings=tomllib.loads(settings.read_text(encoding="utf-8")))


if stage == "upgrade":
    before = json.loads(seed.read_text(encoding="utf-8"))
    for _ in range(2):
        launch()
        after = snapshot()
        if before["rows"] != after["rows"] or any(after["settings"].get(k) != v for k,v in before["settings"].items()):
            raise RuntimeError("Lost history or settings")
    Path("evidence/upgraded.json").write_text(json.dumps(after), encoding="utf-8")
else:
    profile.mkdir(parents=True, exist_ok=False)
    settings.write_text(f'onboarding_completed = true\nfont_size = 24\npractice_language = "{lang}"\nui_language = "en"\n', encoding="utf-8")
    launch()
    with closing(sqlite3.connect(db)) as con, con:
        if stage == "seed":
            con.execute("""INSERT INTO tests(created_at, mode_type, mode_config, language, text_length,
                duration_ms, wpm, raw_wpm, accuracy, raw_accuracy, correct_chars, incorrect_chars,
                backspaces, char_stats, heatmap_data, session_id)
                VALUES ('2026-01-01T10:00:00Z','time','{"seconds":15}','en',60,
                15000,48,48,100,100,60,0,0,'{}','{}','legacy-test-0000000000000001')""")
        else:
            con.execute("INSERT INTO custom_texts(name,text,language,created_at,use_count) VALUES (?,?,?,'2026-01-01T00:00:00Z',0)",
                        ("RC input", text, lang))
    if stage == "seed":
        seed.write_text(json.dumps(snapshot()), encoding="utf-8")
    else:
        launch(typing=True)
        launch()
        with closing(sqlite3.connect(db)) as con:
            rows = con.execute("SELECT language, correct_chars, incorrect_chars, char_stats FROM tests").fetchall()
        Path("evidence/input.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
        if len(rows) != 1 or rows[0][:3] != (lang, 4, 0) or not all(c in rows[0][3] for c in text):
            raise RuntimeError("Expected the exact four-character result after restart")
