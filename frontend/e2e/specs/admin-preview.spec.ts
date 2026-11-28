import { expect, test } from '@playwright/test';
import {
  type Locale,
  type PreviewCatalog,
  type PreviewItem,
  createRng,
  generateDemo,
  generateExercise,
  hashString,
  toPublicDemo,
} from '@murmeli/content';
import { routeAudio } from '../helpers/audio';
import { mockFamily, user } from '../helpers/family';
import { content } from '../helpers/learn-fixtures';
import { collectPageErrors } from '../helpers/mock-api';

/** The catalog the backend serves, made from the real curriculum the same way. */
function catalog(locale: Locale): PreviewCatalog {
  const curriculum = content();
  const local = (text: Partial<Record<Locale, string>>) => text[locale] ?? '';
  return {
    locale,
    tracks: curriculum.tracks
      .filter((track) => track.locales.includes(locale))
      .map((track) => ({
        id: track.id,
        title: local(track.title),
        worlds: track.worlds.map((world) => ({
          id: world.id,
          title: local(world.title),
          grade: world.grade,
          levels: world.levels.map((level) => ({
            id: level.id,
            title: local(level.title),
            demo: toPublicDemo(generateDemo(level, locale, curriculum)),
            failures: [],
            items: level.generators.map((spec, generator) => {
              const seed = hashString(`preview:${level.id}:${generator}`);
              const exercise = generateExercise(spec, createRng(seed), {
                locale,
                content: curriculum,
              });
              return {
                index: generator,
                type: exercise.type,
                prompt: exercise.prompt,
                payload: exercise.payload,
                source: { levelId: level.id, generator, seed },
                solution: exercise.solution.answer,
              } as PreviewItem;
            }),
          })),
        })),
      })),
  };
}

test.describe('admin preview', () => {
  test('renders every exercise type of the curriculum without errors', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'one long page is enough');
    test.setTimeout(120_000);
    const data = catalog('de-CH');
    const backend = await mockFamily(page, { gate: true, user: user({ role: 'admin' }) });
    backend.on('GET /api/admin/preview', { body: data });
    backend.on('POST /api/admin/preview/check', { body: { correct: true } });
    await routeAudio(page);
    const errors = collectPageErrors(page);

    await page.goto('/admin/preview');
    await expect(page.getByTestId('preview-summary')).toBeVisible();

    const types = new Set(
      data.tracks.flatMap((track) =>
        track.worlds.flatMap((world) =>
          world.levels.flatMap((level) => level.items.map((item) => item.type)),
        ),
      ),
    );
    for (const type of types) {
      await page.getByTestId('preview-type').click();
      await page.getByRole('option', { name: type, exact: true }).click();
      const card = page.locator(`mu-preview-card[data-type="${type}"]`).first();
      await expect(async () => {
        await page.locator('[data-level]').first().scrollIntoViewIfNeeded({ timeout: 1000 });
        await expect(card.locator('mu-exercise > *').first()).toBeVisible({ timeout: 1000 });
      }).toPass();
    }

    await page.getByTestId('preview-type').click();
    await page.getByRole('option', { name: 'Alle', exact: true }).click();
    const first = page.getByTestId('preview-card').first();
    await first.getByTestId('preview-solution').click();
    await first.getByTestId('preview-reset').click();
    await expect(first.getByTestId('preview-solution')).toHaveText(/Lösung zeigen/);

    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
    expect(backend.callsTo('POST', '/api/learn/levels')).toEqual([]);
  });
});
