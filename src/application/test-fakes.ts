import {
  PacingPolicy,
  alphabetOf,
  buildCurricula,
  type Curriculum,
  type LayoutId,
  type LearningProgressSnapshot,
  type Lesson,
  type LessonItem,
  type LetterStatsSnapshot,
} from "../domain";
import type { ApplicationContext } from "./context";
import { GetLearningState } from "./get-learning-state";
import { GetLetterStats } from "./get-letter-stats";
import { GetWordFocus } from "./get-word-focus";
import { OnKeystroke } from "./on-keystroke";
import type {
  ClockPort,
  LearningProgressPort,
  LessonWordSourcePort,
  LetterStatsStorePort,
  SpeechPort,
  WordSourcePort,
} from "./ports";
import { ResetLetterStats } from "./reset-letter-stats";
import { SetLearningLevel } from "./set-learning-level";
import { SessionStore } from "./session-store";
import { toSessionView, type SessionView } from "./session-view";
import { StartSession } from "./start-session";

export class FakeClock implements ClockPort {
  private current = 0;

  now(): number {
    return this.current;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

export class SpeechSpy implements SpeechPort {
  readonly spoken: string[] = [];
  /** Called on every utterance, before it is recorded. */
  onSpeak: (word: string) => void = () => {};

  speak(word: string): void {
    this.onSpeak(word);
    this.spoken.push(word);
  }
}

export class ScriptedWordSource implements WordSourcePort {
  calls = 0;
  /** When set, the call with this zero-based index throws once instead of returning a word. */
  failOnCall: number | undefined = undefined;
  private readonly script: readonly string[];

  constructor(script: readonly string[]) {
    this.script = script;
  }

  next(): string {
    if (this.failOnCall === this.calls) {
      this.failOnCall = undefined;
      throw new Error("The word source is unavailable");
    }
    const word = this.script[this.calls];
    if (word === undefined) {
      throw new Error(`The scripted word source ran out after ${this.calls} words`);
    }
    this.calls += 1;
    return word;
  }
}

export class InMemoryLetterStatsStore implements LetterStatsStorePort {
  /** What `load` returns; replaced by every save. */
  data: unknown = undefined;
  loads = 0;
  readonly saved: LetterStatsSnapshot[] = [];

  load(): unknown {
    this.loads += 1;
    return this.data;
  }

  save(snapshot: LetterStatsSnapshot): void {
    this.saved.push(snapshot);
    this.data = snapshot;
  }
}

/** Hands out its script whatever the lesson, and remembers the lesson of each call. A plain string is a spoken word. */
export class ScriptedLessonWordSource implements LessonWordSourcePort {
  readonly lessons: Lesson[] = [];
  /** When set, the call with this zero-based index throws once instead of returning a word. */
  failOnCall: number | undefined = undefined;
  private readonly script: readonly (string | LessonItem)[];

  constructor(script: readonly (string | LessonItem)[]) {
    this.script = script;
  }

  get calls(): number {
    return this.lessons.length;
  }

  next(lesson: Lesson): LessonItem {
    if (this.failOnCall === this.calls) {
      this.failOnCall = undefined;
      throw new Error("The lesson word source is unavailable");
    }
    const word = this.script[this.calls];
    if (word === undefined) {
      throw new Error(`The scripted lesson word source ran out after ${this.calls} words`);
    }
    this.lessons.push(lesson);
    return typeof word === "string" ? { text: word, spoken: true } : word;
  }
}

export class InMemoryLearningProgressStore implements LearningProgressPort {
  /** What `load` returns; replaced by every save. */
  data: unknown = undefined;
  loads = 0;
  readonly saved: LearningProgressSnapshot[] = [];

  load(): unknown {
    this.loads += 1;
    return this.data;
  }

  save(snapshot: LearningProgressSnapshot): void {
    this.saved.push(snapshot);
    this.data = snapshot;
  }
}

/** The accented letters of the curricula of the harness. */
export const HARNESS_ACCENTS: readonly string[] = ["à", "é", "è", "œ"];

export interface Harness {
  readonly lessonSource: ScriptedLessonWordSource;
  readonly learningStore: InMemoryLearningProgressStore;
  readonly curricula: Readonly<Record<LayoutId, Curriculum>>;
  readonly getLearningState: GetLearningState;
  readonly setLearningLevel: SetLearningLevel;
  readonly clock: FakeClock;
  readonly speech: SpeechSpy;
  readonly source: ScriptedWordSource;
  readonly store: SessionStore;
  readonly startSession: StartSession;
  readonly onKeystroke: OnKeystroke;
  readonly letterStatsStore: InMemoryLetterStatsStore;
  readonly getLetterStats: GetLetterStats;
  readonly resetLetterStats: ResetLetterStats;
  /** Its alphabet is made of the letters of the script. */
  readonly getWordFocus: GetWordFocus;
  /** The view of the session as it stands, without touching it; undefined before any session. */
  view(): SessionView | undefined;
  /** Presses each character of `text` as its own key, without advancing the clock. */
  press(text: string): SessionView | undefined;
}

export function createHarness(
  script: readonly string[],
  policy: PacingPolicy = new PacingPolicy(),
  lessonScript: readonly (string | LessonItem)[] = [],
): Harness {
  const clock = new FakeClock();
  const speech = new SpeechSpy();
  const source = new ScriptedWordSource(script);
  const store = new SessionStore();
  const letterStatsStore = new InMemoryLetterStatsStore();
  const lessonSource = new ScriptedLessonWordSource(lessonScript);
  const learningStore = new InMemoryLearningProgressStore();
  const curricula = buildCurricula(HARNESS_ACCENTS);
  const context: ApplicationContext = {
    store,
    policy,
    speech,
    clock,
    words: source,
    letterStats: letterStatsStore,
    lessonWords: lessonSource,
    learningProgress: learningStore,
    curricula,
    wordAlphabet: alphabetOf(script),
  };
  const onKeystroke = new OnKeystroke(context);
  return {
    lessonSource,
    learningStore,
    curricula,
    getLearningState: new GetLearningState(context),
    setLearningLevel: new SetLearningLevel(context),
    clock,
    speech,
    source,
    store,
    startSession: new StartSession(context),
    onKeystroke,
    letterStatsStore,
    getLetterStats: new GetLetterStats(context),
    resetLetterStats: new ResetLetterStats(context),
    getWordFocus: new GetWordFocus(context),
    view: () => (store.current === undefined ? undefined : toSessionView(store.current, policy)),
    press(text) {
      let view: SessionView | undefined;
      for (const key of text) {
        view = onKeystroke.execute(key);
      }
      return view;
    },
  };
}
