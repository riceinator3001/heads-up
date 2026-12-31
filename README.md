> **⚠️ Disclaimer: This entire project was made by AI.**
>
> The code, design, documentation, and deck content in this repository were generated with AI assistance. Review and test it yourself before using or deploying it.

# Heads Up (Web App)

A simple, mobile-friendly **Heads Up** party game you can run locally. Pick a deck, hold the phone to your forehead, and have your friends give clues. Tilt the phone down for **Correct** or up for **Pass**.

Built with **Python + Flask** and plain HTML/CSS/JS so it's easy to understand and modify.

## Features

- **Mobile-optimized** layout for both **portrait and landscape**
- **Play screen** with deck selection, timer, score, and round results
- **Decks management tab** to create, edit, and delete decks from the browser
- **Decks stored as JSON files** in a separate `decks/` folder (easy to version, share, or hand-edit)
- **Gyroscope tilt controls** (relative gestures — work at any holding angle)

## Project structure

```text
Heads-Up/
├── heads-up.py            # Flask server + deck API
├── requirements.txt       # Python dependency (Flask)
├── README.md              # This file
├── decks/                 # One JSON file per deck (22 decks, 100+ cards each)
│   ├── act-it-out.json
│   ├── ancient-egyptian.json
│   ├── ancient-religions.json
│   ├── animals.json
│   ├── books.json
│   ├── brands.json
│   ├── celebrities.json
│   ├── countries.json
│   ├── food.json
│   ├── greek-roman-mythology.json
│   ├── hindu-mythology.json
│   ├── household-items.json
│   ├── jobs.json
│   ├── landmarks.json
│   ├── movies.json
│   ├── nature.json
│   ├── songs.json
│   ├── sports.json
│   ├── superheroes.json
│   ├── transportation.json
│   ├── tv-shows.json
│   └── video-games.json
├── templates/             # HTML templates (Jinja via Flask)
│   ├── index.html         # Play screen
│   └── manage.html        # Deck management screen
└── static/                # Front-end assets
    ├── style.css          # Styles (responsive/mobile/landscape)
    ├── game.js            # Game/play logic
    └── manage.js          # Deck management logic
```

## Requirements

- Python 3.10+ (3.8+ will likely work, but 3.10+ is recommended)

## Setup & run

1. Open a terminal in the project folder:

   ```bash
   cd Heads-Up
   ```

2. (Recommended) Create and activate a virtual environment:

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

4. Start the app:

   ```bash
   python heads-up.py
   ```

5. Open it in a browser:

   - On the same computer: http://localhost:5000
   - On a phone (same Wi-Fi network): `http://<your-computer-ip>:5000`

   To find your local IP on Linux, you can run `hostname -I` or `ip addr`.

> The server runs with `host=0.0.0.0` so other devices on your local network can connect. Only use this on trusted networks.

### HTTPS (required for phone gyroscope)

Mobile browsers only expose motion/orientation sensors on a **secure context** (`https://` or `localhost`). If you open `http://<your-computer-ip>:5000` on a phone, the game will load but tilt controls won't fire.

For local-network play, serve the app behind HTTPS (for example with a reverse proxy and a trusted/local certificate, or a tunnel that provides HTTPS), then open the HTTPS URL on your phone and allow Motion & Orientation access when prompted.

## How to play

### Choosing decks (both modes)

Tap any number of decks in the **Decks** list to combine them into one shuffled, deduplicated card pool. Use **All**, **Random 3**, or **Clear** to switch quickly. Your selection is remembered between visits. The summary under the list shows how many decks and unique cards are active.

### Heads Up (classic)

1. Go to the **Play** tab and choose **Heads Up** mode. The **Start Round** button stays on screen (bottom in portrait, right side in landscape) even while you scroll decks.
2. Choose one or more decks and a round length.
3. Press **Start Round** (this also activates the gyroscope; on iOS, grant Motion & Orientation access when prompted).
4. A **5-second countdown** runs with a vibration each second so everyone can get ready.
5. Hold the phone up to your forehead (landscape works great). Only the timer and the word are shown.
6. Your friends give clues. 
   - **Correct**: tilt the phone **down** (short vibration)
   - **Pass**: tilt the phone **up** (double vibration)
   - Ease back toward your current holding angle between tilts (no fixed starting angle required).
7. **Swipe down from the top edge** at any time — including during the countdown — to exit the round. When time runs out, you’ll see the round summary with the last word shown included; tap any word to switch it between Correct and Passed.

