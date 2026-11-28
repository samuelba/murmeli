import type { PublicDemo, PublicExercise } from './api.ts';
import type { Locale } from './locale.ts';
import type { AnyAnswer, ItemSource } from './runtime/exercise.ts';
import type { CheckResult } from './runtime/types.ts';
import type { Grade } from './world.ts';

/** One generator of a level as an exercise, with its answer, for the admin preview. */
export type PreviewItem = PublicExercise & {
  readonly source: ItemSource;
  readonly solution: AnyAnswer;
};

/** A generator that threw instead of making an exercise: a content bug. */
export interface PreviewFailure {
  readonly generator: number;
  readonly message: string;
}

export interface PreviewLevel {
  readonly id: string;
  readonly title: string;
  readonly demo: PublicDemo;
  readonly items: readonly PreviewItem[];
  readonly failures: readonly PreviewFailure[];
}

export interface PreviewWorld {
  readonly id: string;
  readonly title: string;
  readonly grade: Grade;
  readonly levels: readonly PreviewLevel[];
}

export interface PreviewTrack {
  readonly id: string;
  readonly title: string;
  readonly worlds: readonly PreviewWorld[];
}

export interface PreviewCatalog {
  readonly locale: Locale;
  readonly tracks: readonly PreviewTrack[];
}

export type PreviewCheckResponse = CheckResult;
