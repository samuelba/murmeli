import { HttpException } from '@nestjs/common';
import { type Generator, regenerateExercise } from '@murmeli/content';
import { type Curriculum, loadCurriculum } from '../content/curriculum';
import { PreviewService, previewSeed } from './preview.service';

function statusOf(run: () => unknown): number | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof HttpException ? error.getStatus() : undefined;
  }
  return undefined;
}

describe('PreviewService', () => {
  const curriculum = loadCurriculum(undefined);
  const service = new PreviewService(curriculum);
  const catalog = service.catalog('de-CH');
  const levels = catalog.tracks.flatMap((track) =>
    track.worlds.flatMap((world) => world.levels),
  );
  const firstLevel = curriculum.levelsFor('de-CH')[0];

  it('has one item per generator of every level of the locale', () => {
    const expected = curriculum
      .levelsFor('de-CH')
      .map((level) => [level.id, level.generators.length]);
    expect(levels.map((level) => [level.id, level.items.length])).toEqual(
      expected,
    );
  });

  it('only has the tracks of the locale', () => {
    const ids = catalog.tracks.map((track) => track.id);
    expect(ids).toContain('reading-de');
    expect(ids).not.toContain('reading-en');
    expect(
      service.catalog('en-US').tracks.map((track) => track.id),
    ).not.toContain('reading-de');
  });

  it('gives every item its source, prompt and solution, and every level a demo', () => {
    for (const level of levels) {
      expect(level.demo.steps.length).toBeGreaterThan(0);
      level.items.forEach((item, generator) => {
        expect(item.index).toBe(generator);
        expect(item.source).toEqual({
          levelId: level.id,
          generator,
          seed: previewSeed(level.id, generator),
        });
        expect(item.prompt.text).not.toBe('');
        expect(item.solution).toBeDefined();
      });
    }
  });

  it('builds the catalog of a locale once', () => {
    expect(service.catalog('de-CH')).toBe(catalog);
    expect(new PreviewService(curriculum).catalog('de-CH')).toEqual(catalog);
  });

  it('lists a generator that throws as a failure and keeps the others', () => {
    const track = curriculum.tracksFor('de-CH')[0];
    const world = track.worlds[0];
    const level = world.levels[0];
    const broken = {
      ...level.generators[0],
      params: null,
    } as unknown as Generator;
    const fake = Object.create(curriculum) as Curriculum;
    fake.tracksFor = () => [
      {
        ...track,
        worlds: [
          {
            ...world,
            levels: [{ ...level, generators: [broken, ...level.generators] }],
          },
        ],
      },
    ];
    const [previewed] = new PreviewService(fake).catalog('de-CH').tracks[0]
      .worlds[0].levels;
    expect(previewed.failures).toEqual([
      { generator: 0, message: expect.any(String) },
    ]);
    expect(previewed.items.map((item) => item.source.generator)).toEqual(
      level.generators.map((_, index) => index + 1),
    );
  });

  it('makes the item of a seed again, the same way a run does', () => {
    const source = { levelId: firstLevel.id, generator: 0, seed: 1234 };
    const item = service.item('de-CH', source);
    const exercise = regenerateExercise(
      { [firstLevel.id]: { level: firstLevel } },
      source,
      { locale: 'de-CH', content: curriculum.content },
    );
    expect(item).toMatchObject({
      type: exercise?.type,
      prompt: exercise?.prompt,
      payload: exercise?.payload,
      solution: exercise?.solution.answer,
      source,
    });
  });

  it('checks answers against the solution', () => {
    const item = levels
      .flatMap((level) => level.items)
      .find((candidate) => candidate.type === 'add-sub')!;
    const solution = item.solution as { value: number };
    expect(service.check('de-CH', item.source, solution)).toEqual({
      correct: true,
    });
    const wrong = service.check('de-CH', item.source, {
      value: solution.value + 1,
    });
    expect(wrong.correct).toBe(false);
  });

  it('refuses an answer of the wrong shape', () => {
    const { source } = levels[0].items[0];
    expect(statusOf(() => service.check('de-CH', source, 'nope'))).toBe(400);
  });

  it('refuses unknown levels, levels of another locale and unknown generators', () => {
    expect(
      statusOf(() =>
        service.item('de-CH', { levelId: 'nope', generator: 0, seed: 1 }),
      ),
    ).toBe(404);
    const english = curriculum
      .levelsFor('en-US')
      .find((level) => !curriculum.levelFor(level.id, 'de-CH'));
    expect(
      statusOf(() =>
        service.item('de-CH', { levelId: english!.id, generator: 0, seed: 1 }),
      ),
    ).toBe(404);
    expect(
      statusOf(() =>
        service.item('de-CH', {
          levelId: firstLevel.id,
          generator: firstLevel.generators.length,
          seed: 1,
        }),
      ),
    ).toBe(400);
  });
});