### Imposter mode

1. Choose **Imposter** mode on the Play tab.
2. Pick one or more decks (the secret word is drawn from all selected decks), set the number of **Players** (3–12) and **Imposters** (1 up to players − 1), and optionally a clue timer.
3. Press **Start Imposter Game** and pass the phone to each player in turn. Each player taps **Reveal my role** privately:
   - Most players get the **secret word**.
   - Imposters see **IMPOSTER** (they don't get the word).
   - Tap **Hide & pass to ...** after memorizing.
4. Once everyone has seen their role, start the clue round: take turns saying one word that hints at the secret word. Imposters listen and try to blend in.
5. Tap **Go to voting** and select the player(s) you think are imposters, then **Reveal result**.
6. The result screen reveals the secret word, who the imposters were, who was voted out, and who won. If the crew caught every imposter, they can still lose if the imposters guessed the word (**Imposters guessed the word** button).

### Controls

- **Gyroscope (phone):** Quick tilt down = Correct, quick tilt up = Pass. Uses relative changes in `deviceorientation` screen tilt plus `devicemotion` rotation rate as a fallback; slow repositioning is ignored and the accumulator recenters to whatever angle you hold the phone at, so it works upright, at 45°, flat, portrait, or landscape. No buttons on the game screen.
- **Haptics:** Vibrates on each of the 5 countdown seconds, on GO, for Correct (single short pulse), Pass (double pulse), round end, and result edits. Android/Chrome supports the Vibration API; iOS Safari silently ignores it.
- **Screen wake:** Keeps the screen awake during a round so it doesn't sleep while held to your forehead (where supported).
  > **Phone requirement:** Mobile browsers only expose motion/orientation sensors on **HTTPS** (or `localhost`). If you open a plain LAN HTTP URL on a phone, tilt won't fire — use HTTPS and allow Motion & Orientation access when prompted.
- **Swipe down from the top edge:** Exits the round immediately (returns to setup without the summary).
- **Keyboard (desktop testing):** Right/Down/Enter = Correct, Left/Up/Backspace = Pass, Esc = End round.

## Managing decks

Open the **Decks** tab (`/manage`) to:

- Create a new deck
- Edit an existing deck (name, description, words)
- Delete a deck

Changes are saved immediately to JSON files in the `decks/` folder.

### Deck file format

Each deck is a single JSON file named after its ID: `decks/<id>.json`.

Example:

```json
{
  "id": "animals",
  "name": "Animals",
  "description": "Guess the animal from the clues.",
  "words": [
    "Elephant",
    "Giraffe",
    "Penguin"
  ]
}
```

**Rules / notes:**

- `id` must be a URL/file-safe slug: lowercase letters, numbers, and hyphens (e.g. `pop-culture`).
- The `id` should match the filename (without `.json`).
- `words` is a list of strings (one prompt per round card).
- When saving through the app, empty lines and duplicate words are removed automatically.

You can also add a deck manually by dropping a new `.json` file into the `decks/` folder and refreshing the page.

## Customizing the app

Common tweaks:

- **Round lengths:** edit the chips in `templates/index.html` and the allowed values in `static/game.js` (`restoreSettings`).
- **Tilt sensitivity/behavior:** adjust `TILT_THRESHOLD`, `MIN_TILT_RATE`, and `DECAY_TAU_MS` near the top of the gyro section in `static/game.js`.
- **Styling/colors/layout:** edit `static/style.css` (mobile/landscape rules are near the bottom under the "Responsive" section).
- **Game rules:** edit `static/game.js` (e.g., disable reshuffle when a deck runs out, change scoring, add sounds).
- **Deck validation/API behavior:** edit helpers in `heads-up.py` (`normalize_deck`, `slugify`, API routes).

## API (for reference)

The front end uses these simple endpoints:

- `GET /api/decks` — list all decks
- `GET /api/decks/<id>` — get one deck
- `POST /api/decks` — create a deck (JSON body)
- `PUT /api/decks/<id>` — update a deck (JSON body)
- `DELETE /api/decks/<id>` — delete a deck

## Development notes

- The app runs in Flask debug mode by default (see the bottom of `heads-up.py`). For a more "production-like" local run, set `debug=False`.
- There is no database; JSON files are the source of truth. This keeps the app simple and easy to edit.

## License

No license specified. Add one if you plan to share/distribute this project.
