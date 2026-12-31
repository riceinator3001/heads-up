/**
 * Heads Up - game logic (play screen)
 *
 * Responsibilities:
 * - Load decks from /api/decks
 * - Run a timed round (countdown, next word, score tracking)
 * - Handle Correct/Pass via the phone gyroscope (tilt down / tilt up)
 * - Swipe down from the top edge to exit a round
 * - Show round results
 *
 * This file is intentionally framework-free and heavily commented so it's easy
 * to tweak (timings, controls, scoring behavior, etc.).
 */

(() => {
  "use strict";

  // ---------- DOM ----------
  const setupScreen = document.getElementById("setup-screen");
  const gameScreen = document.getElementById("game-screen");
  const resultsScreen = document.getElementById("results-screen");
  const impRevealScreen = document.getElementById("imposter-reveal-screen");
  const impCluesScreen = document.getElementById("imposter-clues-screen");
  const impVoteScreen = document.getElementById("imposter-vote-screen");
  const impResultsScreen = document.getElementById("imposter-results-screen");

  const screens = {
    setup: setupScreen,
    game: gameScreen,
    results: resultsScreen,
    "imp-reveal": impRevealScreen,
    "imp-clues": impCluesScreen,
    "imp-vote": impVoteScreen,
    "imp-results": impResultsScreen,
  };

  const modeChips = document.getElementById("mode-chips");
  const classicOptions = document.getElementById("classic-options");
  const imposterOptions = document.getElementById("imposter-options");
  const deckList = document.getElementById("deck-list");
  const deckMeta = document.getElementById("deck-meta");
  const decksAllBtn = document.getElementById("decks-all-btn");
  const decksRandomBtn = document.getElementById("decks-random-btn");
  const decksNoneBtn = document.getElementById("decks-none-btn");
  const durationChips = document.getElementById("duration-chips");
  const landscapeLockInput = document.getElementById("landscape-lock");
  const landscapeLockHint = document.getElementById("landscape-lock-hint");
  const startBtn = document.getElementById("start-btn");
  const motionStatus = document.getElementById("motion-status");

  // Imposter DOM
  const imposterPlayersInput = document.getElementById("imposter-players");
  const imposterChanceList = document.getElementById("imposter-chance-list");
  const imposterChanceSummary = document.getElementById("imposter-chance-summary");
  const imposterTimerChips = document.getElementById("imposter-timer-chips");
  const imposterError = document.getElementById("imposter-error");

  const revealTitle = document.getElementById("reveal-title");
  const revealSub = document.getElementById("reveal-sub");
  const revealProgress = document.getElementById("reveal-progress");
  const revealCard = document.getElementById("reveal-card");
  const revealRoleLabel = document.getElementById("reveal-role-label");
  const revealRoleValue = document.getElementById("reveal-role-value");
  const revealRoleHint = document.getElementById("reveal-role-hint");
  const revealBtn = document.getElementById("reveal-btn");
  const revealQuitBtn = document.getElementById("reveal-quit-btn");

  const impCluesDeck = document.getElementById("imp-clues-deck");
  const impCluesTimer = document.getElementById("imp-clues-timer");
  const impToVoteBtn = document.getElementById("imp-to-vote-btn");
  const impCluesQuitBtn = document.getElementById("imp-clues-quit-btn");

  const voteProgress = document.getElementById("vote-progress");
  const voteHelp = document.getElementById("vote-help");
  const voteGrid = document.getElementById("vote-grid");
  const voteConfirmBtn = document.getElementById("vote-confirm-btn");
  const voteBackBtn = document.getElementById("vote-back-btn");

  const impResultBanner = document.getElementById("imp-result-banner");
  const impResultWord = document.getElementById("imp-result-word");
  const impResultDeck = document.getElementById("imp-result-deck");
  const impResultImposters = document.getElementById("imp-result-imposters");
  const impResultVoted = document.getElementById("imp-result-voted");
  const impGuessedBtn = document.getElementById("imp-guessed-btn");
  const impPlayAgainBtn = document.getElementById("imp-play-again-btn");
  const impBackSetupBtn = document.getElementById("imp-back-setup-btn");

  const timerEl = document.getElementById("timer");
  const cardEl = document.getElementById("card");
  const wordDisplayEl = document.getElementById("word-display");
  const countdownEl = document.getElementById("countdown");
  const quitBtn = document.getElementById("quit-btn");

  const resultCorrectEl = document.getElementById("result-correct");
  const resultPassEl = document.getElementById("result-pass");
  const correctListEl = document.getElementById("correct-list");
  const passListEl = document.getElementById("pass-list");
  const playAgainBtn = document.getElementById("play-again-btn");
  const backSetupBtn = document.getElementById("back-setup-btn");

  // ---------- State ----------
  let decks = [];
  let selectedDeckIds = new Set();
  let combinedWords = [];
  let roundSeconds = 60;

  // Mode: "classic" | "imposter"
  let gameMode = "classic";
  let imposterSeconds = 0;
  let imposterChances = [0, 100]; // index = number of imposters, value = weight

  // Imposter round state:
  // { players: [{name, isImposter}], imposterCount, word, wordDeck, wordDeckTitle,
  //   index, revealed, elapsed, votes: [], guessed: false }
  let imp = null;
  let impTimerId = null;

  let roundWords = [];
  let wordIndex = 0;
  let currentWord = "";
  let correctWords = [];
  let passedWords = [];

  let timeLeft = 0;
  let timerId = null;
  let roundActive = false;
  let wordScored = false;    // whether the currently displayed word has been answered
  let nextWordTimerId = null;
  let countdownActive = false;
  let countdownLeft = 0;
  let countdownTimerId = null;
  let wakeLock = null;
  let landscapeLockWanted = false;
  let lastActionAt = 0; // used to debounce tilt/keyboard/swipe inputs

  // Gyro / tilt control state (auto-enabled at round start)
  let gyroListening = false;
  let gyroDenied = false;
  let tiltOffset = 0;        // accumulated quick tilt (deg) relative to current grip
  let lastPitch = null;
  let lastPitchAt = 0;
  let lastOrientationAt = 0;
  let lastMotionAt = 0;
  let neutralReady = true;   // must ease back toward neutral between tilt actions
  let neutralTimerId = null;
  let topSwipe = null;       // tracks a swipe starting at the top edge

  // ---------- Utilities ----------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => {
      if (el) el.classList.toggle("hidden", key !== name);
    });
    syncPlayFab();
  }

  // ---------- Landscape lock (iOS has no real orientation lock in Safari) ----------
  function isForcedLandscapeActive() {
    return document.documentElement.classList.contains("force-landscape-active");
  }

  function isPortraitViewport() {
    return window.innerHeight > window.innerWidth;
  }

  async function applyNativeLandscapeLock() {
    if (!landscapeLockWanted) return;
    try {
      if (screen.orientation && typeof screen.orientation.lock === "function") {
        await screen.orientation.lock("landscape");
      }
    } catch (_) {
      // iOS Safari and some browsers reject this; CSS fallback handles it.
    }
  }

  function releaseNativeLandscapeLock() {
    try {
      if (screen.orientation && typeof screen.orientation.unlock === "function") {
        screen.orientation.unlock();
      }
    } catch (_) { /* ignore */ }
  }

  function updateLandscapeLock() {
    const active = landscapeLockWanted && isPortraitViewport();
    document.documentElement.classList.toggle("force-landscape-active", active);

    if (landscapeLockWanted) applyNativeLandscapeLock();
    else releaseNativeLandscapeLock();

    if (landscapeLockHint) {
      if (!landscapeLockWanted) {
        landscapeLockHint.textContent = "Rotates the game view on iPhone when iOS won’t lock orientation.";
      } else if (active) {
        landscapeLockHint.textContent = "Landscape lock is on (simulated for this browser). Turn your phone sideways for the real thing.";
      } else {
        landscapeLockHint.textContent = "Landscape lock is on.";
      }
    }
  }

  // Keep the Play button visible on the setup screen for both modes.
  function syncPlayFab() {
    if (!startBtn) return;
    const onSetup = screens.setup && !screens.setup.classList.contains("hidden");
    startBtn.classList.toggle("hidden", !onSetup);
  }

  // ---------- Deck loading & multi-deck selection ----------
  async function loadDecks() {
    try {
      const res = await fetch("/api/decks", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load decks");
      const data = await res.json();
      decks = Array.isArray(data.decks) ? data.decks : [];
      restoreDeckSelection();
      renderDeckPicker();
    } catch (err) {
      deckList.innerHTML = "";
      deckMeta.textContent = "Could not load decks. Check that the server is running, then refresh.";
      startBtn.disabled = true;
      console.error(err);
    }
  }

  function restoreDeckSelection() {
    selectedDeckIds = new Set();
    let ids = null;
    try {
      const raw = localStorage.getItem("headsUp.selectedDeckIds");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) ids = parsed.filter((id) => typeof id === "string");
      }
    } catch (_) {
      ids = null;
    }
    if (ids && ids.length) {
      ids.forEach((id) => selectedDeckIds.add(id));
    } else {
      // First visit (or old saved setting): fall back to the last single deck or the first one.
      const lastId = localStorage.getItem("headsUp.lastDeckId");
      const fallback = decks.some((d) => d.id === lastId) ? lastId : (decks[0] && decks[0].id);
      if (fallback) selectedDeckIds.add(fallback);
    }
  }

  function renderDeckPicker() {
    deckList.innerHTML = "";
    for (const deck of decks) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "deck-item";
      btn.setAttribute("data-deck-id", deck.id);
      btn.setAttribute("aria-pressed", "false");

      const name = document.createElement("span");
      name.className = "deck-item-name";
      name.textContent = deck.name;

      const count = document.createElement("span");
      count.className = "deck-item-count";
      count.textContent = String(deck.words.length);

      btn.append(name, count);
      btn.addEventListener("click", () => toggleDeck(deck.id));
      deckList.appendChild(btn);
    }
    syncDeckSelection();
  }

  function toggleDeck(id) {
    if (selectedDeckIds.has(id)) selectedDeckIds.delete(id);
    else selectedDeckIds.add(id);
    syncDeckSelection();
  }

  function getSelectedDecks() {
    return decks.filter((d) => selectedDeckIds.has(d.id));
  }

  function deckDisplayName(selected) {
    return selected.length === 1 ? selected[0].name : selected.length + " decks";
  }

  function deckDisplayTitle(selected) {
    return selected.map((d) => d.name).join(" · ");
  }

  function syncDeckSelection() {
    const validIds = new Set(decks.map((d) => d.id));
    for (const id of Array.from(selectedDeckIds)) {
      if (!validIds.has(id)) selectedDeckIds.delete(id);
    }

    const selected = getSelectedDecks();
    // Merge every selected deck into one deduplicated word pool.
    const seen = new Set();
    combinedWords = [];
    for (const deck of selected) {
      for (const word of deck.words) {
        const key = String(word).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        combinedWords.push(word);
      }
    }

    deckList.querySelectorAll(".deck-item").forEach((btn) => {
      const on = selectedDeckIds.has(btn.getAttribute("data-deck-id"));
      btn.classList.toggle("selected", on);
      btn.setAttribute("aria-pressed", String(on));
    });

    const ready = combinedWords.length > 0;
    startBtn.disabled = !ready;

    if (!ready) {
      deckMeta.textContent = decks.length
        ? "Select at least one deck with words to start."
        : "No decks found — add one in the Decks tab.";
    } else if (selected.length === 1) {
      const desc = selected[0].description ? selected[0].description + " · " : "";
      deckMeta.textContent = desc + combinedWords.length + " word" + (combinedWords.length === 1 ? "" : "s");
    } else {
      deckMeta.textContent = selected.length + " decks selected · " + combinedWords.length + " unique cards";
    }

    localStorage.setItem("headsUp.selectedDeckIds", JSON.stringify(Array.from(selectedDeckIds)));
  }

  // ---------- Haptics & screen wake ----------
  function vibrate(pattern) {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try { navigator.vibrate(pattern); } catch (_) { /* unsupported */ }
    }
  }

  async function requestWakeLock() {
    try {
      if (typeof navigator !== "undefined" && navigator.wakeLock &&
          typeof navigator.wakeLock.request === "function") {
        wakeLock = await navigator.wakeLock.request("screen");
      }
    } catch (_) { /* wake lock is optional */ }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      try { wakeLock.release(); } catch (_) { /* already released */ }
      wakeLock = null;
    }
  }

  // ---------- Round control ----------
  function startRound() {
    stopImpTimer();
    stopCountdown();
    syncDeckSelection();
    if (combinedWords.length === 0) return;

    localStorage.setItem("headsUp.roundSeconds", String(roundSeconds));

    roundWords = shuffle(combinedWords);
    wordIndex = 0;
    correctWords = [];
    passedWords = [];
    timeLeft = roundSeconds;
    roundActive = false; // becomes true after the 5-second countdown
    wordScored = false;
    lastActionAt = 0;
    resetTiltState();
    topSwipe = null;

    enableGyro(); // called from the Start tap (needed for iOS permission)
    requestWakeLock();
    document.body.classList.add("in-game");

    timerEl.textContent = String(timeLeft);
    timerEl.classList.remove("timer-warning", "timer-danger");
    cardEl.classList.remove("flash-correct", "flash-pass");

    showScreen("game");
    startCountdown();
  }

  const COUNTDOWN_SECONDS = 5;

  function showCountdownNumber(n) {
    if (!countdownEl) return;
    countdownEl.textContent = String(n);
    countdownEl.classList.remove("countdown-pop");
    void countdownEl.offsetWidth; // eslint-disable-line no-void
    countdownEl.classList.add("countdown-pop");
  }

  function startCountdown() {
    stopCountdown();
    countdownActive = true;
    countdownLeft = COUNTDOWN_SECONDS;
    timerEl.classList.add("hidden");
    cardEl.classList.add("hidden");
    if (countdownEl) countdownEl.classList.remove("hidden");
    showCountdownNumber(countdownLeft);
    vibrate(70); // second 5

    countdownTimerId = setInterval(() => {
      countdownLeft -= 1;
      if (countdownLeft > 0) {
        showCountdownNumber(countdownLeft);
        vibrate(countdownLeft === 1 ? 120 : 70);
        return;
      }
      stopCountdown();
      countdownActive = false;
      if (countdownEl) countdownEl.classList.add("hidden");
      timerEl.classList.remove("hidden");
      cardEl.classList.remove("hidden");
      resetTiltState(); // ignore any movement during the countdown
      roundActive = true;
      showNextWord();
      startTimer();
      vibrate(180); // GO!
    }, 1000);
  }

  function stopCountdown() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }
    countdownActive = false;
    if (countdownEl) countdownEl.classList.add("hidden");
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      timeLeft -= 1;
      if (timeLeft < 0) timeLeft = 0;
      timerEl.textContent = String(timeLeft);

      timerEl.classList.toggle("timer-warning", timeLeft <= 10 && timeLeft > 5);
      timerEl.classList.toggle("timer-danger", timeLeft <= 5);

      if (timeLeft <= 0) {
        endRound();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function showNextWord() {
    if (!roundActive) return;

    // If we've used every word, reshuffle and keep going.
    if (wordIndex >= roundWords.length) {
      roundWords = shuffle(combinedWords);
      wordIndex = 0;
    }
    currentWord = roundWords[wordIndex++];
    wordScored = false;
    wordDisplayEl.textContent = currentWord;
  }

  function flashCard(kind) {
    cardEl.classList.remove("flash-correct", "flash-pass");
    // Force reflow so the flash can replay on rapid tilts.
    void cardEl.offsetWidth; // eslint-disable-line no-void
    cardEl.classList.add(kind === "correct" ? "flash-correct" : "flash-pass");
    setTimeout(() => {
      if (roundActive) cardEl.classList.remove("flash-correct", "flash-pass");
    }, 350);
  }

  function recordAnswer(kind) {
    if (!roundActive) return;

    const now = Date.now();
    if (now - lastActionAt < 500) return; // debounce (gyro + keyboard double-fire)
    lastActionAt = now;
    neutralReady = false;
    resetNeutralFallback();

    if (kind === "correct") {
      correctWords.push(currentWord);
      vibrate(35); // single crisp pulse for Correct
    } else {
      passedWords.push(currentWord);
      vibrate([25, 40, 25]); // double pulse for Pass
    }
    wordScored = true;

    flashCard(kind);
    // Small delay so the player sees the feedback color.
    if (nextWordTimerId) clearTimeout(nextWordTimerId);
    nextWordTimerId = setTimeout(() => {
      nextWordTimerId = null;
      if (roundActive) showNextWord();
    }, 250);
  }

  function resetNeutralFallback() {
    if (neutralTimerId) clearTimeout(neutralTimerId);
    neutralTimerId = setTimeout(() => {
      neutralTimerId = null;
      tiltOffset = 0;
      neutralReady = true;
    }, 1200);
  }

  function resetTiltState() {
    tiltOffset = 0;
    lastPitch = null;
    lastPitchAt = 0;
    lastOrientationAt = 0;
    lastMotionAt = 0;
    neutralReady = true;
    if (neutralTimerId) {
      clearTimeout(neutralTimerId);
      neutralTimerId = null;
    }
  }

  function endRound() {
    if (!roundActive) return;
    roundActive = false;
    stopTimer();
    // Include the last word on screen even if it wasn't answered before time ran out.
    if (!wordScored && currentWord) {
      passedWords.push(currentWord);
      wordScored = true;
    }
    vibrate([50, 60, 120]); // round over
    cleanupRound();
    showResults();
  }

  function quitRound() {
    if (!roundActive && !countdownActive) return;
    roundActive = false;
    stopTimer();
    stopCountdown();
    cleanupRound();
    showScreen("setup");
  }

  function cleanupRound() {
    stopCountdown();
    releaseWakeLock();
    if (nextWordTimerId) {
      clearTimeout(nextWordTimerId);
      nextWordTimerId = null;
    }
    document.body.classList.remove("in-game");
    topSwipe = null;
    resetTiltState();
    timerEl.classList.remove("hidden", "timer-warning", "timer-danger");
    cardEl.classList.remove("hidden", "flash-correct", "flash-pass");
  }

  // ---------- Results ----------
  function renderList(el, items, targetKind) {
    el.innerHTML = "";
    if (!items.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "None";
      el.appendChild(li);
      return;
    }
    for (const item of items) {
      const li = document.createElement("li");
      li.className = "word-item";
      li.textContent = item;
      li.setAttribute("role", "button");
      li.setAttribute("tabindex", "0");
      li.title = targetKind === "correct"
        ? "Tap to move to Passed"
        : "Tap to move to Correct";
      el.appendChild(li);
    }
  }

  function toggleWord(listEl, li) {
    if (!li || !li.classList.contains("word-item")) return;
    const word = li.textContent;
    const fromCorrect = listEl === correctListEl;
    const source = fromCorrect ? correctWords : passedWords;
    const target = fromCorrect ? passedWords : correctWords;
    const idx = source.indexOf(word);
    if (idx === -1) return;
    source.splice(idx, 1);
    target.push(word);
    vibrate(12);
    showResults();
  }

  function showResults() {
    resultCorrectEl.textContent = String(correctWords.length);
    resultPassEl.textContent = String(passedWords.length);
    renderList(correctListEl, correctWords, "pass");
    renderList(passListEl, passedWords, "correct");
    showScreen("results");
  }

  // ---------- Imposter mode ----------
  // Most players receive a secret word from the chosen deck; imposters are told
  // they are imposters and must blend in while everyone gives one-word clues.
  // Pass the phone player-by-player so roles stay private, then vote.

  function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function setMode(mode) {
    gameMode = mode === "imposter" ? "imposter" : "classic";
    modeChips.querySelectorAll(".chip[data-mode]").forEach((c) => {
      c.classList.toggle("selected", c.getAttribute("data-mode") === gameMode);
    });
    classicOptions.classList.toggle("hidden", gameMode !== "classic");
    imposterOptions.classList.toggle("hidden", gameMode !== "imposter");
    imposterError.textContent = "";
    localStorage.setItem("headsUp.mode", gameMode);
    syncDeckSelection();
    // Keep the single Play button available for both modes.
    if (startBtn) startBtn.disabled = false;
    syncPlayFab();
  }

  function defaultImposterChances(maxCount) {
    // Default: always 1 imposter when possible.
    return Array.from({ length: maxCount + 1 }, (_, i) => (i === 1 ? 100 : 0));
  }

  function normalizeImposterChances(maxCount) {
    const next = [];
    for (let i = 0; i <= maxCount; i++) {
      const v = Number(imposterChances[i]);
      next[i] = Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
    }
    const total = next.reduce((a, b) => a + b, 0);
    if (total === 0) {
      next[Math.min(1, maxCount)] = 100;
    } else if (total !== 100) {
      // Scale to whole percentages summing to 100.
      const scaled = next.map((v) => (v / total) * 100);
      const floored = scaled.map((v) => Math.floor(v));
      let remainder = 100 - floored.reduce((a, b) => a + b, 0);
      const order = scaled
        .map((v, i) => ({ i, frac: v - Math.floor(v) }))
        .sort((a, b) => b.frac - a.frac || a.i - b.i);
      for (let k = 0; k < order.length && remainder > 0; k++, remainder--) floored[order[k].i] += 1;
      for (let i = 0; i < floored.length; i++) next[i] = floored[i];
    }
    imposterChances = next;
  }

  function renderImposterChanceControls() {
    if (!imposterChanceList) return;
    const players = clampInt(imposterPlayersInput.value, 3, 12, 4);
    const maxCount = players; // allow 0..N (including everyone)
    normalizeImposterChances(maxCount);

    imposterChanceList.innerHTML = "";
    for (let i = 0; i <= maxCount; i++) {
      const pct = imposterChances[i];
      const row = document.createElement("div");
      row.className = "chance-row";

      const label = document.createElement("span");
      label.className = "chance-label";
      label.textContent = (i === players ? "Everyone (" + i + ")" : i + " imposter" + (i === 1 ? "" : "s"));

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.step = "5";
      slider.value = String(pct);
      slider.className = "chance-slider";
      slider.setAttribute("aria-label", label.textContent + " chance");

      const value = document.createElement("span");
      value.className = "chance-value";
      value.textContent = pct + "%";

      slider.addEventListener("input", () => {
        const nextValue = clampInt(slider.value, 0, 100, 0);
        const remaining = 100 - nextValue;
        const others = [];
        for (let j = 0; j <= maxCount; j++) if (j !== i) others.push(j);
        const otherTotal = others.reduce((sum, j) => sum + (imposterChances[j] || 0), 0);
        const next = imposterChances.slice(0, maxCount + 1);
        next[i] = nextValue;
        if (others.length === 0) {
          next[i] = 100;
        } else if (otherTotal === 0) {
          const base = Math.floor(remaining / others.length);
          let rem = remaining - base * others.length;
          others.forEach((j) => { next[j] = base + (rem > 0 ? 1 : 0); if (rem > 0) rem--; });
        } else {
          const scaled = others.map((j) => ((imposterChances[j] || 0) / otherTotal) * remaining);
          const floored = scaled.map((v) => Math.floor(v));
          let rem = remaining - floored.reduce((a, b) => a + b, 0);
          const order = scaled.map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
            .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
          for (let k = 0; k < order.length && rem > 0; k++, rem--) floored[order[k].idx] += 1;
          others.forEach((j, idx) => { next[j] = floored[idx]; });
        }
        imposterChances = next;
        localStorage.setItem("headsUp.imposterChances", JSON.stringify(imposterChances));
        renderImposterChanceControls();
      });

      row.append(label, slider, value);
      imposterChanceList.appendChild(row);
    }

    if (imposterChanceSummary) imposterChanceSummary.textContent = "100% total";
  }

  function syncImposterLimits() {
    const players = clampInt(imposterPlayersInput.value, 3, 12, 4);
    imposterPlayersInput.value = String(players);
    renderImposterChanceControls();
    localStorage.setItem("headsUp.imposterPlayers", String(players));
  }

  function pickImposterCount() {
    const players = clampInt(imposterPlayersInput.value, 3, 12, 4);
    const maxCount = players; // allow everyone
    normalizeImposterChances(maxCount);
    const total = imposterChances.reduce((a, b) => a + b, 0);
    let roll = Math.random() * total;
    for (let i = 0; i <= maxCount; i++) {
      roll -= imposterChances[i];
      if (roll < 0) return i;
    }
    return Math.min(1, maxCount);
  }

  function stopImpTimer() {
    if (impTimerId) {
      clearInterval(impTimerId);
      impTimerId = null;
    }
  }

  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  function pickImposterWord(selected, words) {
    if (words.length <= 1) return words[0];
    const lastKey = "headsUp.lastImposterWord." + selected.map((d) => d.id).sort().join("+");
    const last = localStorage.getItem(lastKey);
    const candidates = words.filter((w) => w !== last);
    const pool = candidates.length ? candidates : words;
    const word = pool[Math.floor(Math.random() * pool.length)];
    localStorage.setItem(lastKey, word);
    return word;
  }

  function startImposterGame() {
    roundActive = false;
    stopTimer();
    stopImpTimer();
    syncDeckSelection();
    syncImposterLimits();

    const selected = getSelectedDecks();
    if (combinedWords.length === 0) {
      imposterError.textContent = "Choose at least one deck with words first.";
      return;
    }

    const playerCount = clampInt(imposterPlayersInput.value, 3, 12, 4);
    const imposterCount = pickImposterCount();
    imposterPlayersInput.value = String(playerCount);
    imposterError.textContent = "";

    const players = Array.from({ length: playerCount }, (_, i) => ({
      name: "Player " + (i + 1),
      isImposter: false,
    }));
    const indices = shuffle(players.map((_, i) => i)).slice(0, imposterCount);
    indices.forEach((i) => { players[i].isImposter = true; });

    imp = {
      players,
      imposterCount,
      word: pickImposterWord(selected, combinedWords),
      wordDeck: deckDisplayName(selected),
      wordDeckTitle: deckDisplayTitle(selected),
      index: 0,
      revealed: false,
      elapsed: 0,
      votes: [],
      guessed: false,
    };

    localStorage.setItem("headsUp.imposterPlayers", String(playerCount));
    localStorage.setItem("headsUp.imposterChances", JSON.stringify(imposterChances));
    renderReveal();
  }

  function renderReveal() {
    if (!imp) return;
    const player = imp.players[imp.index];
    revealProgress.textContent = (imp.index + 1) + " / " + imp.players.length;

    if (!imp.revealed) {
      revealTitle.textContent = "Pass to " + player.name;
      revealSub.textContent = "Hand the phone to " + player.name + ". Make sure no one else is looking.";
      revealCard.classList.add("hidden");
      revealCard.classList.remove("role-word", "role-imposter");
      revealBtn.textContent = "Reveal my role";
    } else {
      revealTitle.textContent = player.name + "'s role";
      revealSub.textContent = "Memorize it, then hide the screen before passing the phone.";
      revealCard.classList.remove("hidden");
      if (player.isImposter) {
        revealCard.classList.add("role-imposter");
        revealCard.classList.remove("role-word");
        revealRoleLabel.textContent = "You are the imposter";
        revealRoleValue.textContent = "IMPOSTER";
        revealRoleHint.textContent = "You don't know the word. Listen to the clues and blend in!";
      } else {
        revealCard.classList.add("role-word");
        revealCard.classList.remove("role-imposter");
        revealRoleLabel.textContent = "Your secret word";
        revealRoleValue.textContent = imp.word;
        revealRoleHint.textContent = "Don't say it out loud. Give clues that help the others find the imposters.";
      }
      revealBtn.textContent = imp.index + 1 < imp.players.length
        ? "Hide & pass to " + imp.players[imp.index + 1].name
        : "Start clue round";
    }
    showScreen("imp-reveal");
  }

  function handleReveal() {
    if (!imp) return;
    if (!imp.revealed) {
      imp.revealed = true;
      vibrate(20);
      renderReveal();
      return;
    }
    imp.revealed = false;
    imp.index += 1;
    if (imp.index >= imp.players.length) {
      startClueRound();
    } else {
      renderReveal();
    }
  }

  function renderClueTimer() {
    if (!imp) return;
    let display;
    if (imposterSeconds > 0) {
      const remaining = imposterSeconds - imp.elapsed;
      display = formatClock(remaining);
      impCluesTimer.classList.toggle("timer-warning", remaining <= 10 && remaining > 5);
      impCluesTimer.classList.toggle("timer-danger", remaining <= 5);
      if (remaining <= 0) {
        stopImpTimer();
      }
    } else {
      display = formatClock(imp.elapsed);
      impCluesTimer.classList.remove("timer-warning", "timer-danger");
    }
    impCluesTimer.textContent = display;
  }

  function startClueRound() {
    if (!imp) return;
    stopImpTimer();
    imp.elapsed = 0;
    impCluesDeck.textContent = imp.wordDeck + " · " + imp.players.length + " players";
    impCluesDeck.title = imp.wordDeckTitle;
    renderClueTimer();
    showScreen("imp-clues");
    impTimerId = setInterval(() => {
      if (!imp) return stopImpTimer();
      imp.elapsed += 1;
      renderClueTimer();
    }, 1000);
  }

  function goToVote() {
    stopImpTimer();
    if (!imp) return;
    imp.votes = [];
    renderVote();
  }

  function renderVote() {
    if (!imp) return;
    voteProgress.textContent = imp.votes.length + " / " + imp.imposterCount;
    if (imp.imposterCount === 0) {
      voteHelp.textContent = "There were no imposters this round. Just reveal the result.";
    } else if (imp.imposterCount === imp.players.length) {
      voteHelp.textContent = "Everyone was an imposter. Tap everyone, then reveal the chaos.";
    } else {
      voteHelp.textContent = imp.imposterCount === 1
        ? "Tap the player you think is the imposter."
        : "Tap " + imp.imposterCount + " players you think are imposters.";
    }

    voteGrid.innerHTML = "";
    imp.players.forEach((player, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn vote-btn" + (imp.votes.includes(i) ? " selected" : "");
      btn.textContent = player.name;
      btn.addEventListener("click", () => toggleVote(i));
      voteGrid.appendChild(btn);
    });
    voteConfirmBtn.disabled = imp.votes.length !== imp.imposterCount;
    showScreen("imp-vote");
  }

  function toggleVote(index) {
    if (!imp) return;
    if (imp.imposterCount === 0) return; // nothing to vote for
    const pos = imp.votes.indexOf(index);
    if (pos >= 0) {
      imp.votes.splice(pos, 1);
    } else if (imp.votes.length < imp.imposterCount) {
      imp.votes.push(index);
    } else {
      // Replace oldest selection when full so tapping is forgiving.
      imp.votes.shift();
      imp.votes.push(index);
    }
    renderVote();
  }

  function updateImposterResultBanner() {
    if (!imp) return;
    const actualImposters = imp.players.map((p, i) => (p.isImposter ? i : -1)).filter((i) => i >= 0);
    const allCaught = imp.imposterCount === 0
      ? imp.votes.length === 0
      : imp.votes.length === imp.imposterCount && imp.votes.every((i) => imp.players[i].isImposter);
    const everyoneImposter = imp.imposterCount === imp.players.length;
    const crewWon = !everyoneImposter && imp.imposterCount > 0 && allCaught && !imp.guessed;
    const noImposterWin = imp.imposterCount === 0 && imp.votes.length === 0;

    impResultBanner.className = "imp-result-banner " + ((crewWon || noImposterWin) ? "win-crew" : "win-imposter");
    if (imp.imposterCount === 0) {
      impResultBanner.textContent = noImposterWin
        ? "No imposters — nobody was lying!"
        : "No imposters… but someone got accused anyway.";
    } else if (everyoneImposter) {
      impResultBanner.textContent = "Chaos round — everyone was an imposter!";
    } else if (allCaught && imp.guessed) {
      impResultBanner.textContent = "Imposters win — they guessed the word!";
    } else if (allCaught) {
      impResultBanner.textContent = "Crew wins — all imposters caught!";
    } else {
      impResultBanner.textContent = "Imposters win — at least one escaped!";
    }
    impGuessedBtn.classList.toggle("hidden", !(imp.imposterCount > 0 && !everyoneImposter && allCaught && !imp.guessed));
  }

  function showImposterResults() {
    if (!imp) return;
    impResultWord.textContent = imp.word;
    impResultDeck.textContent = imp.wordDeck;
    impResultDeck.title = imp.wordDeckTitle;
    const imposterNames = imp.players.filter((p) => p.isImposter).map((p) => p.name);
    impResultImposters.textContent = imposterNames.length ? imposterNames.join(", ") : "None (plot twist)";
    impResultVoted.textContent = imp.votes
      .map((i) => imp.players[i].name).join(", ") || "None";
    updateImposterResultBanner();
    showScreen("imp-results");
  }

  function cancelImposter() {
    stopImpTimer();
    imp = null;
    showScreen("setup");
    syncDeckSelection();
  }

  function backToSetup() {
    roundActive = false;
    stopTimer();
    stopImpTimer();
    cleanupRound();
    imp = null;
    showScreen("setup");
    syncDeckSelection();
  }

  // ---------- Gyroscope controls & top-edge swipe to exit ----------
  /**
   * Relative tilt gestures — no fixed starting angle:
   * - Quick tilt DOWN (nod) => CORRECT
   * - Quick tilt UP (shake head up) => PASS
   *
   * `screenPitch` = angle between the screen normal and straight up, computed
   * from deviceorientation beta/gamma. It increases when the screen turns
   * toward the ground, in portrait or landscape. Instead of comparing it to a
   * baseline captured at round start, we integrate only *deliberate* changes in
   * pitch (`MIN_TILT_RATE`) and leak the accumulator back toward zero while the
   * phone is steady (`DECAY_TAU_MS`). That makes whatever angle you're holding
   * the phone at the neutral one, so it works at the forehead, at 45°, or flat.
   * A gesture registers once the accumulator passes ±TILT_THRESHOLD degrees;
   * `neutralReady` requires easing back before the next answer.
   */
  const TILT_THRESHOLD = 28;   // degrees of relative tilt to register a gesture
  const RETURN_BAND = 10;      // degrees back toward neutral to re-arm
  const MIN_TILT_RATE = 30;    // deg/s — ignore slow repositioning/drift
  const MAX_STEP = 45;         // degrees — reject sensor discontinuities
  const DECAY_TAU_MS = 900;    // recenter to the current grip when steady

  let lastBeta = null;
  let lastGamma = null;

  function screenPitch(beta, gamma) {
    const b = beta * Math.PI / 180;
    const g = gamma * Math.PI / 180;
    const up = Math.max(-1, Math.min(1, Math.cos(b) * Math.cos(g)));
    return Math.acos(up) * 180 / Math.PI; // 0 = screen facing sky, 180 = facing ground
  }

  function applyTiltStep(dp, dt) {
    if (Math.abs(dp) > MAX_STEP) return; // sensor jump / orientation reset
    const stepDt = Math.min(0.25, Math.max(0.005, dt));
    const rate = Math.abs(dp) / stepDt;

    if (rate < MIN_TILT_RATE) {
      // Steady or slow drift: forget old tilt so the current angle becomes neutral.
      tiltOffset *= Math.exp(-stepDt * 1000 / DECAY_TAU_MS);
      if (Math.abs(tiltOffset) < 0.3) tiltOffset = 0;
    } else {
      // Deliberate tilt: +dp = tilting down, -dp = tilting up.
      tiltOffset += dp;
    }

    if (!neutralReady) {
      if (Math.abs(tiltOffset) < RETURN_BAND) {
        neutralReady = true;
        if (neutralTimerId) {
          clearTimeout(neutralTimerId);
          neutralTimerId = null;
        }
      }
      return;
    }
    if (tiltOffset > TILT_THRESHOLD) recordAnswer("correct");
    else if (tiltOffset < -TILT_THRESHOLD) recordAnswer("pass");
  }

  function handleOrientation(event) {
    if (!roundActive) return;
    if (typeof event.beta !== "number" || typeof event.gamma !== "number") return;

    const now = Date.now();
    lastBeta = event.beta;
    lastGamma = event.gamma;
    lastOrientationAt = now;
    const pitch = screenPitch(event.beta, event.gamma);

    if (lastPitch !== null) {
      applyTiltStep(pitch - lastPitch, (now - lastPitchAt) / 1000);
    }
    lastPitch = pitch;
    lastPitchAt = now;
  }

  function handleDeviceMotion(event) {
    // Raw gyro fallback/flick assist when orientation events are missing or throttled.
    if (!roundActive || lastBeta === null) return;
    const now = Date.now();
    if (now - lastOrientationAt < 200) return; // orientation is already driving gestures
    const rate = event.rotationRate;
    if (!rate || typeof rate.beta !== "number" || typeof rate.gamma !== "number") return;

    const b = lastBeta * Math.PI / 180;
    const g = lastGamma * Math.PI / 180;
    const sinPitch = Math.sin(screenPitch(lastBeta, lastGamma) * Math.PI / 180);
    if (sinPitch < 0.2) return; // near straight up/down, pitch is ill-defined
    const pitchRate = (Math.sin(b) * Math.cos(g) * rate.beta +
                       Math.cos(b) * Math.sin(g) * rate.gamma) / sinPitch;

    const dt = lastMotionAt ? (now - lastMotionAt) / 1000 : 0.016;
    lastMotionAt = now;
    applyTiltStep(pitchRate * dt, dt);
  }

  function checkSecureContext() {
    if (window.isSecureContext === false) {
      showMotionError("Gyro controls need HTTPS on phones. Open this page over HTTPS (or localhost) to use tilt.");
    }
  }

  async function enableGyro() {
    if (gyroListening || gyroDenied) return;
    if (window.isSecureContext === false) {
      showMotionError("Gyro controls need HTTPS on phones. Open this page over HTTPS (or localhost) to use tilt.");
      return;
    }
    try {
      // iOS 13+ requires an explicit permission request from a user gesture.
      if (typeof DeviceOrientationEvent !== "undefined" &&
          typeof DeviceOrientationEvent.requestPermission === "function") {
        const permission = await DeviceOrientationEvent.requestPermission();
        if (permission !== "granted") {
          gyroDenied = true;
          showMotionError("Motion access is blocked. Allow Motion & Orientation in your browser settings, then reload.");
          return;
        }
      }
      if (typeof DeviceMotionEvent !== "undefined" &&
          typeof DeviceMotionEvent.requestPermission === "function") {
        try { await DeviceMotionEvent.requestPermission(); } catch (_) { /* optional */ }
      }
    } catch (err) {
      gyroDenied = true;
      showMotionError("Motion sensors are unavailable in this browser.");
      console.warn("Motion permission:", err);
      return;
    }

    if (!gyroListening) {
      window.addEventListener("deviceorientation", handleOrientation, true);
      window.addEventListener("devicemotion", handleDeviceMotion, true);
      gyroListening = true;
      lastBeta = null;
      lastGamma = null;
      resetTiltState();
      motionStatus.classList.add("hidden");
      motionStatus.textContent = "";
    }
  }

  function showMotionError(message) {
    if (!motionStatus) return;
    motionStatus.textContent = message;
    motionStatus.classList.remove("hidden");
  }

  // Swipe down starting near the top edge exits the round.
  // When the CSS "force landscape" fallback is active, the UI is rotated 90deg,
  // so the visual top edge maps to the physical left edge of the screen.
  function gesturePoint(e) {
    return e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e;
  }

  function handleSwipeStart(e) {
    if (!roundActive && !countdownActive) return;
    const t = gesturePoint(e);
    if (!t) return;
    const rotated = isForcedLandscapeActive();
    const axis = rotated ? t.clientX : t.clientY;
    const size = rotated ? window.innerWidth : window.innerHeight;
    if (typeof axis !== "number") return;
    const topZone = Math.min(90, size * 0.16);
    if (axis > topZone) return;
    if (e.target && typeof e.target.closest === "function" &&
        e.target.closest("button, a, input, select")) return;
    topSwipe = { id: t.identifier, start: axis, rotated };
  }

  function handleSwipeMove(e) {
    if ((!roundActive && !countdownActive) || !topSwipe) return;
    const t = e.changedTouches
      ? Array.from(e.changedTouches).find((x) => x.identifier === topSwipe.id) || gesturePoint(e)
      : e;
    const axis = topSwipe.rotated ? (t && t.clientX) : (t && t.clientY);
    if (typeof axis !== "number") return;
    if (axis - topSwipe.start > 70) {
      if (e.cancelable) e.preventDefault();
      topSwipe = null;
      quitRound();
    } else if (e.cancelable) {
      e.preventDefault(); // suppress pull-to-refresh while swiping from top
    }
  }

  function handleSwipeEnd() {
    topSwipe = null;
  }

  // ---------- Events ----------
  function bindEvents() {
    decksAllBtn.addEventListener("click", () => {
      decks.forEach((d) => selectedDeckIds.add(d.id));
      syncDeckSelection();
    });
    decksNoneBtn.addEventListener("click", () => {
      selectedDeckIds.clear();
      syncDeckSelection();
    });
    decksRandomBtn.addEventListener("click", () => {
      selectedDeckIds.clear();
      const pool = decks.filter((d) => d.words.length > 0);
      shuffle(pool).slice(0, Math.min(3, pool.length)).forEach((d) => selectedDeckIds.add(d.id));
      syncDeckSelection();
    });

    durationChips.addEventListener("click", (e) => {
      const btn = e.target.closest(".chip[data-seconds]");
      if (!btn) return;
      durationChips.querySelectorAll(".chip").forEach((c) => c.classList.remove("selected"));
      btn.classList.add("selected");
      roundSeconds = parseInt(btn.getAttribute("data-seconds"), 10) || 60;
    });

    if (landscapeLockInput) {
      landscapeLockInput.addEventListener("change", () => {
        landscapeLockWanted = !!landscapeLockInput.checked;
        localStorage.setItem("headsUp.landscapeLock", landscapeLockWanted ? "1" : "0");
        updateLandscapeLock();
      });
    }
    window.addEventListener("resize", updateLandscapeLock);
    window.addEventListener("orientationchange", updateLandscapeLock);

    modeChips.addEventListener("click", (e) => {
      const btn = e.target.closest(".chip[data-mode]");
      if (btn) setMode(btn.getAttribute("data-mode"));
    });

    imposterPlayersInput.addEventListener("change", syncImposterLimits);
    imposterPlayersInput.addEventListener("input", syncImposterLimits);

    imposterTimerChips.addEventListener("click", (e) => {
      const btn = e.target.closest(".chip[data-seconds]");
      if (!btn) return;
      imposterTimerChips.querySelectorAll(".chip").forEach((c) => c.classList.remove("selected"));
      btn.classList.add("selected");
      imposterSeconds = parseInt(btn.getAttribute("data-seconds"), 10) || 0;
      localStorage.setItem("headsUp.imposterSeconds", String(imposterSeconds));
    });


    revealBtn.addEventListener("click", handleReveal);
    revealQuitBtn.addEventListener("click", cancelImposter);
    impToVoteBtn.addEventListener("click", goToVote);
    impCluesQuitBtn.addEventListener("click", cancelImposter);
    voteConfirmBtn.addEventListener("click", () => {
      vibrate(40);
      showImposterResults();
    });
    voteBackBtn.addEventListener("click", () => {
      if (imp) startClueRound();
    });
    impGuessedBtn.addEventListener("click", () => {
      if (!imp) return;
      imp.guessed = true;
      updateImposterResultBanner();
    });
    impPlayAgainBtn.addEventListener("click", startImposterGame);
    impBackSetupBtn.addEventListener("click", backToSetup);

    startBtn.addEventListener("click", () => {
      if (gameMode === "imposter") startImposterGame();
      else startRound();
    });
    playAgainBtn.addEventListener("click", startRound);
    backSetupBtn.addEventListener("click", backToSetup);
    if (quitBtn) quitBtn.addEventListener("click", quitRound);

    // Tap a result word to switch it between Correct and Passed.
    const bindWordToggle = (listEl) => {
      listEl.addEventListener("click", (e) => {
        const li = e.target && e.target.closest ? e.target.closest("li.word-item") : null;
        if (li && listEl.contains(li)) toggleWord(listEl, li);
      });
      listEl.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const li = e.target && e.target.closest ? e.target.closest("li.word-item") : null;
        if (li && listEl.contains(li)) {
          e.preventDefault();
          toggleWord(listEl, li);
        }
      });
    };
    bindWordToggle(correctListEl);
    bindWordToggle(passListEl);

    // Top-edge swipe down exits the round (touch + pointer for desktop testing).
    document.addEventListener("touchstart", handleSwipeStart, { passive: true });
    document.addEventListener("touchmove", handleSwipeMove, { passive: false });
    document.addEventListener("touchend", handleSwipeEnd, { passive: true });
    document.addEventListener("touchcancel", handleSwipeEnd, { passive: true });
    document.addEventListener("pointerdown", handleSwipeStart);
    document.addEventListener("pointermove", handleSwipeMove);
    document.addEventListener("pointerup", handleSwipeEnd);
    document.addEventListener("pointercancel", handleSwipeEnd);

    // Keyboard support (handy for desktop testing).
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && imp && !screens["imp-results"].classList.contains("hidden")) {
        e.preventDefault();
        backToSetup();
        return;
      }
      if (e.key === "Enter" && imp && !imp.revealed &&
          !screens["imp-reveal"].classList.contains("hidden")) {
        e.preventDefault();
        handleReveal();
        return;
      }
      if (countdownActive && e.key === "Escape") {
        e.preventDefault();
        quitRound();
        return;
      }
      if (!roundActive) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        recordAnswer("correct");
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "Backspace") {
        e.preventDefault();
        recordAnswer("pass");
      } else if (e.key === "Escape") {
        e.preventDefault();
        quitRound();
      }
    });

  }

  function restoreSettings() {
    const savedSeconds = parseInt(localStorage.getItem("headsUp.roundSeconds") || "", 10);
    if ([30, 60, 90, 120].includes(savedSeconds)) {
      roundSeconds = savedSeconds;
      durationChips.querySelectorAll(".chip").forEach((c) => {
        c.classList.toggle("selected", parseInt(c.getAttribute("data-seconds"), 10) === savedSeconds);
      });
    }

    landscapeLockWanted = localStorage.getItem("headsUp.landscapeLock") === "1";
    if (landscapeLockInput) landscapeLockInput.checked = landscapeLockWanted;

    const savedImpSeconds = parseInt(localStorage.getItem("headsUp.imposterSeconds") || "", 10);
    if ([0, 60, 90, 120].includes(savedImpSeconds)) {
      imposterSeconds = savedImpSeconds;
      imposterTimerChips.querySelectorAll(".chip").forEach((c) => {
        c.classList.toggle("selected", parseInt(c.getAttribute("data-seconds"), 10) === savedImpSeconds);
      });
    }

    const savedPlayers = parseInt(localStorage.getItem("headsUp.imposterPlayers") || "", 10);
    if (Number.isFinite(savedPlayers) && savedPlayers >= 3 && savedPlayers <= 12) {
      imposterPlayersInput.value = String(savedPlayers);
    }
    try {
      const savedChances = JSON.parse(localStorage.getItem("headsUp.imposterChances") || "[]");
      if (Array.isArray(savedChances) && savedChances.length) imposterChances = savedChances;
    } catch (_) { /* ignore bad saved value */ }
    // Migrate old single imposter-count setting into chance weights.
    const savedCount = parseInt(localStorage.getItem("headsUp.imposterCount") || "", 10);
    if ((!Array.isArray(imposterChances) || !imposterChances.length) && Number.isFinite(savedCount)) {
      const max = Math.max(1, clampInt(imposterPlayersInput.value, 3, 12, 4) - 1);
      imposterChances = Array.from({ length: max + 1 }, (_, i) => (i === clampInt(savedCount, 0, max, 1) ? 100 : 0));
    }
    if (!Array.isArray(imposterChances) || !imposterChances.length) {
      imposterChances = defaultImposterChances(Math.max(1, clampInt(imposterPlayersInput.value, 3, 12, 4) - 1));
    }
    syncImposterLimits();

    setMode(localStorage.getItem("headsUp.mode") === "imposter" ? "imposter" : "classic");
  }

  // ---------- Init ----------
  function init() {
    restoreSettings();
    bindEvents();
    checkSecureContext();
    loadDecks();
    showScreen("setup");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
