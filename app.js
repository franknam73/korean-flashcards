/* ==========================================================================
   Seoul Vocab — Korean Vocabulary Study App
   Relative paths only (GitHub Pages compatible)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    MASTERED: 'kr_vocab_mastered_ids',
    THEME: 'kr_vocab_theme',
    TTS_RATE: 'kr_vocab_tts_rate',
  };

  const SUBDECK_SIZE = 20;
  const DEFAULT_DECK_SIZE = 80;
  const isTouchOrIOS = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  // Global utterance reference to prevent GC mid-speech
  window._currentUtterance = null;

  // Application State
  const state = {
    manifest: [],
    categoryData: new Map(), // id -> array of words (only populated if available)
    categoryAvailable: new Map(), // id -> boolean
    masteredIds: new Set(),
    ttsRate: 1.0,
    theme: 'light',

    // Navigation & Study state
    view: 'home', // 'home' | 'study'
    activeCategoryId: null,
    activeSubdeck: 'set-1', // 'set-1'..'set-4' | 'all'
    studyMode: 'flashcards', // 'flashcards' | 'list'
    hideMastered: false,
    searchQuery: '',
    isShuffled: false,
    shuffledIds: [],
    cardIndex: 0,
    isFlipped: false,

    // Pending import
    pendingImportIds: null,
  };

  // TTS runtime state
  let activeSpeakerBtn = null;
  let ttsTimeoutId = null;
  let cachedKoVoice = null;
  let toastTimer = null;

  // DOM References
  const dom = {
    brandHomeBtn: document.getElementById('brand-home-btn'),
    ttsSpeedBtn: document.getElementById('tts-speed-btn'),
    ttsSpeedLabel: document.getElementById('tts-speed-label'),
    exportBtn: document.getElementById('export-btn'),
    importBtn: document.getElementById('import-btn'),
    importFileInput: document.getElementById('import-file-input'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),

    homeView: document.getElementById('home-view'),
    overallMasteryText: document.getElementById('overall-mastery-text'),
    overallProgressTrack: document.getElementById('overall-progress-track'),
    overallProgressFill: document.getElementById('overall-progress-fill'),
    categoryGrid: document.getElementById('category-grid'),

    studyView: document.getElementById('study-view'),
    backHomeBtn: document.getElementById('back-home-btn'),
    studyCatIcon: document.getElementById('study-cat-icon'),
    studyCatEn: document.getElementById('study-cat-en'),
    studyCatKo: document.getElementById('study-cat-ko'),
    studyCatProgressText: document.getElementById('study-cat-progress-text'),
    studyCatProgressFill: document.getElementById('study-cat-progress-fill'),

    subdeckBar: document.getElementById('subdeck-bar'),
    modeFlashcardsBtn: document.getElementById('mode-flashcards-btn'),
    modeListBtn: document.getElementById('mode-list-btn'),
    listSearchWrap: document.getElementById('list-search-wrap'),
    vocabSearchInput: document.getElementById('vocab-search-input'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    shuffleBtn: document.getElementById('shuffle-btn'),
    hideMasteredCheckbox: document.getElementById('hide-mastered-checkbox'),

    flashcardMode: document.getElementById('flashcard-mode'),
    cardCounter: document.getElementById('card-counter'),
    cardPositionFill: document.getElementById('card-position-fill'),
    subdeckMasteredBadge: document.getElementById('subdeck-mastered-badge'),
    flashcardStage: document.getElementById('flashcard-stage'),
    flashcard: document.getElementById('flashcard'),
    fcFrontId: document.getElementById('fc-front-id'),
    fcFrontPos: document.getElementById('fc-front-pos'),
    fcFrontKorean: document.getElementById('fc-front-korean'),
    fcFrontAudioBtn: document.getElementById('fc-front-audio-btn'),
    fcFrontMasterBtn: document.getElementById('fc-front-master-btn'),

    fcBackKorean: document.getElementById('fc-back-korean'),
    fcBackPos: document.getElementById('fc-back-pos'),
    fcBackAudioBtn: document.getElementById('fc-back-audio-btn'),
    fcBackMasterBtn: document.getElementById('fc-back-master-btn'),
    fcBackEnglish: document.getElementById('fc-back-english'),
    fcBackNuance: document.getElementById('fc-back-nuance'),
    fcBackSentences: document.getElementById('fc-back-sentences'),

    flashcardEmpty: document.getElementById('flashcard-empty'),
    fcShowAllBtn: document.getElementById('fc-show-all-btn'),
    flashcardControls: document.getElementById('flashcard-controls'),
    prevCardBtn: document.getElementById('prev-card-btn'),
    flipCardBtn: document.getElementById('flip-card-btn'),
    controlsMasterBtn: document.getElementById('controls-master-btn'),
    controlsMasterLabel: document.getElementById('controls-master-label'),
    nextCardBtn: document.getElementById('next-card-btn'),

    listMode: document.getElementById('list-mode'),
    listCountLabel: document.getElementById('list-count-label'),
    vocabListContainer: document.getElementById('vocab-list-container'),
    listEmpty: document.getElementById('list-empty'),
    listEmptyTitle: document.getElementById('list-empty-title'),
    listEmptyDesc: document.getElementById('list-empty-desc'),
    listResetFiltersBtn: document.getElementById('list-reset-filters-btn'),

    importModal: document.getElementById('import-modal'),
    importModalSummary: document.getElementById('import-modal-summary'),
    importMergeBtn: document.getElementById('import-merge-btn'),
    importReplaceBtn: document.getElementById('import-replace-btn'),
    importCancelBtn: document.getElementById('import-cancel-btn'),

    toast: document.getElementById('toast'),
  };

  /* ========================================================================
     Storage & Preferences
     ======================================================================== */

  function loadPreferences() {
    // Mastered IDs
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.MASTERED);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.masteredIds = new Set(parsed.filter((item) => typeof item === 'string' && item.trim()));
        }
      }
    } catch {
      state.masteredIds = new Set();
    }

    // TTS Speed
    try {
      const savedRate = parseFloat(localStorage.getItem(STORAGE_KEYS.TTS_RATE));
      if (savedRate === 0.8 || savedRate === 1.0) {
        state.ttsRate = savedRate;
      }
    } catch {
      state.ttsRate = 1.0;
    }

    // Theme
    try {
      const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
      if (savedTheme === 'dark' || savedTheme === 'light') {
        state.theme = savedTheme;
      } else {
        state.theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
      }
    } catch {
      state.theme = 'light';
    }

    applyTheme();
    updateTtsSpeedUI();
  }

  function saveMasteredIds() {
    try {
      localStorage.setItem(STORAGE_KEYS.MASTERED, JSON.stringify([...state.masteredIds]));
    } catch {
      showToast('Could not save progress to local storage.');
    }
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, state.theme);
    } catch {
      // ignore storage errors
    }
  }

  function updateTtsSpeedUI() {
    dom.ttsSpeedLabel.textContent = `${state.ttsRate.toFixed(1)}x`;
    dom.ttsSpeedBtn.classList.toggle('slow-active', state.ttsRate < 1.0);
  }

  function toggleTtsSpeed() {
    state.ttsRate = state.ttsRate === 1.0 ? 0.8 : 1.0;
    updateTtsSpeedUI();
    try {
      localStorage.setItem(STORAGE_KEYS.TTS_RATE, String(state.ttsRate));
    } catch {
      // ignore storage errors
    }
    showToast(`Speech speed set to ${state.ttsRate.toFixed(1)}x`);
  }

  /* ========================================================================
     Cross-Platform Korean TTS (ko-KR)
     ======================================================================== */

  function selectKoreanVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const exactKoKR = voices.filter((v) => v.lang && v.lang.toLowerCase().replace('_', '-') === 'ko-kr');
    if (exactKoKR.length > 0) {
      // Prefer local/default high-quality Korean voice (e.g. Yuna / Sora / Google 한국의)
      const preferred = exactKoKR.find((v) => /yuna|sora|google|apple|heami|sunhi/i.test(v.name));
      return preferred || exactKoKR[0];
    }

    const anyKo = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ko'));
    return anyKo || null;
  }

  function initVoices() {
    if (!('speechSynthesis' in window)) return;
    cachedKoVoice = selectKoreanVoice();
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      cachedKoVoice = selectKoreanVoice();
    });
  }

  function clearSpeakingHighlight() {
    if (activeSpeakerBtn) {
      activeSpeakerBtn.classList.remove('is-speaking');
      activeSpeakerBtn = null;
    }
  }

  function stopSpeech() {
    if (ttsTimeoutId !== null) {
      clearTimeout(ttsTimeoutId);
      ttsTimeoutId = null;
    }
    window._currentUtterance = null;
    clearSpeakingHighlight();
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors
      }
    }
  }

  function speakKorean(text, buttonEl = null) {
    if (!text) return;
    if (!('speechSynthesis' in window)) {
      showToast('Korean speech synthesis is not supported in this browser.');
      return;
    }

    // If clicking the currently speaking button, toggle playback off
    if (
      buttonEl &&
      buttonEl === activeSpeakerBtn &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      stopSpeech();
      return;
    }

    if (ttsTimeoutId !== null) {
      clearTimeout(ttsTimeoutId);
      ttsTimeoutId = null;
    }

    clearSpeakingHighlight();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ko-KR';
    utterance.rate = state.ttsRate;

    const voice = cachedKoVoice || selectKoreanVoice();
    if (voice) {
      cachedKoVoice = voice;
      utterance.voice = voice;
    }

    // Retain globally to prevent browser garbage collection mid-speech
    window._currentUtterance = utterance;

    if (buttonEl) {
      activeSpeakerBtn = buttonEl;
      buttonEl.classList.add('is-speaking');
    }

    const handleFinish = () => {
      if (window._currentUtterance === utterance) {
        window._currentUtterance = null;
        clearSpeakingHighlight();
      }
    };

    utterance.onend = handleFinish;
    utterance.onerror = handleFinish;

    if (isTouchOrIOS) {
      // Touch / iOS Safari requires synchronous speak() inside the user click handler
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      window.speechSynthesis.speak(utterance);
    } else {
      // Desktop macOS/Windows/Linux: cancel, resume, then speak after 50ms delay
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();
      ttsTimeoutId = window.setTimeout(() => {
        ttsTimeoutId = null;
        if (window._currentUtterance === utterance) {
          window.speechSynthesis.speak(utterance);
        }
      }, 50);
    }
  }

  /* ========================================================================
     Data Loading
     ======================================================================== */

  async function loadAllData() {
    try {
      const manifestRes = await fetch('./data/manifest.json', { cache: 'no-cache' });
      if (!manifestRes.ok) {
        throw new Error(`Manifest load failed (${manifestRes.status})`);
      }
      state.manifest = await manifestRes.json();
    } catch (err) {
      dom.categoryGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-icon">⚠️</div>
          <h2 class="empty-title">Could not load vocabulary manifest</h2>
          <p class="empty-desc">Make sure the app is served over HTTP/HTTPS (e.g., GitHub Pages or a local server) so <code>./data/manifest.json</code> can be fetched.</p>
        </div>
      `;
      return;
    }

    await Promise.allSettled(
      state.manifest.map(async (cat) => {
        try {
          const res = await fetch(cat.file, { cache: 'no-cache' });
          if (!res.ok) {
            state.categoryAvailable.set(cat.id, false);
            return;
          }
          const words = await res.json();
          if (Array.isArray(words) && words.length > 0) {
            state.categoryData.set(cat.id, words);
            state.categoryAvailable.set(cat.id, true);
          } else {
            state.categoryAvailable.set(cat.id, false);
          }
        } catch {
          state.categoryAvailable.set(cat.id, false);
        }
      })
    );

    renderHome();
  }

  /* ========================================================================
     Helpers & Sub-Deck Slicing
     ======================================================================== */

  function getActiveCategoryMeta() {
    return state.manifest.find((c) => c.id === state.activeCategoryId) || null;
  }

  function getActiveCategoryWords() {
    return state.categoryData.get(state.activeCategoryId) || [];
  }

  function getSubdecks(words) {
    const subdecks = [];
    const total = words.length;
    const numSets = Math.ceil(total / SUBDECK_SIZE);

    for (let i = 0; i < numSets; i++) {
      const start = i * SUBDECK_SIZE;
      const end = Math.min(start + SUBDECK_SIZE, total);
      subdecks.push({
        id: `set-${i + 1}`,
        label: `Set ${i + 1}: ${start + 1}–${end}`,
        words: words.slice(start, end),
      });
    }

    subdecks.push({
      id: 'all',
      label: `All ${total}`,
      words: words.slice(),
    });

    return subdecks;
  }

  function getCurrentSubdeckWords() {
    const allWords = getActiveCategoryWords();
    const subdecks = getSubdecks(allWords);
    const found = subdecks.find((sd) => sd.id === state.activeSubdeck) || subdecks[0];
    return found ? found.words : [];
  }

  function countMastered(words) {
    let count = 0;
    for (const w of words) {
      if (state.masteredIds.has(w.id)) count++;
    }
    return count;
  }

  function shuffleArray(items) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function getFlashcardDeck() {
    const baseWords = getCurrentSubdeckWords();
    let ordered = baseWords;

    if (state.isShuffled && state.shuffledIds.length > 0) {
      const wordMap = new Map(baseWords.map((w) => [w.id, w]));
      ordered = state.shuffledIds.map((id) => wordMap.get(id)).filter(Boolean);
    }

    if (state.hideMastered) {
      return ordered.filter((w) => !state.masteredIds.has(w.id));
    }
    return ordered;
  }

  function getFilteredListWords() {
    const baseWords = getCurrentSubdeckWords();
    const q = state.searchQuery.trim().toLowerCase();

    return baseWords.filter((w) => {
      if (state.hideMastered && state.masteredIds.has(w.id)) return false;
      if (!q) return true;

      if (
        w.korean.toLowerCase().includes(q) ||
        w.english.toLowerCase().includes(q) ||
        w.pos.toLowerCase().includes(q) ||
        w.nuance.toLowerCase().includes(q)
      ) {
        return true;
      }

      return (w.sentences || []).some(
        (s) =>
          s.ko.toLowerCase().includes(q) ||
          s.en.toLowerCase().includes(q) ||
          (s.context && s.context.toLowerCase().includes(q))
      );
    });
  }

  function createSpeakerIconSvg(sizeClass = 'icon-sm') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      </svg>
    `;
  }

  function createCheckIconSvg(sizeClass = 'icon-sm') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `;
  }

  function createSentenceElement(sentence) {
    const row = document.createElement('div');
    row.className = 'sentence-item';

    const textCol = document.createElement('div');
    textCol.className = 'sentence-text-col';

    if (sentence.context) {
      const ctx = document.createElement('span');
      ctx.className = 'sentence-context';
      ctx.textContent = sentence.context;
      textCol.appendChild(ctx);
    }

    const ko = document.createElement('div');
    ko.className = 'sentence-ko';
    ko.textContent = sentence.ko;
    textCol.appendChild(ko);

    const en = document.createElement('div');
    en.className = 'sentence-en';
    en.textContent = sentence.en;
    textCol.appendChild(en);

    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.className = 'audio-btn audio-btn-icon';
    audioBtn.setAttribute('aria-label', `Listen to Korean sentence: ${sentence.ko}`);
    audioBtn.innerHTML = createSpeakerIconSvg('icon-sm');
    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      speakKorean(sentence.ko, audioBtn);
    });

    row.appendChild(textCol);
    row.appendChild(audioBtn);
    return row;
  }

  /* ========================================================================
     Rendering: Home View
     ======================================================================== */

  function renderHome() {
    let totalAvailableWords = 0;
    let totalMasteredAvailable = 0;

    dom.categoryGrid.innerHTML = '';

    for (const cat of state.manifest) {
      const isAvailable = Boolean(state.categoryAvailable.get(cat.id));
      const words = state.categoryData.get(cat.id) || [];
      const total = isAvailable ? words.length : DEFAULT_DECK_SIZE;
      const mastered = isAvailable ? countMastered(words) : 0;
      const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;

      if (isAvailable) {
        totalAvailableWords += total;
        totalMasteredAvailable += mastered;
      }

      const card = document.createElement(isAvailable ? 'button' : 'div');
      if (isAvailable) {
        card.type = 'button';
      }
      card.className = `category-card ${isAvailable ? 'is-available' : 'is-coming-soon'}`;

      const top = document.createElement('div');
      top.className = 'cat-card-top';

      const icon = document.createElement('span');
      icon.className = 'cat-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = cat.icon || '📘';

      const badge = document.createElement('span');
      badge.className = `cat-badge ${isAvailable ? 'cat-badge-ready' : 'cat-badge-soon'}`;
      badge.textContent = isAvailable ? `${total} words` : 'Coming soon';

      top.appendChild(icon);
      top.appendChild(badge);

      const titleEn = document.createElement('h2');
      titleEn.className = 'cat-title-en';
      titleEn.textContent = cat.titleEn;

      const titleKo = document.createElement('div');
      titleKo.className = 'cat-title-ko';
      titleKo.textContent = cat.titleKo;

      const desc = document.createElement('p');
      desc.className = 'cat-desc';
      desc.textContent = cat.description;

      const progressWrap = document.createElement('div');
      progressWrap.className = 'cat-progress-wrap';

      const progressRow = document.createElement('div');
      progressRow.className = 'cat-progress-row';

      const progressCount = document.createElement('span');
      progressCount.className = 'cat-progress-count';
      progressCount.textContent = `${mastered} / ${total} mastered`;

      const progressPct = document.createElement('span');
      progressPct.textContent = `${pct}%`;

      progressRow.appendChild(progressCount);
      progressRow.appendChild(progressPct);

      const track = document.createElement('div');
      track.className = 'progress-track';
      const fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = `${pct}%`;
      track.appendChild(fill);

      progressWrap.appendChild(progressRow);
      progressWrap.appendChild(track);

      card.appendChild(top);
      card.appendChild(titleEn);
      card.appendChild(titleKo);
      card.appendChild(desc);
      card.appendChild(progressWrap);

      if (isAvailable) {
        card.addEventListener('click', () => openCategory(cat.id));
      }

      dom.categoryGrid.appendChild(card);
    }

    const overallPct =
      totalAvailableWords > 0
        ? Math.round((totalMasteredAvailable / totalAvailableWords) * 100)
        : 0;
    dom.overallMasteryText.textContent = `${totalMasteredAvailable} / ${totalAvailableWords} mastered`;
    dom.overallProgressFill.style.width = `${overallPct}%`;
    dom.overallProgressTrack.setAttribute('aria-valuenow', String(overallPct));
  }

  /* ========================================================================
     Navigation Between Home & Study Views
     ======================================================================== */

  function openCategory(categoryId) {
    if (!state.categoryAvailable.get(categoryId)) return;
    stopSpeech();

    state.view = 'study';
    state.activeCategoryId = categoryId;
    state.activeSubdeck = 'set-1';
    state.cardIndex = 0;
    state.isFlipped = false;
    state.isShuffled = false;
    state.shuffledIds = [];
    state.searchQuery = '';
    dom.vocabSearchInput.value = '';
    dom.searchClearBtn.classList.add('hidden');
    dom.shuffleBtn.classList.remove('active');
    dom.shuffleBtn.setAttribute('aria-pressed', 'false');

    dom.homeView.classList.add('hidden');
    dom.studyView.classList.remove('hidden');

    renderStudyView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function returnHome() {
    stopSpeech();
    state.view = 'home';
    state.activeCategoryId = null;

    dom.studyView.classList.add('hidden');
    dom.homeView.classList.remove('hidden');

    renderHome();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ========================================================================
     Rendering: Study View
     ======================================================================== */

  function renderStudyView() {
    const meta = getActiveCategoryMeta();
    const allWords = getActiveCategoryWords();
    if (!meta || allWords.length === 0) {
      returnHome();
      return;
    }

    const total = allWords.length;
    const mastered = countMastered(allWords);
    const pct = total > 0 ? Math.round((mastered / total) * 100) : 0;

    dom.studyCatIcon.textContent = meta.icon || '📘';
    dom.studyCatEn.textContent = meta.titleEn;
    dom.studyCatKo.textContent = meta.titleKo;
    dom.studyCatProgressText.textContent = `${mastered} / ${total} mastered`;
    dom.studyCatProgressFill.style.width = `${pct}%`;

    renderSubdeckBar(allWords);
    syncModeUI();

    if (state.studyMode === 'flashcards') {
      renderFlashcard();
    } else {
      renderVocabList();
    }
  }

  function renderSubdeckBar(allWords) {
    const subdecks = getSubdecks(allWords);
    dom.subdeckBar.innerHTML = '';

    for (const sd of subdecks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `subdeck-btn ${sd.id === state.activeSubdeck ? 'active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(sd.id === state.activeSubdeck));

      const mastered = countMastered(sd.words);

      const labelSpan = document.createElement('span');
      labelSpan.textContent = sd.label;

      const countSpan = document.createElement('span');
      countSpan.className = 'subdeck-count';
      countSpan.textContent = `${mastered}/${sd.words.length}`;

      btn.appendChild(labelSpan);
      btn.appendChild(countSpan);

      btn.addEventListener('click', () => {
        if (state.activeSubdeck === sd.id) return;
        stopSpeech();
        state.activeSubdeck = sd.id;
        state.cardIndex = 0;
        state.isFlipped = false;
        if (state.isShuffled) {
          state.shuffledIds = shuffleArray(sd.words.map((w) => w.id));
        } else {
          state.shuffledIds = [];
        }
        renderStudyView();
      });

      dom.subdeckBar.appendChild(btn);
    }
  }

  function syncModeUI() {
    const isFlashcards = state.studyMode === 'flashcards';
    dom.modeFlashcardsBtn.classList.toggle('active', isFlashcards);
    dom.modeFlashcardsBtn.setAttribute('aria-selected', String(isFlashcards));
    dom.modeListBtn.classList.toggle('active', !isFlashcards);
    dom.modeListBtn.setAttribute('aria-selected', String(!isFlashcards));

    dom.flashcardMode.classList.toggle('hidden', !isFlashcards);
    dom.listMode.classList.toggle('hidden', isFlashcards);
    dom.listSearchWrap.classList.toggle('hidden', isFlashcards);
    dom.shuffleBtn.classList.toggle('hidden', !isFlashcards);
    dom.hideMasteredCheckbox.checked = state.hideMastered;
  }

  /* ========================================================================
     Rendering: 3D Flip Flashcard Mode
     ======================================================================== */

  function renderFlashcard() {
    const subdeckWords = getCurrentSubdeckWords();
    const subdeckMastered = countMastered(subdeckWords);
    dom.subdeckMasteredBadge.textContent = `${subdeckMastered} / ${subdeckWords.length} mastered`;

    const deck = getFlashcardDeck();

    if (deck.length === 0) {
      dom.cardCounter.textContent = '0 / 0';
      dom.cardPositionFill.style.width = '100%';
      dom.flashcardStage.classList.add('hidden');
      dom.flashcardControls.classList.add('hidden');
      dom.flashcardEmpty.classList.remove('hidden');
      return;
    }

    dom.flashcardStage.classList.remove('hidden');
    dom.flashcardControls.classList.remove('hidden');
    dom.flashcardEmpty.classList.add('hidden');

    if (state.cardIndex >= deck.length) {
      state.cardIndex = deck.length - 1;
    }
    if (state.cardIndex < 0) {
      state.cardIndex = 0;
    }

    const word = deck[state.cardIndex];
    const isMastered = state.masteredIds.has(word.id);

    dom.cardCounter.textContent = `${state.cardIndex + 1} / ${deck.length}`;
    const posPct = Math.round(((state.cardIndex + 1) / deck.length) * 100);
    dom.cardPositionFill.style.width = `${posPct}%`;

    // Front face
    dom.fcFrontId.textContent = word.id;
    dom.fcFrontPos.textContent = word.pos;
    dom.fcFrontKorean.textContent = word.korean;

    // Back face
    dom.fcBackKorean.textContent = word.korean;
    dom.fcBackPos.textContent = word.pos;
    dom.fcBackEnglish.textContent = word.english;
    dom.fcBackNuance.textContent = word.nuance;

    dom.fcBackSentences.innerHTML = '';
    for (const sentence of word.sentences || []) {
      dom.fcBackSentences.appendChild(createSentenceElement(sentence));
    }

    // Mastered buttons
    updateMasteredButton(dom.fcFrontMasterBtn, isMastered);
    updateMasteredButton(dom.fcBackMasterBtn, isMastered);
    dom.controlsMasterBtn.classList.toggle('is-mastered', isMastered);
    dom.controlsMasterLabel.textContent = isMastered ? 'Mastered' : 'Master';

    // Flip state
    dom.flashcard.classList.toggle('is-flipped', state.isFlipped);

    // Nav button disabled states
    dom.prevCardBtn.disabled = state.cardIndex === 0;
    dom.nextCardBtn.disabled = state.cardIndex === deck.length - 1;
  }

  function updateMasteredButton(btn, isMastered) {
    btn.classList.toggle('is-mastered', isMastered);
    btn.setAttribute('aria-pressed', String(isMastered));
    const textSpan = btn.querySelector('.master-btn-text');
    if (textSpan) {
      textSpan.textContent = isMastered ? 'Mastered' : 'Mark Mastered';
    }
  }

  function flipCurrentCard() {
    const deck = getFlashcardDeck();
    if (deck.length === 0) return;
    state.isFlipped = !state.isFlipped;
    dom.flashcard.classList.toggle('is-flipped', state.isFlipped);
  }

  function navigateCard(delta) {
    const deck = getFlashcardDeck();
    if (deck.length === 0) return;
    const nextIdx = state.cardIndex + delta;
    if (nextIdx < 0 || nextIdx >= deck.length) return;

    stopSpeech();
    state.cardIndex = nextIdx;
    state.isFlipped = false;
    renderFlashcard();
  }

  function toggleMastered(wordId) {
    if (!wordId) return;
    const wasMastered = state.masteredIds.has(wordId);
    if (wasMastered) {
      state.masteredIds.delete(wordId);
    } else {
      state.masteredIds.add(wordId);
    }
    saveMasteredIds();

    // If hiding mastered cards in flashcard mode and user just mastered current card, reset flip for next card
    if (state.studyMode === 'flashcards' && state.hideMastered && !wasMastered) {
      stopSpeech();
      state.isFlipped = false;
    }

    renderStudyView();
  }

  /* ========================================================================
     Rendering: Vocabulary List Mode
     ======================================================================== */

  function renderVocabList() {
    const subdeckWords = getCurrentSubdeckWords();
    const filtered = getFilteredListWords();

    dom.listCountLabel.textContent =
      filtered.length === subdeckWords.length
        ? `Showing all ${filtered.length} words`
        : `Showing ${filtered.length} of ${subdeckWords.length} words`;

    dom.vocabListContainer.innerHTML = '';

    if (filtered.length === 0) {
      dom.listEmpty.classList.remove('hidden');
      if (state.hideMastered && !state.searchQuery.trim()) {
        dom.listEmptyTitle.textContent = 'All words mastered in this set!';
        dom.listEmptyDesc.textContent = 'Uncheck "Hide Mastered" to review them or choose another set.';
      } else {
        dom.listEmptyTitle.textContent = 'No matching words';
        dom.listEmptyDesc.textContent = 'Try adjusting your search query or filter settings.';
      }
      return;
    }

    dom.listEmpty.classList.add('hidden');

    const frag = document.createDocumentFragment();

    for (const word of filtered) {
      const isMastered = state.masteredIds.has(word.id);

      const card = document.createElement('article');
      card.className = `vocab-card ${isMastered ? 'is-mastered' : ''}`;

      const head = document.createElement('div');
      head.className = 'vocab-card-head';

      const wordGroup = document.createElement('div');
      wordGroup.className = 'vocab-word-group';

      const ko = document.createElement('span');
      ko.className = 'vocab-korean';
      ko.textContent = word.korean;

      const audioBtn = document.createElement('button');
      audioBtn.type = 'button';
      audioBtn.className = 'audio-btn audio-btn-icon';
      audioBtn.setAttribute('aria-label', `Pronounce ${word.korean}`);
      audioBtn.innerHTML = createSpeakerIconSvg('icon-sm');
      audioBtn.addEventListener('click', () => speakKorean(word.korean, audioBtn));

      const pos = document.createElement('span');
      pos.className = 'pos-badge';
      pos.textContent = word.pos;

      const idBadge = document.createElement('span');
      idBadge.className = 'id-badge';
      idBadge.textContent = word.id;

      wordGroup.appendChild(ko);
      wordGroup.appendChild(audioBtn);
      wordGroup.appendChild(pos);
      wordGroup.appendChild(idBadge);

      const masterBtn = document.createElement('button');
      masterBtn.type = 'button';
      masterBtn.className = `master-toggle-btn ${isMastered ? 'is-mastered' : ''}`;
      masterBtn.setAttribute('aria-pressed', String(isMastered));
      masterBtn.innerHTML = `${createCheckIconSvg('icon-sm')}<span class="master-btn-text">${isMastered ? 'Mastered' : 'Mark Mastered'}</span>`;
      masterBtn.addEventListener('click', () => toggleMastered(word.id));

      head.appendChild(wordGroup);
      head.appendChild(masterBtn);

      const eng = document.createElement('div');
      eng.className = 'vocab-english';
      eng.textContent = word.english;

      const nuance = document.createElement('p');
      nuance.className = 'vocab-nuance';
      nuance.textContent = word.nuance;

      const sentencesWrap = document.createElement('div');
      sentencesWrap.className = 'sentences-list';
      for (const s of word.sentences || []) {
        sentencesWrap.appendChild(createSentenceElement(s));
      }

      card.appendChild(head);
      card.appendChild(eng);
      card.appendChild(nuance);
      card.appendChild(sentencesWrap);

      frag.appendChild(card);
    }

    dom.vocabListContainer.appendChild(frag);
  }

  /* ========================================================================
     Export & Import Progress (.json)
     ======================================================================== */

  function exportProgress() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');

    const payload = {
      app: 'seoul-vocab',
      version: 1,
      exportedAt: now.toISOString(),
      masteredIds: [...state.masteredIds].sort(),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `korean-vocab-progress-${yyyy}-${mm}-${dd}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    showToast(`Exported ${payload.masteredIds.length} mastered words.`);
  }

  function handleImportFileSelected(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        let ids = null;

        if (Array.isArray(parsed)) {
          ids = parsed;
        } else if (parsed && Array.isArray(parsed.masteredIds)) {
          ids = parsed.masteredIds;
        }

        if (!ids) {
          showToast('Invalid backup file: expected a masteredIds array.');
          return;
        }

        const cleaned = [...new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))];
        state.pendingImportIds = cleaned;

        dom.importModalSummary.textContent = `Found ${cleaned.length} mastered word${cleaned.length === 1 ? '' : 's'} in "${file.name}". You currently have ${state.masteredIds.size} mastered word${state.masteredIds.size === 1 ? '' : 's'} saved on this device.`;
        dom.importModal.classList.remove('hidden');
      } catch {
        showToast('Could not read file. Please select a valid .json progress backup.');
      }
    };
    reader.onerror = () => {
      showToast('Failed to read the selected file.');
    };
    reader.readAsText(file);
  }

  function closeImportModal() {
    state.pendingImportIds = null;
    dom.importModal.classList.add('hidden');
  }

  function applyImport(mode) {
    if (!Array.isArray(state.pendingImportIds)) {
      closeImportModal();
      return;
    }

    if (mode === 'replace') {
      state.masteredIds = new Set(state.pendingImportIds);
    } else {
      for (const id of state.pendingImportIds) {
        state.masteredIds.add(id);
      }
    }

    saveMasteredIds();
    const totalNow = state.masteredIds.size;
    closeImportModal();

    if (state.view === 'home') {
      renderHome();
    } else {
      renderStudyView();
    }

    showToast(`Progress synced! ${totalNow} mastered word${totalNow === 1 ? '' : 's'} saved.`);
  }

  /* ========================================================================
     Toast Notifications
     ======================================================================== */

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      dom.toast.classList.add('hidden');
      toastTimer = null;
    }, 2600);
  }

  /* ========================================================================
     Event Listeners (Click, Touch Swipe, Keyboard)
     ======================================================================== */

  function bindEvents() {
    // Header controls
    dom.brandHomeBtn.addEventListener('click', () => {
      if (state.view !== 'home') returnHome();
    });
    dom.ttsSpeedBtn.addEventListener('click', toggleTtsSpeed);
    dom.themeToggleBtn.addEventListener('click', toggleTheme);
    dom.exportBtn.addEventListener('click', exportProgress);
    dom.importBtn.addEventListener('click', () => dom.importFileInput.click());
    dom.importFileInput.addEventListener('change', handleImportFileSelected);

    // Import modal
    dom.importMergeBtn.addEventListener('click', () => applyImport('merge'));
    dom.importReplaceBtn.addEventListener('click', () => applyImport('replace'));
    dom.importCancelBtn.addEventListener('click', closeImportModal);
    dom.importModal.addEventListener('click', (e) => {
      if (e.target === dom.importModal) closeImportModal();
    });

    // Study navigation
    dom.backHomeBtn.addEventListener('click', returnHome);

    // Study mode tabs
    dom.modeFlashcardsBtn.addEventListener('click', () => {
      if (state.studyMode === 'flashcards') return;
      stopSpeech();
      state.studyMode = 'flashcards';
      syncModeUI();
      renderFlashcard();
    });

    dom.modeListBtn.addEventListener('click', () => {
      if (state.studyMode === 'list') return;
      stopSpeech();
      state.studyMode = 'list';
      syncModeUI();
      renderVocabList();
    });

    // Search
    dom.vocabSearchInput.addEventListener('input', () => {
      state.searchQuery = dom.vocabSearchInput.value;
      dom.searchClearBtn.classList.toggle('hidden', state.searchQuery.length === 0);
      if (state.studyMode === 'list') renderVocabList();
    });

    dom.searchClearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      dom.vocabSearchInput.value = '';
      dom.searchClearBtn.classList.add('hidden');
      dom.vocabSearchInput.focus();
      if (state.studyMode === 'list') renderVocabList();
    });

    // Shuffle
    dom.shuffleBtn.addEventListener('click', () => {
      stopSpeech();
      state.isShuffled = !state.isShuffled;
      dom.shuffleBtn.classList.toggle('active', state.isShuffled);
      dom.shuffleBtn.setAttribute('aria-pressed', String(state.isShuffled));

      if (state.isShuffled) {
        const subdeckWords = getCurrentSubdeckWords();
        state.shuffledIds = shuffleArray(subdeckWords.map((w) => w.id));
        showToast('Shuffled current set');
      } else {
        state.shuffledIds = [];
        showToast('Restored default order');
      }
      state.cardIndex = 0;
      state.isFlipped = false;
      renderFlashcard();
    });

    // Hide Mastered
    dom.hideMasteredCheckbox.addEventListener('change', () => {
      stopSpeech();
      state.hideMastered = dom.hideMasteredCheckbox.checked;
      state.cardIndex = 0;
      state.isFlipped = false;
      if (state.studyMode === 'flashcards') {
        renderFlashcard();
      } else {
        renderVocabList();
      }
    });

    // Empty state recovery buttons
    dom.fcShowAllBtn.addEventListener('click', () => {
      state.hideMastered = false;
      dom.hideMasteredCheckbox.checked = false;
      state.cardIndex = 0;
      state.isFlipped = false;
      renderFlashcard();
    });

    dom.listResetFiltersBtn.addEventListener('click', () => {
      state.hideMastered = false;
      state.searchQuery = '';
      dom.hideMasteredCheckbox.checked = false;
      dom.vocabSearchInput.value = '';
      dom.searchClearBtn.classList.add('hidden');
      renderVocabList();
    });

    // Flashcard interactions
    dom.flashcard.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      flipCurrentCard();
    });

    dom.fcFrontAudioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const deck = getFlashcardDeck();
      const word = deck[state.cardIndex];
      if (word) speakKorean(word.korean, dom.fcFrontAudioBtn);
    });

    dom.fcBackAudioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const deck = getFlashcardDeck();
      const word = deck[state.cardIndex];
      if (word) speakKorean(word.korean, dom.fcBackAudioBtn);
    });

    const handleFlashcardMasterClick = (e) => {
      e.stopPropagation();
      const deck = getFlashcardDeck();
      const word = deck[state.cardIndex];
      if (word) toggleMastered(word.id);
    };

    dom.fcFrontMasterBtn.addEventListener('click', handleFlashcardMasterClick);
    dom.fcBackMasterBtn.addEventListener('click', handleFlashcardMasterClick);
    dom.controlsMasterBtn.addEventListener('click', handleFlashcardMasterClick);

    dom.prevCardBtn.addEventListener('click', () => navigateCard(-1));
    dom.nextCardBtn.addEventListener('click', () => navigateCard(1));
    dom.flipCardBtn.addEventListener('click', flipCurrentCard);

    // Touch swipe left/right on flashcard
    let touchStartX = 0;
    let touchStartY = 0;
    dom.flashcardStage.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    dom.flashcardStage.addEventListener(
      'touchend',
      (e) => {
        if (e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) {
            navigateCard(1);
          } else {
            navigateCard(-1);
          }
        }
      },
      { passive: true }
    );

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (!dom.importModal.classList.contains('hidden')) {
        if (e.key === 'Escape') closeImportModal();
        return;
      }

      if (state.view !== 'study' || state.studyMode !== 'flashcards') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      const deck = getFlashcardDeck();
      if (deck.length === 0) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateCard(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateCard(1);
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        flipCurrentCard();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        const word = deck[state.cardIndex];
        if (word) toggleMastered(word.id);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        const word = deck[state.cardIndex];
        if (word) {
          const targetBtn = state.isFlipped ? dom.fcBackAudioBtn : dom.fcFrontAudioBtn;
          speakKorean(word.korean, targetBtn);
        }
      }
    });
  }

  /* ========================================================================
     Init
     ======================================================================== */

  function init() {
    loadPreferences();
    initVoices();
    bindEvents();
    loadAllData();
  }

  init();
})();
