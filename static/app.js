"use strict";

(function () {
  const STRINGS = window.VOICEFORM_STRINGS;
  const CONFIG = window.VOICEFORM_CONFIG;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const PENCIL_PATH = "M4 20h4L18.5 9.5l-4-4L4 16v4ZM13.5 6.5l4 4";

  let els = {};

  const state = {
    schema: null,
    fields: [],
    schemaLoading: false,
    language: null,
    screen: "language",
    currentIndex: 0,
    editingIndex: null,
    answers: Object.create(null),
    pendingValue: null,
    confirming: false,
    busy: false,
    draft: "",
    error: "",
    recognitionAvailable: false,
    listening: false,
    stopping: false,
    userStopped: false,
    recognition: null,
    recognitionFailed: false,
    lastVoiceError: "",
    finalTranscript: "",
    interimTranscript: "",
    voiceSession: 0,
    extractSeq: 0,
    extractAbort: null,
    speechAvailable: false,
    voices: [],
    ttsToken: 0,
    ttsTimer: null,
    pdfBusy: false,
    pdfSeq: 0,
    pdfAbort: null,
    pdfErrors: Object.create(null),
    pdfGeneralError: "",
    pdfGeneralSub: "",
    pdfStatus: ""
  };

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    cacheElements();
    detectCapabilities();
    bindEvents();
    initSpeechVoices();
    setDocumentLanguage("en");
    applyI18n("en");
    updateLanguageToggle();
    showScreen("language");
    loadSchema();
  }

  function cacheElements() {
    els = {
      main: document.getElementById("main"),
      languageScreen: document.getElementById("language-screen"),
      formScreen: document.getElementById("form-screen"),
      reviewScreen: document.getElementById("review-screen"),
      languageToggle: document.getElementById("language-toggle"),
      languageToggleLabel: document.getElementById("language-toggle-label"),
      languageError: document.getElementById("language-error"),
      languageRetry: document.getElementById("language-retry"),
      chooseEnglish: document.getElementById("choose-english"),
      chooseKannada: document.getElementById("choose-kannada"),
      progressText: document.getElementById("progress-text"),
      progressPercent: document.getElementById("progress-percent"),
      progressTrack: document.getElementById("progress-track"),
      backToReview: document.getElementById("back-to-review"),
      repeatButton: document.getElementById("repeat-button"),
      fieldLabel: document.getElementById("field-label"),
      questionText: document.getElementById("question-text"),
      questionHint: document.getElementById("question-hint"),
      answerError: document.getElementById("answer-error"),
      answerErrorText: document.getElementById("answer-error-text"),
      voiceArea: document.getElementById("voice-area"),
      micWrap: document.getElementById("mic-wrap"),
      micButton: document.getElementById("mic-button"),
      micLabel: document.getElementById("mic-label"),
      voiceStatus: document.getElementById("voice-status"),
      transcriptBox: document.getElementById("transcript-box"),
      transcriptText: document.getElementById("transcript-text"),
      manualArea: document.getElementById("manual-area"),
      typedForm: document.getElementById("typed-form"),
      typedInput: document.getElementById("typed-input"),
      typedSubmit: document.getElementById("typed-submit"),
      typedLabel: document.getElementById("typed-label"),
      choiceArea: document.getElementById("choice-area"),
      choiceButtons: document.getElementById("choice-buttons"),
      confirmPanel: document.getElementById("confirm-panel"),
      confirmPrompt: document.getElementById("confirm-prompt"),
      confirmValue: document.getElementById("confirm-value"),
      confirmYes: document.getElementById("confirm-yes"),
      confirmRetry: document.getElementById("confirm-retry"),
      reviewTitle: document.getElementById("review-title"),
      pdfErrorSummary: document.getElementById("pdf-error-summary"),
      pdfErrorText: document.getElementById("pdf-error-text"),
      pdfErrorSub: document.getElementById("pdf-error-sub"),
      reviewBody: document.getElementById("review-body"),
      downloadButton: document.getElementById("download-button"),
      downloadLabel: document.getElementById("download-label"),
      pdfStatus: document.getElementById("pdf-status"),
      startNewButton: document.getElementById("start-new-button"),
      newFormDialog: document.getElementById("new-form-dialog"),
      dialogCancel: document.getElementById("dialog-cancel"),
      dialogConfirm: document.getElementById("dialog-confirm")
    };
  }

  function detectCapabilities() {
    state.speechAvailable =
      typeof window.speechSynthesis !== "undefined" &&
      typeof window.SpeechSynthesisUtterance === "function";
    state.recognitionAvailable = Boolean(
      window.SpeechRecognition || window.webkitSpeechRecognition
    );
  }

  function bindEvents() {
    els.chooseEnglish.addEventListener("click", function () {
      chooseLanguage("en");
    });
    els.chooseKannada.addEventListener("click", function () {
      chooseLanguage("kn");
    });
    els.languageRetry.addEventListener("click", loadSchema);
    els.languageToggle.addEventListener("click", toggleLanguage);
    els.micButton.addEventListener("click", handleMicClick);
    els.repeatButton.addEventListener("click", handleRepeat);
    els.typedForm.addEventListener("submit", handleTypedSubmit);
    els.typedInput.addEventListener("input", handleTypedInput);
    els.choiceButtons.addEventListener("click", handleChoiceClick);
    els.confirmYes.addEventListener("click", handleConfirmYes);
    els.confirmRetry.addEventListener("click", handleConfirmRetry);
    els.backToReview.addEventListener("click", handleBackToReview);
    els.reviewBody.addEventListener("click", handleReviewEditClick);
    els.downloadButton.addEventListener("click", handleDownload);
    els.startNewButton.addEventListener("click", openNewFormDialog);
    els.dialogCancel.addEventListener("click", closeNewFormDialog);
    els.dialogConfirm.addEventListener("click", handleDialogConfirm);
    els.newFormDialog.addEventListener("click", handleDialogBackdrop);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
  }

  /* ----------------------------------------------------------------------
     Helpers
     ---------------------------------------------------------------------- */

  function strings(lang) {
    return STRINGS[lang || state.language || "en"] || STRINGS.en;
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function currentField() {
    return state.fields[state.currentIndex] || null;
  }

  function formatTemplate(template, values) {
    return String(template).replace(/\{(\w+)\}/g, function (_match, key) {
      return hasOwn(values, key) ? String(values[key]) : "";
    });
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function focusElement(element, preventScroll) {
    if (!element || typeof element.focus !== "function" || element.hidden) return;
    try {
      element.focus({ preventScroll: preventScroll !== false });
    } catch (_error) {
      try {
        element.focus();
      } catch (_ignored) {
        /* Focus is a progressive enhancement. */
      }
    }
  }

  function scrollToTop() {
    try {
      window.scrollTo({
        top: 0,
        left: 0,
        behavior: prefersReducedMotion() ? "auto" : "smooth"
      });
    } catch (_error) {
      window.scrollTo(0, 0);
    }
  }

  function clearElement(element) {
    if (!element) return;
    while (element.firstChild) element.removeChild(element.firstChild);
  }

  function setDocumentLanguage(lang) {
    document.documentElement.lang = lang === "kn" ? "kn" : "en";
    document.title = strings(lang).pageTitle;
  }

  function applyI18n(lang) {
    const table = STRINGS[lang] || STRINGS.en;
    const nodes = document.querySelectorAll("[data-i18n]");
    for (let index = 0; index < nodes.length; index += 1) {
      const node = nodes[index];
      const key = node.getAttribute("data-i18n");
      if (key && typeof table[key] === "string") {
        node.textContent = table[key];
      }
    }
  }

  function updateLanguageToggle() {
    if (!state.language) {
      els.languageToggle.hidden = true;
      return;
    }
    const nextLang = state.language === "en" ? "kn" : "en";
    els.languageToggle.hidden = false;
    els.languageToggleLabel.textContent = nextLang === "kn" ? "ಕನ್ನಡ" : "English";
    els.languageToggleLabel.lang = nextLang === "kn" ? "kn" : "en";
    const ariaLabel = strings(state.language).switchLanguage;
    els.languageToggle.setAttribute("aria-label", ariaLabel);
    els.languageToggle.title = ariaLabel;
  }

  function showScreen(name) {
    state.screen = name;
    els.languageScreen.hidden = name !== "language";
    els.formScreen.hidden = name !== "form";
    els.reviewScreen.hidden = name !== "review";
  }

  /* ----------------------------------------------------------------------
     Schema and language selection
     ---------------------------------------------------------------------- */

  function setLanguageButtonsEnabled(enabled) {
    els.chooseEnglish.disabled = !enabled;
    els.chooseKannada.disabled = !enabled;
  }

  function showLanguageError() {
    els.languageError.hidden = false;
  }

  function hideLanguageError() {
    els.languageError.hidden = true;
  }

  async function loadSchema() {
    if (state.schemaLoading) return;
    state.schemaLoading = true;
    const retrying = !els.languageError.hidden;
    hideLanguageError();
    setLanguageButtonsEnabled(false);

    try {
      const response = await fetch("/api/schema", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("Schema request failed.");
      const schema = await response.json();
      if (
        !schema ||
        !Array.isArray(schema.fields) ||
        schema.fields.length !== CONFIG.expectedFields
      ) {
        throw new Error("Schema is incomplete.");
      }
      const seen = new Set();
      for (let index = 0; index < schema.fields.length; index += 1) {
        const field = schema.fields[index];
        if (!field || typeof field.id !== "string" || !field.id || seen.has(field.id)) {
          throw new Error("Schema field ids are invalid.");
        }
        seen.add(field.id);
      }
      state.schema = schema;
      state.fields = schema.fields;
      setLanguageButtonsEnabled(true);
      if (retrying && state.screen === "language") {
        focusElement(els.chooseEnglish, false);
      }
    } catch (_error) {
      state.schema = null;
      state.fields = [];
      setLanguageButtonsEnabled(false);
      showLanguageError();
    } finally {
      state.schemaLoading = false;
    }
  }

  function clearSensitiveDom() {
    if (els.reviewBody) clearElement(els.reviewBody);
    if (els.typedInput) els.typedInput.value = "";
    if (els.transcriptBox) {
      els.transcriptText.textContent = "";
      els.transcriptBox.hidden = true;
    }
    if (els.answerError) {
      els.answerError.hidden = true;
      els.answerErrorText.textContent = "";
    }
    if (els.confirmPanel) {
      els.confirmPanel.hidden = true;
      els.confirmValue.textContent = "";
      els.confirmValue.classList.remove("is-long", "is-very-long");
    }
    if (els.voiceArea) els.voiceArea.hidden = false;
    if (els.manualArea) els.manualArea.hidden = false;
    if (els.pdfErrorSummary) {
      els.pdfErrorSummary.hidden = true;
      els.pdfErrorText.textContent = "";
      els.pdfErrorSub.textContent = "";
      els.pdfErrorSub.hidden = true;
    }
    if (els.pdfStatus) {
      els.pdfStatus.hidden = true;
      els.pdfStatus.textContent = "";
    }
    if (els.reviewTitle) els.reviewTitle.textContent = strings(state.language).reviewTitle;
  }

  function chooseLanguage(lang) {
    if (!state.schema || state.schemaLoading) return;
    cancelPendingWork();
    cancelPdfWork();
    state.language = lang === "kn" ? "kn" : "en";
    state.answers = Object.create(null);
    state.currentIndex = 0;
    state.editingIndex = null;
    state.pendingValue = null;
    state.confirming = false;
    state.busy = false;
    state.draft = "";
    state.error = "";
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
    clearSensitiveDom();
    setDocumentLanguage(state.language);
    applyI18n(state.language);
    updateLanguageToggle();
    goToQuestion(0, { speakNow: true });
  }

  function toggleLanguage() {
    if (!state.language) return;
    const oldLang = state.language;
    const nextLang = oldLang === "en" ? "kn" : "en";
    let refreshEditDraft = false;
    let editField = null;
    let editValue;

    cancelPendingWork();
    cancelPdfWork();

    if (state.screen === "form" && state.editingIndex !== null && !state.confirming) {
      editField = currentField();
      editValue = editField ? state.answers[editField.id] : undefined;
      if (
        editField &&
        editValue !== undefined &&
        state.draft === formatDisplay(editField, editValue, oldLang)
      ) {
        refreshEditDraft = true;
      }
    }

    state.language = nextLang;
    state.error = "";
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
    if (refreshEditDraft && editField) {
      state.draft = formatDisplay(editField, editValue, nextLang);
    }
    clearAnswerError();
    setDocumentLanguage(nextLang);
    applyI18n(nextLang);
    updateLanguageToggle();

    if (state.screen === "form") {
      if (state.confirming && state.pendingValue !== null) {
        renderConfirm();
        speakConfirm();
      } else {
        state.confirming = false;
        state.pendingValue = null;
        renderForm();
        scrollToTop();
        speakQuestion();
      }
    } else if (state.screen === "review") {
      renderReview();
      speakReviewIntro();
    }
  }

  /* ----------------------------------------------------------------------
     Value formatting (mirrors the server's canonical formats)
     ---------------------------------------------------------------------- */

  function groupDigits(value, size) {
    const text = String(value);
    const step = Math.max(1, Number(size) || 4);
    const parts = [];
    for (let index = 0; index < text.length; index += step) {
      parts.push(text.slice(index, index + step));
    }
    return parts.join(" ");
  }

  function indianGroup(value) {
    const text = String(value);
    if (!/^\d+$/.test(text) || text.length <= 3) return text;
    const lastThree = text.slice(-3);
    let rest = text.slice(0, -3);
    const groups = [];
    while (rest.length > 2) {
      groups.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) groups.unshift(rest);
    groups.push(lastThree);
    return groups.join(",");
  }

  function formatDisplay(field, value, lang) {
    if (value === null || value === undefined || value === "") return "";
    const text = String(value);
    if (field.type === "select") {
      const options = Array.isArray(field.options) ? field.options : [];
      for (let index = 0; index < options.length; index += 1) {
        const option = options[index];
        if (String(option.value) === text) {
          return (lang === "kn" ? option.label_kn : option.label_en) || text;
        }
      }
      return text;
    }
    if (field.format === "digit-groups") {
      return groupDigits(text, field.group_size || 4);
    }
    if (field.format === "currency") return indianGroup(text);
    return text;
  }

  function formatSpoken(field, value, lang) {
    if (value === null || value === undefined || value === "") return "";
    const text = String(value);
    if (field.format === "digit-groups") {
      return groupDigits(text, field.group_size || 4)
        .split(" ")
        .map(function (group) {
          return group.split("").join(" ");
        })
        .join(", ");
    }
    if (field.format === "date") {
      const parts = text.split("/");
      if (parts.length === 3) {
        const day = Number(parts[0]);
        const month = Number(parts[1]);
        const months = lang === "kn" ? CONFIG.knMonths : CONFIG.enMonths;
        if (months[month - 1]) return day + " " + months[month - 1] + " " + parts[2];
      }
      return text;
    }
    if (field.format === "currency") {
      const amount = indianGroup(text);
      return lang === "kn" ? amount + " ರೂಪಾಯಿ" : amount + " rupees";
    }
    return formatDisplay(field, value, lang);
  }

  /* ----------------------------------------------------------------------
     Read-aloud support
     ---------------------------------------------------------------------- */

  function loadVoices() {
    if (!state.speechAvailable) return;
    try {
      state.voices = window.speechSynthesis.getVoices() || [];
    } catch (_error) {
      state.voices = [];
    }
  }

  function initSpeechVoices() {
    if (!state.speechAvailable) return;
    loadVoices();
    try {
      if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
    } catch (_error) {
      /* Voice availability is an enhancement. */
    }
  }

  function cancelSpeech() {
    state.ttsToken += 1;
    if (state.ttsTimer !== null) {
      window.clearTimeout(state.ttsTimer);
      state.ttsTimer = null;
    }
    if (state.speechAvailable) {
      try {
        window.speechSynthesis.cancel();
      } catch (_error) {
        /* Ignore speech engine failures. */
      }
    }
  }

  function pickVoice(lang) {
    let voices = state.voices;
    if (!voices.length && state.speechAvailable) {
      try {
        voices = window.speechSynthesis.getVoices() || [];
        state.voices = voices;
      } catch (_error) {
        voices = [];
      }
    }
    const target = (CONFIG.langTags[lang] || CONFIG.langTags.en).toLowerCase();
    const prefix = lang === "kn" ? "kn" : "en";
    const exact = voices.filter(function (voice) {
      return String(voice.lang || "").toLowerCase().replace("_", "-") === target;
    });
    if (exact.length) return exact.find(function (voice) { return voice.localService; }) || exact[0];
    const sameLanguage = voices.filter(function (voice) {
      return String(voice.lang || "").toLowerCase().split(/[-_]/)[0] === prefix;
    });
    return sameLanguage.find(function (voice) { return voice.localService; }) || sameLanguage[0] || null;
  }

  function speak(text, lang) {
    if (!state.speechAvailable || !text) return;
    cancelSpeech();
    const useLang = lang || state.language || "en";
    const token = state.ttsToken;
    state.ttsTimer = window.setTimeout(function () {
      state.ttsTimer = null;
      if (token !== state.ttsToken || !state.speechAvailable) return;
      try {
        const utterance = new window.SpeechSynthesisUtterance(String(text));
        utterance.lang = CONFIG.langTags[useLang] || CONFIG.langTags.en;
        utterance.rate = 0.92;
        utterance.pitch = 1;
        utterance.volume = 1;
        const voice = pickVoice(useLang);
        if (voice) utterance.voice = voice;
        window.speechSynthesis.speak(utterance);
      } catch (_error) {
        /* Read-aloud is a progressive enhancement. */
      }
    }, CONFIG.ttsDelayMs);
  }

  function speakQuestion() {
    const field = currentField();
    if (!field) return;
    const lang = state.language || "en";
    speak(field["question_" + lang] || field.question_en || "", lang);
  }

  function speakConfirm() {
    const field = currentField();
    if (!field || state.pendingValue === null || state.pendingValue === undefined) return;
    const lang = state.language || "en";
    const spoken = formatSpoken(field, state.pendingValue, lang);
    if (lang === "kn") {
      speak("ನಾನು " + spoken + " ಎಂದು ಕೇಳಿದೆ. ಇದು ಸರಿಯೇ?", lang);
    } else {
      speak("I heard " + spoken + ". Is this correct?", lang);
    }
  }

  function speakReviewIntro() {
    const lang = state.language || "en";
    speak(strings(lang).reviewSpoken, lang);
  }

  /* ----------------------------------------------------------------------
     Answer errors and form rendering
     ---------------------------------------------------------------------- */

  function syncAnswerError() {
    if (!els.answerError) return;
    const hasError = Boolean(state.error);
    els.answerErrorText.textContent = hasError ? state.error : "";
    els.answerError.hidden = !hasError;
  }

  function clearAnswerError() {
    state.error = "";
    syncAnswerError();
  }

  function showAnswerError(message) {
    state.error = String(message || strings().notUnderstood);
    syncAnswerError();
  }

  function updateTranscriptDisplay() {
    if (!els.transcriptText || !els.transcriptBox) return;
    const finalText = state.finalTranscript.trim();
    const interimText = state.interimTranscript.trim();
    const combined = [finalText, interimText].filter(Boolean).join(" ");
    els.transcriptText.textContent = combined;
    els.transcriptText.classList.toggle("is-interim", Boolean(combined) && !finalText);
    els.transcriptBox.hidden = !combined || state.confirming;
  }

  function resetTranscriptState() {
    state.finalTranscript = "";
    state.interimTranscript = "";
    state.recognitionFailed = false;
    state.lastVoiceError = "";
    state.userStopped = false;
    state.stopping = false;
    updateTranscriptDisplay();
  }

  function updateVoiceUi() {
    if (!els.micButton) return;
    const s = strings();
    const supported = state.recognitionAvailable;
    let statusText = "";
    let label = s.speak;
    let ariaLabel = s.micAriaSpeak;
    let pressed = false;

    if (!supported) {
      statusText = s.voiceUnsupported;
      ariaLabel = s.voiceUnsupported;
    } else if (state.busy) {
      statusText = s.processing;
      ariaLabel = s.processing;
    } else if (state.listening) {
      statusText = s.listeningPrompt;
      label = s.stop;
      ariaLabel = s.micAriaStop;
      pressed = true;
    } else if (state.stopping) {
      statusText = s.finishing;
      ariaLabel = s.finishing;
    } else if (!state.confirming) {
      statusText = s.idlePrompt;
    }

    els.micWrap.classList.toggle(
      "is-listening",
      Boolean(supported && state.listening && !state.busy && !state.stopping)
    );
    els.micButton.setAttribute("aria-pressed", pressed ? "true" : "false");
    els.micButton.disabled = !supported || state.busy || state.stopping;
    els.micLabel.textContent = label;
    els.micButton.setAttribute("aria-label", ariaLabel);
    els.voiceStatus.textContent = statusText;
    els.typedInput.disabled = state.busy;
    els.typedSubmit.disabled = state.busy;
    els.repeatButton.disabled = state.busy || !state.speechAvailable;
    els.backToReview.disabled = state.busy;

    const choices = els.choiceButtons.querySelectorAll("button");
    for (let index = 0; index < choices.length; index += 1) {
      choices[index].disabled = state.busy;
    }
    updateTranscriptDisplay();
  }

  function renderForm() {
    const field = currentField();
    if (!field) return;
    const lang = state.language || "en";
    const s = strings(lang);
    const total = state.fields.length;
    const number = Math.min(state.currentIndex + 1, total);
    const step = Math.min(10, Math.max(1, number));
    const percent = Math.round((number / total) * 100);

    showScreen("form");
    els.progressText.textContent = formatTemplate(s.questionOf, {
      current: number,
      total: total
    });
    els.progressPercent.textContent = percent + "%";
    els.progressTrack.dataset.progress = String(step);
    els.progressTrack.setAttribute("aria-valuenow", String(number));
    els.progressTrack.setAttribute("aria-valuemax", String(total));
    els.progressTrack.setAttribute("aria-valuetext", els.progressText.textContent);
    els.backToReview.hidden = state.editingIndex === null;

    els.fieldLabel.textContent = field["label_" + lang] || field.label_en || "";
    els.questionText.textContent = field["question_" + lang] || field.question_en || "";
    els.questionHint.textContent = field["hint_" + lang] || field.hint_en || "";
    els.questionHint.hidden = !els.questionHint.textContent;

    els.typedLabel.textContent = s.typedLabel;
    const inputMode = CONFIG.inputModes[field.id] || "text";
    els.typedInput.type = "text";
    els.typedInput.inputMode = inputMode;
    els.typedInput.setAttribute("inputmode", inputMode);
    els.typedInput.placeholder = field["placeholder_" + lang] || field.placeholder_en || "";
    els.typedInput.setAttribute(
      "autocapitalize",
      CONFIG.wordFields.indexOf(field.id) !== -1 ? "words" : "off"
    );
    els.typedInput.setAttribute("autocorrect", "off");
    els.typedInput.spellcheck = CONFIG.noSpellcheckFields.indexOf(field.id) === -1;
    els.typedInput.value = state.draft || "";

    clearElement(els.choiceButtons);
    const options = Array.isArray(field.options) ? field.options : [];
    if (field.type === "select" && options.length > 0) {
      els.choiceArea.hidden = false;
      options.forEach(function (option) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice-button";
        button.dataset.value = String(option.value);
        button.textContent = option["label_" + lang] || option.label_en || option.value;
        button.disabled = state.busy;
        els.choiceButtons.appendChild(button);
      });
    } else {
      els.choiceArea.hidden = true;
    }

    els.voiceArea.hidden = false;
    els.manualArea.hidden = false;
    els.confirmPanel.hidden = true;
    els.confirmValue.textContent = "";
    els.confirmValue.classList.remove("is-long", "is-very-long");
    syncAnswerError();
    updateVoiceUi();
  }

  function goToQuestion(index, options) {
    const opts = options || {};
    const field = state.fields[index];
    if (!field) return;

    cancelPendingWork();
    state.currentIndex = index;
    state.editingIndex = opts.edit ? index : null;
    state.confirming = false;
    state.pendingValue = null;
    state.busy = false;
    state.error = "";
    state.draft = "";
    state.finalTranscript = "";
    state.interimTranscript = "";
    state.recognitionFailed = false;
    state.lastVoiceError = "";
    state.userStopped = false;
    state.stopping = false;

    if (opts.edit) {
      const existing = state.answers[field.id];
      if (existing !== undefined) {
        state.draft = formatDisplay(field, existing, state.language || "en");
      }
    }

    renderForm();
    scrollToTop();
    if (opts.focus === "input") {
      focusElement(els.typedInput, false);
    } else if (opts.focus === "mic") {
      focusElement(els.micButton, false);
    } else {
      focusElement(els.questionText);
    }
    if (opts.speakNow !== false) speakQuestion();
  }

  function renderConfirm() {
    const field = currentField();
    if (!field || state.pendingValue === null || state.pendingValue === undefined) return;
    const lang = state.language || "en";
    const shown = formatDisplay(field, state.pendingValue, lang);

    els.voiceArea.hidden = true;
    els.manualArea.hidden = true;
    els.confirmPanel.hidden = false;
    els.confirmValue.textContent = shown;
    els.confirmValue.classList.toggle("is-long", shown.length > 24 && shown.length <= 64);
    els.confirmValue.classList.toggle("is-very-long", shown.length > 64);
    state.error = "";
    syncAnswerError();
    updateVoiceUi();
    focusElement(els.confirmYes, false);
  }

  function handleRepeat() {
    if (state.screen !== "form" || !state.speechAvailable || state.busy) return;
    if (state.listening || state.recognition || state.stopping) {
      abortRecognition();
      resetTranscriptState();
      updateVoiceUi();
    }
    speakQuestion();
  }

  /* ----------------------------------------------------------------------
     Microphone capture and transcript submission
     ---------------------------------------------------------------------- */

  function getRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function abortRecognition() {
    state.voiceSession += 1;
    const recognition = state.recognition;
    state.recognition = null;
    state.listening = false;
    state.stopping = false;
    state.recognitionFailed = false;
    state.lastVoiceError = "";
    state.userStopped = false;
    if (recognition) {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.abort();
      } catch (_error) {
        /* Already stopped. */
      }
    }
  }

  function cancelExtraction() {
    state.extractSeq += 1;
    const controller = state.extractAbort;
    state.extractAbort = null;
    if (controller) {
      try {
        controller.abort();
      } catch (_error) {
        /* Already aborted. */
      }
    }
    state.busy = false;
  }

  function cancelPendingWork() {
    cancelExtraction();
    abortRecognition();
    cancelSpeech();
    state.listening = false;
    state.stopping = false;
    state.userStopped = false;
    state.recognitionFailed = false;
    state.lastVoiceError = "";
    state.finalTranscript = "";
    state.interimTranscript = "";
  }

  function voiceErrorMessage(code) {
    const s = strings();
    switch (code) {
      case "not-allowed":
      case "service-not-allowed":
        return s.voiceBlocked;
      case "no-speech":
        return s.voiceNoSpeech;
      case "network":
        return s.voiceNetwork;
      case "audio-capture":
        return s.voiceNoMic;
      case "language-not-supported":
        return s.voiceLanguage;
      default:
        return s.voiceGeneric;
    }
  }

  function handleMicClick() {
    if (!state.recognitionAvailable || state.busy || state.confirming) return;
    if (state.listening || state.recognition || state.stopping) {
      stopListeningByUser();
    } else {
      startListening();
    }
  }

  function stopListeningByUser() {
    if (!state.recognition) {
      state.listening = false;
      state.stopping = false;
      updateVoiceUi();
      return;
    }
    state.userStopped = true;
    state.stopping = true;
    state.listening = false;
    updateVoiceUi();
    try {
      state.recognition.stop();
    } catch (_error) {
      abortRecognition();
      resetTranscriptState();
      updateVoiceUi();
    }
  }

  function startListening() {
    if (!state.recognitionAvailable || state.busy || state.confirming) return;
    const Recognition = getRecognitionCtor();
    if (!Recognition) return;

    if (state.recognition) abortRecognition();
    let recognition;
    try {
      recognition = new Recognition();
    } catch (_error) {
      showAnswerError(strings().voiceGeneric);
      updateVoiceUi();
      return;
    }

    const session = ++state.voiceSession;
    const lang = state.language || "en";
    clearAnswerError();
    cancelSpeech();
    state.finalTranscript = "";
    state.interimTranscript = "";
    state.recognitionFailed = false;
    state.lastVoiceError = "";
    state.userStopped = false;
    state.stopping = false;
    state.listening = true;
    state.recognition = recognition;

    recognition.lang = CONFIG.langTags[lang] || CONFIG.langTags.en;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = function () {
      if (session !== state.voiceSession) return;
      state.listening = true;
      updateVoiceUi();
    };

    recognition.onresult = function (event) {
      if (session !== state.voiceSession) return;
      let finalText = "";
      let interimText = "";
      const results = (event && event.results) || [];
      for (let index = 0; index < results.length; index += 1) {
        const result = results[index];
        if (!result || !result[0]) continue;
        const piece = String(result[0].transcript || "");
        if (result.isFinal) {
          finalText += piece + " ";
        } else {
          interimText += piece + " ";
        }
      }
      state.finalTranscript = finalText.trim();
      state.interimTranscript = interimText.trim();
      updateTranscriptDisplay();
    };

    recognition.onerror = function (event) {
      if (session !== state.voiceSession) return;
      state.recognitionFailed = true;
      state.lastVoiceError = event && event.error ? String(event.error) : "unknown";
      state.listening = false;
      state.stopping = false;
    };

    recognition.onend = function () {
      if (session !== state.voiceSession) return;
      state.recognition = null;
      state.listening = false;
      state.stopping = false;

      if (state.recognitionFailed) {
        const code = state.lastVoiceError;
        if (state.finalTranscript.trim()) {
          submitTranscript(state.finalTranscript);
          return;
        }
        if (code === "aborted" || (code === "no-speech" && state.userStopped)) {
          updateVoiceUi();
          return;
        }
        showAnswerError(voiceErrorMessage(code));
        updateVoiceUi();
        return;
      }

      const transcript = state.finalTranscript.trim();
      if (transcript) {
        submitTranscript(transcript);
        return;
      }
      updateVoiceUi();
    };

    updateVoiceUi();
    try {
      recognition.start();
    } catch (_error) {
      if (session !== state.voiceSession) return;
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      state.recognition = null;
      state.listening = false;
      state.stopping = false;
      updateVoiceUi();
      showAnswerError(strings().voiceGeneric);
    }
  }

  async function submitTranscript(rawTranscript) {
    const s = strings();
    const lang = state.language || "en";
    const field = currentField();
    const text = String(rawTranscript === null || rawTranscript === undefined ? "" : rawTranscript)
      .replace(/\s+/g, " ")
      .trim();

    if (!text) {
      showAnswerError(s.typedEmpty);
      return;
    }
    if (state.busy || state.confirming || !field) return;

    if (state.listening || state.recognition || state.stopping) {
      abortRecognition();
    }
    cancelSpeech();
    clearAnswerError();

    const seq = state.extractSeq + 1;
    state.extractSeq = seq;
    const controller = new AbortController();
    state.extractAbort = controller;
    state.busy = true;
    updateVoiceUi();

    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          field_id: field.id,
          transcript: text,
          language: lang
        })
      });

      if (seq !== state.extractSeq) return;

      if (response.status === 422) {
        state.extractAbort = null;
        state.busy = false;
        updateVoiceUi();
        showAnswerError(s.answerTooLong);
        return;
      }
      if (!response.ok) throw new Error("Extraction request failed.");

      const data = await response.json();
      if (seq !== state.extractSeq) return;

      state.extractAbort = null;
      state.busy = false;

      if (!data || typeof data !== "object") {
        throw new Error("Invalid extraction response.");
      }

      if (
        !data.valid ||
        data.value === null ||
        data.value === undefined ||
        data.value === ""
      ) {
        updateVoiceUi();
        showAnswerError(
          typeof data.error === "string" && data.error ? data.error : s.notUnderstood
        );
        return;
      }

      state.pendingValue = String(data.value);
      state.confirming = true;
      state.draft = "";
      state.finalTranscript = "";
      state.interimTranscript = "";
      els.typedInput.value = "";
      updateVoiceUi();
      renderConfirm();
      speakConfirm();
    } catch (error) {
      if (seq !== state.extractSeq) return;
      state.extractAbort = null;
      state.busy = false;
      updateVoiceUi();
      if (error && error.name === "AbortError") return;
      showAnswerError(s.extractError);
    }
  }

  function handleTypedInput() {
    state.draft = els.typedInput.value;
    if (state.error) clearAnswerError();
  }

  function handleTypedSubmit(event) {
    event.preventDefault();
    if (state.busy) return;
    const text = els.typedInput.value.trim();
    if (!text) {
      showAnswerError(strings().typedEmpty);
      focusElement(els.typedInput, false);
      return;
    }
    state.draft = els.typedInput.value;
    submitTranscript(text);
  }

  function handleChoiceClick(event) {
    const button =
      event.target && typeof event.target.closest === "function"
        ? event.target.closest("button[data-value]")
        : null;
    if (!button || button.disabled || state.busy) return;
    submitTranscript(button.dataset.value || "");
  }

  function handleConfirmYes() {
    if (
      !state.confirming ||
      state.pendingValue === null ||
      state.pendingValue === undefined
    ) {
      return;
    }
    const field = currentField();
    if (!field) return;

    const wasEditing = state.editingIndex !== null;
    const value = state.pendingValue;

    if (state.listening || state.recognition || state.stopping) abortRecognition();
    cancelSpeech();

    state.answers[field.id] = value;
    state.pendingValue = null;
    state.confirming = false;
    state.draft = "";
    state.error = "";
    state.editingIndex = null;
    state.finalTranscript = "";
    state.interimTranscript = "";

    if (wasEditing) {
      showReview({ announce: "updated" });
    } else if (state.currentIndex < state.fields.length - 1) {
      goToQuestion(state.currentIndex + 1, { speakNow: true });
    } else {
      showReview({ announce: "intro" });
    }
  }

  function handleConfirmRetry() {
    if (!state.confirming) return;
    cancelPendingWork();
    state.confirming = false;
    state.pendingValue = null;
    state.draft = "";
    state.error = "";
    state.finalTranscript = "";
    state.interimTranscript = "";
    renderForm();
    focusElement(state.recognitionAvailable ? els.micButton : els.typedInput, false);
    speakQuestion();
  }

  function handleBackToReview() {
    if (state.editingIndex === null) return;
    state.editingIndex = null;
    state.draft = "";
    state.error = "";
    showReview({ announce: "none" });
  }

  /* ----------------------------------------------------------------------
     Review screen and PDF download
     ---------------------------------------------------------------------- */

  function createPencilIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", PENCIL_PATH);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }

  function missingAnswerIndex() {
    for (let index = 0; index < state.fields.length; index += 1) {
      const field = state.fields[index];
      if (!hasOwn(state.answers, field.id) || state.answers[field.id] === "") {
        return index;
      }
    }
    return -1;
  }

  function renderReview() {
    if (!state.schema) return;
    const lang = state.language || "en";
    const s = strings(lang);
    const pdfBusy = state.pdfBusy;
    showScreen("review");
    clearElement(els.reviewBody);

    state.fields.forEach(function (field, index) {
      const tr = document.createElement("tr");
      const value = hasOwn(state.answers, field.id) ? String(state.answers[field.id]) : "";
      const fieldError = hasOwn(state.pdfErrors, field.id) ? state.pdfErrors[field.id] : "";
      if (fieldError) tr.classList.add("has-error");

      const label = field["label_" + lang] || field.label_en || field.id;
      const shown = value
        ? formatDisplay(field, value, lang)
        : s.notAnswered;

      const labelCell = document.createElement("td");
      labelCell.className = "review-label";
      labelCell.textContent = label;

      const valueCell = document.createElement("td");
      valueCell.className = "review-value";
      const answerText = document.createElement("span");
      answerText.className = "review-answer-text";
      answerText.textContent = shown;
      valueCell.appendChild(answerText);
      if (fieldError) {
        const errorText = document.createElement("span");
        errorText.className = "row-error";
        errorText.textContent = fieldError;
        valueCell.appendChild(errorText);
      }

      const editCell = document.createElement("td");
      editCell.className = "review-edit";
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "review-edit-button";
      editButton.dataset.index = String(index);
      editButton.disabled = pdfBusy;
      editButton.setAttribute("aria-label", s.edit + " — " + label);
      editButton.appendChild(createPencilIcon());
      const editText = document.createElement("span");
      editText.textContent = s.edit;
      editButton.appendChild(editText);
      editCell.appendChild(editButton);

      tr.appendChild(labelCell);
      tr.appendChild(valueCell);
      tr.appendChild(editCell);
      els.reviewBody.appendChild(tr);
    });

    els.downloadButton.disabled = false;
    els.downloadButton.setAttribute("aria-disabled", pdfBusy ? "true" : "false");
    els.downloadButton.setAttribute("aria-busy", pdfBusy ? "true" : "false");
    els.downloadButton.classList.toggle("is-busy", pdfBusy);
    els.downloadLabel.textContent = pdfBusy ? s.creatingPdf : s.downloadPdf;
    els.startNewButton.disabled = pdfBusy;

    const statusText = pdfBusy ? s.creatingPdf : (state.pdfStatus || "");
    els.pdfStatus.hidden = !statusText;
    els.pdfStatus.textContent = statusText;
    els.pdfStatus.classList.toggle("status-info", pdfBusy);
    els.pdfStatus.classList.toggle("status-success", !pdfBusy && Boolean(state.pdfStatus));

    els.pdfErrorSummary.hidden = !state.pdfGeneralError;
    els.pdfErrorText.textContent = state.pdfGeneralError || "";
    els.pdfErrorSub.textContent = state.pdfGeneralSub || "";
    els.pdfErrorSub.hidden = !state.pdfGeneralSub;
  }

  function showReview(options) {
    const opts = options || {};
    const missing = missingAnswerIndex();
    if (missing !== -1) {
      goToQuestion(missing, { speakNow: true });
      return;
    }
    cancelPendingWork();
    cancelPdfWork();
    state.confirming = false;
    state.pendingValue = null;
    state.editingIndex = null;
    state.draft = "";
    state.error = "";
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
    state.pdfBusy = false;
    renderReview();
    scrollToTop();
    focusElement(els.reviewTitle);
    if (opts.announce === "intro") {
      speakReviewIntro();
    } else if (opts.announce === "updated") {
      const lang = state.language || "en";
      speak(strings(lang).answerUpdated, lang);
    }
  }

  function handleReviewEditClick(event) {
    if (state.pdfBusy) return;
    const button =
      event.target && typeof event.target.closest === "function"
        ? event.target.closest("button[data-index]")
        : null;
    if (!button) return;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index) || !state.fields[index]) return;
    cancelPdfWork();
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
    goToQuestion(index, { edit: true, speakNow: true });
  }

  function cancelPdfWork() {
    state.pdfSeq += 1;
    const controller = state.pdfAbort;
    state.pdfAbort = null;
    if (controller) {
      try {
        controller.abort();
      } catch (_error) {
        /* Already aborted. */
      }
    }
    state.pdfBusy = false;
  }

  function createUserError(message) {
    const error = new Error(message);
    error.userMessage = message;
    return error;
  }

  function triggerPdfDownload(blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = CONFIG.pdfFilename;
    link.rel = "noopener";
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      try {
        URL.revokeObjectURL(url);
      } catch (_error) {
        /* Already revoked. */
      }
    }, 60000);
  }

  async function handleDownload() {
    if (state.pdfBusy || !state.schema) return;
    const lang = state.language || "en";
    const s = strings(lang);
    const missing = missingAnswerIndex();
    if (missing !== -1) {
      state.pdfErrors = Object.create(null);
      state.pdfGeneralError = s.pdfIncomplete;
      state.pdfGeneralSub = "";
      state.pdfStatus = "";
      renderReview();
      focusElement(els.pdfErrorSummary, false);
      return;
    }

    cancelSpeech();
    const seq = state.pdfSeq + 1;
    state.pdfSeq = seq;
    const controller = new AbortController();
    state.pdfAbort = controller;
    state.pdfBusy = true;
    state.pdfStatus = "";
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    renderReview();

    try {
      const response = await fetch("/api/generate-pdf", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/pdf, application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          language: lang,
          values: Object.assign({}, state.answers)
        })
      });

      if (seq !== state.pdfSeq) return;

      if (!response.ok) {
        let payload = null;
        try {
          payload = await response.json();
        } catch (_jsonError) {
          payload = null;
        }
        if (
          response.status === 422 &&
          payload &&
          payload.detail &&
          typeof payload.detail === "object" &&
          payload.detail.errors &&
          typeof payload.detail.errors === "object"
        ) {
          const errors = Object.create(null);
          state.fields.forEach(function (field) {
            const message = payload.detail.errors[field.id];
            if (typeof message === "string" && message.trim()) {
              errors[field.id] = message.trim();
            }
          });
          if (Object.keys(errors).length > 0) {
            state.pdfAbort = null;
            state.pdfBusy = false;
            state.pdfErrors = errors;
            state.pdfGeneralError = s.pdfFixErrors;
            state.pdfGeneralSub = "";
            renderReview();
            focusElement(els.pdfErrorSummary, false);
            return;
          }
        }
        throw createUserError(s.pdfError);
      }

      const blob = await response.blob();
      if (seq !== state.pdfSeq) return;
      if (!blob || blob.size === 0) throw createUserError(s.pdfError);

      state.pdfAbort = null;
      state.pdfBusy = false;
      state.pdfStatus = s.pdfSuccess;
      triggerPdfDownload(blob);
      renderReview();
    } catch (error) {
      if (seq !== state.pdfSeq) return;
      state.pdfAbort = null;
      state.pdfBusy = false;
      state.pdfStatus = "";
      state.pdfErrors = Object.create(null);
      state.pdfGeneralError =
        error && error.userMessage
          ? error.userMessage
          : error && error.name === "AbortError"
            ? s.pdfError
            : s.pdfNetwork;
      state.pdfGeneralSub = "";
      renderReview();
      focusElement(els.pdfErrorSummary, false);
    }
  }

  /* ----------------------------------------------------------------------
     Starting over and lifecycle cleanup
     ---------------------------------------------------------------------- */

  function openNewFormDialog() {
    if (state.pdfBusy) return;
    cancelSpeech();
    if (
      els.newFormDialog &&
      typeof els.newFormDialog.showModal === "function"
    ) {
      if (!els.newFormDialog.open) els.newFormDialog.showModal();
      return;
    }
    if (window.confirm(strings().dialogBody)) {
      resetToLanguageScreen();
    }
  }

  function closeNewFormDialog() {
    if (els.newFormDialog && els.newFormDialog.open) {
      els.newFormDialog.close();
    }
  }

  function handleDialogBackdrop(event) {
    if (event.target === els.newFormDialog) closeNewFormDialog();
  }

  function handleDialogConfirm() {
    closeNewFormDialog();
    resetToLanguageScreen();
  }

  function resetToLanguageScreen() {
    cancelPendingWork();
    cancelPdfWork();
    state.language = null;
    state.answers = Object.create(null);
    state.currentIndex = 0;
    state.editingIndex = null;
    state.pendingValue = null;
    state.confirming = false;
    state.busy = false;
    state.draft = "";
    state.error = "";
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
    state.pdfBusy = false;
    clearSensitiveDom();

    if (els.questionText) els.questionText.textContent = "";
    if (els.fieldLabel) els.fieldLabel.textContent = "";
    if (els.questionHint) {
      els.questionHint.textContent = "";
      els.questionHint.hidden = true;
    }
    if (els.progressText) els.progressText.textContent = "";
    if (els.progressPercent) els.progressPercent.textContent = "";
    if (els.progressTrack) {
      els.progressTrack.dataset.progress = "1";
      els.progressTrack.setAttribute("aria-valuenow", "1");
    }
    if (els.languageToggleLabel) {
      els.languageToggleLabel.textContent = "ಕನ್ನಡ";
      els.languageToggleLabel.lang = "kn";
    }

    setDocumentLanguage("en");
    applyI18n("en");
    updateLanguageToggle();
    setLanguageButtonsEnabled(Boolean(state.schema));
    if (state.schema) hideLanguageError();
    showScreen("language");
    scrollToTop();
    if (state.schema) {
      focusElement(els.chooseEnglish, false);
    } else {
      focusElement(els.languageRetry, false);
    }
  }

  function handlePageHide() {
    cancelPendingWork();
    cancelPdfWork();
    state.answers = Object.create(null);
    state.pendingValue = null;
    state.draft = "";
    state.editingIndex = null;
    state.confirming = false;
    state.pdfErrors = Object.create(null);
    state.pdfGeneralError = "";
    state.pdfGeneralSub = "";
    state.pdfStatus = "";
  }

  function handlePageShow(event) {
    if (event && event.persisted) {
      window.location.reload();
    }
  }
})();
