/**
 * Heads Up - deck management (Decks tab)
 *
 * Responsibilities:
 * - List decks from /api/decks
 * - Create, update, and delete decks via the API
 * - Provide a simple editor for name/description/words
 *
 * Notes for maintainers:
 * - A deck's "id" is the filename slug in decks/<id>.json.
 * - For simplicity, the id is set on create and treated as read-only on edit.
 *   (To rename an id, create a new deck and delete the old one.)
 */

(() => {
  "use strict";

  // ---------- DOM ----------
  const deckListEl = document.getElementById("deck-list");
  const deckCountEl = document.getElementById("deck-count");
  const newDeckBtn = document.getElementById("new-deck-btn");

  const form = document.getElementById("deck-form");
  const editorTitleEl = document.getElementById("editor-title");
  const editorSubtitleEl = document.getElementById("editor-subtitle");
  const deleteBtn = document.getElementById("delete-deck-btn");
  const saveBtn = document.getElementById("save-deck-btn");
  const resetBtn = document.getElementById("reset-form-btn");

  const originalIdEl = document.getElementById("deck-original-id");
  const nameEl = document.getElementById("deck-name");
  const idEl = document.getElementById("deck-id");
  const descriptionEl = document.getElementById("deck-description");
  const wordsEl = document.getElementById("deck-words");
  const wordCountEl = document.getElementById("word-count");
  const messageEl = document.getElementById("form-message");

  // ---------- State ----------
  let decks = [];
  let activeId = null;
  let idTouched = false; // whether user manually edited the ID field

  // ---------- Utilities ----------
  function slugify(name) {
    return String(name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-|-$/g, "") || "deck";
  }

  function parseWords(text) {
    // One entry per line. Trim, drop empties, de-dupe (case-insensitive) preserving order.
    const lines = String(text || "").split(/\r?\n/);
    const seen = new Set();
    const words = [];
    for (const line of lines) {
      const w = line.trim();
      if (!w) continue;
      const key = w.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      words.push(w);
    }
    return words;
  }

  function setWordCount() {
    const count = parseWords(wordsEl.value).length;
    wordCountEl.textContent = count + " word" + (count === 1 ? "" : "s");
  }

  function showMessage(text, type) {
    messageEl.textContent = text || "";
    messageEl.className = "form-message" + (type ? " " + type : "");
  }

  function clearMessage() {
    showMessage("", "");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---------- Data ----------
  async function api(path, options) {
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data && data.error ? data.error : "Request failed.";
      throw new Error(msg);
    }
    return data;
  }

  async function loadDecks() {
    decks = [];
    deckListEl.innerHTML = '<p class="muted">Loading decks...</p>';
    try {
      const data = await api("/api/decks", { method: "GET" });
      decks = Array.isArray(data.decks) ? data.decks : [];
      renderDeckList();
    } catch (err) {
      deckListEl.innerHTML = '<p class="muted">Could not load decks. Is the server running?</p>';
      showMessage(err.message, "error");
    }
  }

  function renderDeckList() {
    deckCountEl.textContent = decks.length + " deck" + (decks.length === 1 ? "" : "s");

    if (decks.length === 0) {
      deckListEl.innerHTML = '<p class="muted" style="padding:10px 6px;">No decks yet. Create your first one.</p>';
      return;
    }

    deckListEl.innerHTML = "";
    for (const deck of decks) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "deck-list-item" + (deck.id === activeId ? " active" : "");
      btn.dataset.id = deck.id;
      btn.innerHTML =
        '<span class="deck-item-main">' +
          '<span class="deck-item-name">' + escapeHtml(deck.name) + '</span>' +
        '</span>' +
        '<span class="deck-item-count">' + deck.words.length + '</span>';
      btn.addEventListener("click", () => openDeck(deck.id));
      deckListEl.appendChild(btn);
    }
  }

  // ---------- Editor ----------
  function openNewDeck() {
    activeId = null;
    idTouched = false;
    originalIdEl.value = "";
    nameEl.value = "";
    idEl.value = "";
    idEl.disabled = false;
    descriptionEl.value = "";
    wordsEl.value = "";
    editorTitleEl.textContent = "New deck";
    editorSubtitleEl.textContent = "Fill in the details and save.";
    deleteBtn.classList.add("hidden");
    clearMessage();
    setWordCount();
    renderDeckList();
    nameEl.focus();
  }

  function openDeck(deckId) {
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) return;
    activeId = deck.id;
    idTouched = true; // prevent auto-slug from overwriting an existing id
    originalIdEl.value = deck.id;
    nameEl.value = deck.name || "";
    idEl.value = deck.id || "";
    idEl.disabled = true; // keep id stable (matches filename); simple & safe
    descriptionEl.value = deck.description || "";
    wordsEl.value = (deck.words || []).join("\n");
    editorTitleEl.textContent = "Edit deck";
    editorSubtitleEl.textContent = "File: decks/" + deck.id + ".json";
    deleteBtn.classList.remove("hidden");
    clearMessage();
    setWordCount();
    renderDeckList();
  }

  function readForm() {
    const isNew = !originalIdEl.value;
    const name = nameEl.value.trim();
    let id = idEl.value.trim();
    if (isNew && !id) id = slugify(name);

    return {
      isNew,
      originalId: originalIdEl.value.trim(),
      payload: {
        id: id,
        name: name,
        description: descriptionEl.value.trim(),
        words: parseWords(wordsEl.value),
      },
    };
  }

  async function saveDeck(e) {
    e.preventDefault();
    clearMessage();

    const { isNew, originalId, payload } = readForm();
    if (!payload.name) {
      showMessage("Deck name is required.", "error");
      nameEl.focus();
      return;
    }
    if (payload.words.length === 0) {
      showMessage("Add at least one word.", "error");
      wordsEl.focus();
      return;
    }
    if (isNew && !payload.id) {
      showMessage("Deck ID is required.", "error");
      idEl.focus();
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";

    try {
      if (isNew) {
        const created = await api("/api/decks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showMessage("Deck created.", "success");
        await loadDecks();
        openDeck(created.id);
      } else {
        const updated = await api("/api/decks/" + encodeURIComponent(originalId), {
          method: "PUT",
          body: JSON.stringify({
            name: payload.name,
            description: payload.description,
            words: payload.words,
          }),
        });
        // Reflect normalized words (deduped/trimmed) back into the editor.
        wordsEl.value = (updated.words || []).join("\n");
        setWordCount();
        showMessage("Deck saved.", "success");
        await loadDecks();
        openDeck(originalId);
      }
    } catch (err) {
      showMessage(err.message, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save deck";
    }
  }

  async function deleteDeck() {
    const id = originalIdEl.value.trim();
    if (!id) return;
    const deck = decks.find((d) => d.id === id);
    const label = deck ? deck.name : id;

    if (!confirm('Delete the deck "' + label + '"? This cannot be undone.')) {
      return;
    }

    clearMessage();
    deleteBtn.disabled = true;
    try {
      await api("/api/decks/" + encodeURIComponent(id), { method: "DELETE" });
      await loadDecks();
      openNewDeck();
      showMessage("Deck deleted.", "success");
    } catch (err) {
      showMessage(err.message, "error");
    } finally {
      deleteBtn.disabled = false;
    }
  }

  // ---------- Events ----------
  function bindEvents() {
    newDeckBtn.addEventListener("click", openNewDeck);
    form.addEventListener("submit", saveDeck);
    deleteBtn.addEventListener("click", deleteDeck);
    resetBtn.addEventListener("click", () => {
      if (originalIdEl.value) {
        openDeck(originalIdEl.value);
      } else {
        openNewDeck();
      }
    });

    // Auto-generate slug from name for new decks (until user edits ID manually).
    nameEl.addEventListener("input", () => {
      if (!originalIdEl.value && !idTouched) {
        idEl.value = slugify(nameEl.value);
      }
    });
    idEl.addEventListener("input", () => {
      idTouched = true;
      // Keep it slug-like as they type.
      idEl.value = idEl.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-");
    });

    wordsEl.addEventListener("input", setWordCount);
  }

  // ---------- Init ----------
  async function init() {
    bindEvents();
    openNewDeck();
    await loadDecks();

    // If there are decks, open the first one for convenience.
    if (decks.length > 0) {
      openDeck(decks[0].id);
    } else {
      openNewDeck();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
