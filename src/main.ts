// Composition root: wiring only.
import {
  GetLearningState,
  GetLetterStats,
  OnKeystroke,
  ResetLetterStats,
  SessionStore,
  SetLearningLevel,
  StartSession,
  type ApplicationContext,
} from "./application";
import { PacingPolicy, accentedLettersOf, buildCurricula } from "./domain";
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
import { loadLayout, loadMode, saveLayout, saveMode } from "./infrastructure/ui/learning-preference";
import { browserStorage } from "./infrastructure/ui/safe-storage";
import { loadShowNext, saveShowNext } from "./infrastructure/ui/show-next-preference";
import "./infrastructure/ui/styles.css";
import { TypingApp } from "./infrastructure/ui/typing-app";
import { LessonWordSource } from "./infrastructure/words/lesson-word-source";
import { LookaheadWordSource } from "./infrastructure/words/lookahead-word-source";
import wordList from "./infrastructure/words/mots.json";
import { RandomWordSource } from "./infrastructure/words/random-word-source";

async function bootstrap(root: HTMLElement): Promise<void> {
  const options = parseOptions(window.location.search);
  const clock = new PerformanceClock();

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

  const randomWords = new RandomWordSource(wordList);
  const words = speech.preload === undefined ? randomWords : new LookaheadWordSource(randomWords, speech.preload);
  const storage = browserStorage();
  const context: ApplicationContext = {
    store: new SessionStore(),
    policy: new PacingPolicy({ leadMs: options.lead }),
    speech: speech.adapter,
    clock,
    words,
    letterStats: new LocalStorageLetterStatsStore(storage),
    lessonWords: new LessonWordSource(wordList, speech.preload === undefined ? {} : { onDrawn: speech.preload }),
    learningProgress: new LocalStorageLearningProgressStore(storage),
    curricula: buildCurricula(accentedLettersOf(wordList)),
  };

  const view = new AppView(root, {
    showNext: loadShowNext(storage, options.showNext),
    onShowNextChange: (showNext) => saveShowNext(storage, showNext),
  });
  if (speech.notices.length > 0) {
    view.showNotice(speech.notices.join("\n"));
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
    mode: loadMode(storage, options.mode),
    layout: loadLayout(storage, options.layout),
    onModeChange: (mode) => saveMode(storage, mode),
    onLayoutChange: (layout) => saveLayout(storage, layout),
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
