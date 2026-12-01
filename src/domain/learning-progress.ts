import { LAYOUT_IDS, isLayoutId, type LayoutId } from "./keyboard-layout";

export const LEARNING_PROGRESS_VERSION = 1;

const FIRST_LEVEL = 1;

/** Plain JSON form of the progress, for storage. */
export interface LearningProgressSnapshot {
  readonly version: typeof LEARNING_PROGRESS_VERSION;
  /** Level reached per layout; a layout never practised is absent. */
  readonly levels: Readonly<Partial<Record<LayoutId, number>>>;
}

function isLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= FIRST_LEVEL;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The level reached on each layout. It knows nothing of how many levels a layout has: the
 * curriculum bounds the level when it builds the lesson. Immutable value object.
 */
export class LearningProgress {
  private readonly levels: ReadonlyMap<LayoutId, number>;

  private constructor(levels: ReadonlyMap<LayoutId, number>) {
    this.levels = levels;
  }

  static empty(): LearningProgress {
    return new LearningProgress(new Map());
  }

  /**
   * Rebuilds the progress from stored data, never throwing. Data of an unknown shape or version
   * gives no progress; an invalid entry is dropped alone, the others are kept.
   */
  static fromSnapshot(data: unknown): LearningProgress {
    try {
      if (!isRecord(data) || data.version !== LEARNING_PROGRESS_VERSION || !isRecord(data.levels)) {
        return LearningProgress.empty();
      }
      const levels = new Map<LayoutId, number>();
      for (const [layout, level] of Object.entries(data.levels)) {
        if (isLayoutId(layout) && isLevel(level)) {
          levels.set(layout, level);
        }
      }
      return new LearningProgress(levels);
    } catch {
      return LearningProgress.empty();
    }
  }

  /** Level 1 for a layout never practised. */
  levelOf(layout: LayoutId): number {
    return this.levels.get(layout) ?? FIRST_LEVEL;
  }

  /** A level that is not a positive integer is stored as level 1. */
  withLevel(layout: LayoutId, level: number): LearningProgress {
    const levels = new Map(this.levels);
    levels.set(layout, isLevel(level) ? level : FIRST_LEVEL);
    return new LearningProgress(levels);
  }

  toSnapshot(): LearningProgressSnapshot {
    const levels: Partial<Record<LayoutId, number>> = {};
    for (const layout of LAYOUT_IDS) {
      const level = this.levels.get(layout);
      if (level !== undefined) {
        levels[layout] = level;
      }
    }
    return { version: LEARNING_PROGRESS_VERSION, levels };
  }
}
