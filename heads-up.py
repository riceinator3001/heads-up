"""
Heads Up - a simple mobile-friendly web app for the classic "Heads Up" party game.

Run:
    pip install -r requirements.txt
    python heads-up.py

Then open http://localhost:5000 on your phone (same Wi-Fi) or desktop.

Project layout:
    heads-up.py       Flask server + deck API
    decks/            Deck files (one JSON file per deck)
    templates/        HTML templates
    static/           CSS/JS assets

Deck file format (JSON):
    {
      "id": "animals",
      "name": "Animals",
      "description": "Guess the animal!",
      "words": ["Dog", "Cat", ...]
    }

The deck "id" must match the filename (without .json) and be a safe slug
(lowercase letters, numbers, hyphens).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from flask import Flask, abort, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DECKS_DIR = BASE_DIR / "decks"

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False
app.config["TEMPLATES_AUTO_RELOAD"] = True


# -----------------------------
# Deck storage helpers
# -----------------------------

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def is_valid_slug(value: str) -> bool:
    """Return True if value is a safe deck id/slug."""
    return bool(SLUG_RE.fullmatch(value or ""))


def deck_path(deck_id: str) -> Path:
    """Return the filesystem path for a deck id. Aborts on invalid ids."""
    if not is_valid_slug(deck_id):
        abort(400, description="Invalid deck id. Use lowercase letters, numbers, and hyphens.")
    return DECKS_DIR / f"{deck_id}.json"


def load_deck(deck_id: str) -> dict[str, Any]:
    path = deck_path(deck_id)
    if not path.exists():
        abort(404, description="Deck not found.")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        abort(500, description=f"Deck file is not valid JSON: {path.name}")
    # Ensure id matches filename
    data["id"] = deck_id
    data.setdefault("name", deck_id)
    data.setdefault("description", "")
    data.setdefault("words", [])
    return normalize_deck(data)


def save_deck(deck: dict[str, Any]) -> None:
    path = deck_path(deck["id"])
    DECKS_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(deck, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def list_decks() -> list[dict[str, Any]]:
    DECKS_DIR.mkdir(parents=True, exist_ok=True)
    decks: list[dict[str, Any]] = []
    for path in sorted(DECKS_DIR.glob("*.json")):
        deck_id = path.stem
        if not is_valid_slug(deck_id):
            # Skip unexpected files rather than crashing the whole app.
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        data["id"] = deck_id
        data.setdefault("name", deck_id)
        data.setdefault("description", "")
        data.setdefault("words", [])
        decks.append(normalize_deck(data))
    # Sort by display name for a friendly UI.
    decks.sort(key=lambda d: (d.get("name") or "").lower())
    return decks


def normalize_deck(data: dict[str, Any]) -> dict[str, Any]:
    """Validate/normalize a deck payload and return a clean dict."""
    name = str(data.get("name", "")).strip()
    description = str(data.get("description", "")).strip()
    words_raw = data.get("words", [])

    if not name:
        # fall back to id if present
        name = str(data.get("id", "")).strip() or "Untitled Deck"
    if not isinstance(words_raw, list):
        abort(400, description="'words' must be a list of strings.")

    # Clean words: stringify, strip, drop empties, keep order but remove duplicates.
    seen: set[str] = set()
    words: list[str] = []
    for w in words_raw:
        word = str(w).strip()
        if not word:
            continue
        key = word.lower()
        if key in seen:
            continue
        seen.add(key)
        words.append(word)

    return {
        "id": str(data.get("id", "")).strip(),
        "name": name,
        "description": description,
        "words": words,
    }


def slugify(name: str) -> str:
    """Create a URL/file-safe slug from a deck name."""
    slug = name.strip().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", slug)
    slug = re.sub(r"-{2,}", "-", slug).strip("-")
    return slug or "deck"


# -----------------------------
# Pages
# -----------------------------


@app.get("/")
def index():
    """Game/play screen."""
    return render_template("index.html")


@app.get("/manage")
def manage():
    """Deck management screen."""
    return render_template("manage.html")


# -----------------------------
# API
# -----------------------------


@app.get("/api/decks")
def api_list_decks():
    """Return all decks (including words) for the UI."""
    return jsonify({"decks": list_decks()})


@app.get("/api/decks/<deck_id>")
def api_get_deck(deck_id: str):
    return jsonify(load_deck(deck_id))


@app.post("/api/decks")
def api_create_deck():
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name", "")).strip()
    if not name:
        abort(400, description="Deck name is required.")

    requested_id = str(payload.get("id", "")).strip() or slugify(name)
    if not is_valid_slug(requested_id):
        # If the user typed a name that slugifies oddly, offer a cleaned version.
        requested_id = slugify(requested_id)
    if not is_valid_slug(requested_id):
        abort(400, description="Could not create a valid deck id from the name.")

    path = deck_path(requested_id)
    if path.exists():
        abort(409, description="A deck with this id already exists.")

    deck = normalize_deck({
        "id": requested_id,
        "name": name,
        "description": payload.get("description", ""),
        "words": payload.get("words", []),
    })
    save_deck(deck)
    return jsonify(deck), 201


@app.put("/api/decks/<deck_id>")
def api_update_deck(deck_id: str):
    existing = load_deck(deck_id)  # ensures it exists and id is valid
    payload = request.get_json(silent=True) or {}

    # Allow updating name/description/words. ID stays stable (matches filename).
    updated = normalize_deck({
        "id": existing["id"],
        "name": payload.get("name", existing["name"]),
        "description": payload.get("description", existing["description"]),
        "words": payload.get("words", existing["words"]),
    })
    save_deck(updated)
    return jsonify(updated)


@app.delete("/api/decks/<deck_id>")
def api_delete_deck(deck_id: str):
    path = deck_path(deck_id)
    if not path.exists():
        abort(404, description="Deck not found.")
    path.unlink()
    return ("", 204)


# -----------------------------
# Error handling
# -----------------------------


@app.errorhandler(400)
@app.errorhandler(404)
@app.errorhandler(409)
@app.errorhandler(500)
def json_error(err):
    # Return JSON for API calls; simple HTML would also be fine for pages.
    message = getattr(err, "description", str(err))
    return jsonify({"error": message}), getattr(err, "code", 500)


if __name__ == "__main__":
    # host=0.0.0.0 makes it reachable from phones on the same network.
    # debug=False is safer when running under systemctl/service managers.
    app.run(host="0.0.0.0", port=5000, debug=False)
