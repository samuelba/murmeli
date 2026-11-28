import { Injectable, Logger } from '@nestjs/common';
import {
  type GeneratedExercise,
  type GenerateOptions,
  type ItemSource,
  type Level,
  type Locale,
  type PreviewCatalog,
  type PreviewCheckResponse,
  type PreviewFailure,
  type PreviewItem,
  type PreviewLevel,
  checkAnswer,
  createRng,
  generateDemo,
  generateExercise,
  hashString,
  parseAnswer,
  toPublicDemo,
} from '@murmeli/content';
import { Curriculum, localize } from '../content/curriculum';
import { invalidField, levelNotFound } from '../learning.errors';

export function previewSeed(levelId: string, generator: number): number {
  return hashString(`preview:${levelId}:${generator}`);
}

/**
 * Every exercise of the curriculum for the admin preview page. Stateless:
 * nothing is stored, and an item is made again from its source on each call.
 * Items use a fixed seed per generator, not a run's seeds and variety rules.
 */
@Injectable()
export class PreviewService {
  private readonly logger = new Logger(PreviewService.name);
  private readonly catalogs = new Map<Locale, PreviewCatalog>();

  constructor(private readonly curriculum: Curriculum) {}

  catalog(locale: Locale): PreviewCatalog {
    let catalog = this.catalogs.get(locale);
    if (!catalog) {
      catalog = this.buildCatalog(locale);
      this.catalogs.set(locale, catalog);
    }
    return catalog;
  }

  item(locale: Locale, source: ItemSource): PreviewItem {
    return toPreviewItem(this.exercise(locale, source), source);
  }

  check(
    locale: Locale,
    source: ItemSource,
    rawAnswer: unknown,
  ): PreviewCheckResponse {
    const exercise = this.exercise(locale, source);
    const parsed = parseAnswer(exercise.type, rawAnswer);
    if (!parsed.success) {
      throw invalidField('answer', 'answer does not fit the exercise');
    }
    return checkAnswer(exercise.solution, parsed.answer);
  }

  private buildCatalog(locale: Locale): PreviewCatalog {
    return {
      locale,
      tracks: this.curriculum.tracksFor(locale).map((track) => ({
        id: track.id,
        title: localize(track.title, locale),
        worlds: track.worlds.map((world) => ({
          id: world.id,
          title: localize(world.title, locale),
          grade: world.grade,
          levels: world.levels.map((level) => this.previewLevel(level, locale)),
        })),
      })),
    };
  }

  private previewLevel(level: Level, locale: Locale): PreviewLevel {
    const options = this.options(locale);
    const items: PreviewItem[] = [];
    const failures: PreviewFailure[] = [];
    level.generators.forEach((_, generator) => {
      const source = {
        levelId: level.id,
        generator,
        seed: previewSeed(level.id, generator),
      };
      try {
        items.push(toPreviewItem(generate(level, source, options), source));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`${level.id} generator ${generator}: ${message}`);
        failures.push({ generator, message });
      }
    });
    return {
      id: level.id,
      title: localize(level.title, locale),
      demo: toPublicDemo(generateDemo(level, locale, this.curriculum.content)),
      items,
      failures,
    };
  }

  private exercise(locale: Locale, source: ItemSource): GeneratedExercise {
    const ref = this.curriculum.levelFor(source.levelId, locale);
    if (!ref) {
      throw levelNotFound();
    }
    if (source.generator >= ref.level.generators.length) {
      throw invalidField('generator', 'generator is not part of this level');
    }
    return generate(ref.level, source, this.options(locale));
  }

  private options(locale: Locale): GenerateOptions {
    return { locale, content: this.curriculum.content };
  }
}

function generate(
  level: Level,
  source: ItemSource,
  options: GenerateOptions,
): GeneratedExercise {
  return generateExercise(
    level.generators[source.generator],
    createRng(source.seed),
    options,
  );
}

function toPreviewItem(
  exercise: GeneratedExercise,
  source: ItemSource,
): PreviewItem {
  return {
    index: source.generator,
    type: exercise.type,
    prompt: exercise.prompt,
    payload: exercise.payload,
    source,
    solution: exercise.solution.answer,
  } as PreviewItem;
}
