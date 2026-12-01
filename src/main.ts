// Composition root: wiring only.
import {
  GetLearningState,
  GetLetterStats,
  GetWordFocus,
  OnKeystroke,
  ResetLetterStats,
  SessionStore,
  SetLearningLevel,
  StartSession,
  type ApplicationContext,
} from "./application";
import { PacingPolicy, accentedLettersOf, alphabetOf, buildCurricula, excludableLetters } from "./domain";
import { PerformanceClock } from "./infrastructure/clock/performance-clock";
import { parseOptions } from "./infrastructure/config/options";
import { createSpeech } from "./infrastructure/speech/create-speech";
import { LatencyStats } from "./infrastructure/speech/latency";
import { LocalStorageLearningProgressStore } from "./infrastructure/storage/local-storage-learning-progress-store";
import { LocalStorageLetterStatsStore } from "./infrastructure/storage/local-storage-letter-stats-store";
import { SpeechSynthesisAdapter } from "./infrastructure/speech/speech-synthesis-adapter";
import { AppView } from "./infrastructure/ui/app-view";
import { showBootError } from "./infrastructure/ui/boot-error";
import { DebugPanel } from "./infrastructure/ui/debug-panel";
import { loadExcludedLetters, saveExcludedLettersAndReload } from "./infrastructure/ui/excluded-letters-preference";
import { loadLayout, loadMode, saveLayout, saveMode } from "./infrastructure/ui/learning-preference";
import { browserStorage } from "./infrastructure/ui/safe-storage";
import { loadShowNext, saveShowNext } from "./infrastructure/ui/show-next-preference";
import "./infrastructure/ui/styles.css";
import { TypingApp } from "./infrastructure/ui/typing-app";
import { AdaptiveWordSource } from "./infrastructure/words/adaptive-word-source";
import { LessonWordSource } from "./infrastructure/words/lesson-word-source";
import { LookaheadWordSource } from "./infrastructure/words/lookahead-word-source";
import allWords from "./infrastructure/words/mots.json";
import { RandomWordSource } from "./infrastructure/words/random-word-source";
import { EXCLUSION_IGNORED_NOTICE, selectWords } from "./infrastructure/words/word-selection";

async function bootstrap(root: HTMLElement): Promise<void> {
  const options = parseOptions(window.location.search);
  const clock = new PerformanceClock();
  const storage = browserStorage();

  // Everything below is built on the words left by the excluded letters.
  const excludable = excludableLetters(allWords);
  const excluded = loadExcludedLetters(storage, options.exclude, excludable.map((choice) => choice.letter));
  const { words: wordList, exclusionIgnored } = selectWords(allWords, excluded);

  const speech = await createSpeech(options.speech, {
    clipsUrl: `${import.meta.env.BASE_URL}clips/`,
    words: wordList,
    clock,
    fetch: (url) => fetch(url),
    createAudioContext: () => new AudioContext(),
    createSynthesisAdapter: () =>
      "speechSynthesis" in window
        ? new SpeechSynthesisAdapter({
            synthesis: window.speechSynthesis,
            createUtterance: (text) => new SpeechSynthesisUtterance(text),
            clock,
          })
        : undefined,
  });

  const letterStats = new LocalStorageLetterStatsStore(storage);
  const drawnWords = options.adaptive ? new AdaptiveWordSource(wordList, letterStats) : new RandomWordSource(wordList);
  const words = speech.preload === undefined ? drawnWords : new LookaheadWordSource(drawnWords, speech.preload);
  const context: ApplicationContext = {
    store: new SessionStore(),
    policy: new PacingPolicy({ leadMs: options.lead }),
    speech: speech.adapter,
    clock,
    words,
    letterStats,
    lessonWords: new LessonWordSource(wordList, speech.preload === undefined ? {} : { onDrawn: speech.preload }),
    learningProgress: new LocalStorageLearningProgressStore(storage),
    curricula: buildCurricula(accentedLettersOf(wordList)),
    wordAlphabet: alphabetOf(wordList),
  };

  const view = new AppView(root, {
    showNext: loadShowNext(storage, options.showNext),
    onShowNextChange: (showNext) => saveShowNext(storage, showNext),
    excludedLetters: { choices: excludable, excluded },
  });
  const notices = exclusionIgnored ? [...speech.notices, EXCLUSION_IGNORED_NOTICE] : speech.notices;
  if (notices.length > 0) {
    view.showNotice(notices.join("\n"));
  }

  if (options.debug) {
    const stats = new LatencyStats();
    const panel = new DebugPanel(document.body);
    panel.update(speech.adapter.name, stats.snapshot());
    speech.adapter.onLatency((measure) => {
      stats.record(measure);
      panel.update(speech.adapter.name, stats.snapshot());
    });
  }

  new TypingApp({
    view,
    startSession: new StartSession(context),
    onKeystroke: new OnKeystroke(context),
    getLetterStats: new GetLetterStats(context),
    resetLetterStats: new ResetLetterStats(context),
    getLearningState: new GetLearningState(context),
    setLearningLevel: new SetLearningLevel(context),
    ...(options.adaptive && { getWordFocus: new GetWordFocus(context) }),
    mode: loadMode(storage, options.mode),
    layout: loadLayout(storage, options.layout),
    onModeChange: (mode) => saveMode(storage, mode),
    onLayoutChange: (layout) => saveLayout(storage, layout),
    onExcludedLettersChange: (letters) => saveExcludedLettersAndReload(storage, letters, window.location),
    confirm: (message) => window.confirm(message),
    wordCount: options.words,
    unlock: () => speech.adapter.unlock(),
    cancelSpeech: () => speech.adapter.cancel(),
    document,
  }).start();
}

const root = document.querySelector<HTMLElement>("#app");
if (root !== null) {
  bootstrap(root).catch((error: unknown) => {
    console.error(error);
    showBootError(root, error);
  });
}
