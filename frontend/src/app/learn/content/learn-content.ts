import { Injectable, inject } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { Language } from '../../core/i18n/languages';
import type { HintKey } from '../learn.models';
import data from './learn-content.json';

export const FEEDBACK_KINDS = [
  'correct',
  'almost',
  'try_again',
  'encourage',
  'hint',
  'solution',
  'level_done',
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

type Localized = Partial<Record<Language, string>>;

const PICTURES: Readonly<Record<string, Localized>> = data.pictures;
const HINT_TEXTS: Readonly<Record<string, Localized>> = data.hints;
const FEEDBACK: Readonly<Record<string, Partial<Record<FeedbackKind, readonly string[]>>>> =
  data.feedback;

const PICTURE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Only catalog-shaped ids become a URL; anything else renders an empty image. */
export function pictureUrl(id: string): string {
  return PICTURE_ID.test(id) ? `/pictures/${id}.svg` : 'data:,';
}

const MONEY_FILE = /^money\/[a-z0-9]+(?:-[a-z0-9]+)*\.svg$/;

/** A coin or note picture (`money/<denomination>.svg` of the payload). */
export function moneyUrl(file: string): string {
  return MONEY_FILE.test(file) ? `/pictures/${file}` : 'data:,';
}

export function pictureWord(id: string, language: Language): string {
  const words = PICTURES[id];
  return words?.[language] ?? words?.['en-US'] ?? words?.['de-CH'] ?? id;
}

/** The picture a word names in a language (the reverse of `pictureWord`), if any. */
export function pictureIdForWord(word: string, language: Language): string | null {
  const entry = Object.entries(PICTURES).find(([, words]) => words[language] === word);
  return entry?.[0] ?? null;
}

export function hintText(key: HintKey | string, language: Language): string | null {
  return HINT_TEXTS[key]?.[language] ?? null;
}

export function feedbackPhrases(kind: FeedbackKind, language: Language): readonly string[] {
  return FEEDBACK[language]?.[kind] ?? [];
}

/** Every feedback phrase and hint text a kid may hear, tagged with where it comes from. */
export function spokenPhrases(language: Language): { key: string; text: string }[] {
  return [
    ...FEEDBACK_KINDS.flatMap((kind) =>
      feedbackPhrases(kind, language).map((text) => ({ key: `feedback.${kind}`, text })),
    ),
    ...Object.keys(HINT_TEXTS).flatMap((key) => {
      const text = hintText(key, language);
      return text ? [{ key: `hint.${key}`, text }] : [];
    }),
  ];
}

/**
 * Words, hints and feedback phrases from `@murmeli/content`, copied by `npm run content:sync`
 * so the texts match the audio manifest exactly.
 */
@Injectable({ providedIn: 'root' })
export class LearnContent {
  private readonly language = inject(LanguageService).language;

  word(pictureId: string): string {
    return pictureWord(pictureId, this.language());
  }

  pictureFor(word: string): string | null {
    return pictureIdForWord(word, this.language());
  }

  hint(key: HintKey | string | null | undefined): string | null {
    return key ? hintText(key, this.language()) : null;
  }

  phrase(kind: FeedbackKind, random: () => number = Math.random): string {
    const phrases = feedbackPhrases(kind, this.language());
    return phrases[Math.floor(random() * phrases.length)] ?? '';
  }

  /** Every phrase the player may say after an answer. */
  phrases(): string[] {
    return (['correct', 'try_again', 'solution'] as const).flatMap((kind) => [
      ...feedbackPhrases(kind, this.language()),
    ]);
  }
}
