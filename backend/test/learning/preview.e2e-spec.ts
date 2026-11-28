import type { NestExpressApplication } from '@nestjs/platform-express';
import { type Agent, uniqueEmail } from '../support/client';
import { createE2eApp, describeWithDb } from '../support/e2e-app';
import { adminClient, parentClient } from '../support/flows';

interface CatalogBody {
  tracks: {
    id: string;
    worlds: {
      levels: {
        id: string;
        items: {
          type: string;
          solution: unknown;
          source: { levelId: string; generator: number; seed: number };
        }[];
      }[];
    }[];
  }[];
}

describeWithDb('Admin preview (e2e)', () => {
  let app: NestExpressApplication;
  let admin: Agent;

  beforeAll(async () => {
    app = await createE2eApp();
    admin = await adminClient(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps parents out', async () => {
    const parent = await parentClient(app, uniqueEmail('preview'));
    await parent
      .get('/api/admin/preview')
      .query({ locale: 'de-CH' })
      .expect(403);
  });

  it('serves every exercise, makes items again and checks answers', async () => {
    const { body } = await admin
      .get('/api/admin/preview')
      .query({ locale: 'de-CH' })
      .expect(200);
    const catalog = body as CatalogBody;
    expect(catalog.tracks.map((track) => track.id)).toContain('reading-de');
    const item = catalog.tracks[0].worlds[0].levels[0].items[0];

    const again = await admin
      .get('/api/admin/preview/item')
      .query({ locale: 'de-CH', ...item.source })
      .expect(200);
    expect(again.body).toEqual(item);

    await admin
      .post('/api/admin/preview/check')
      .send({ locale: 'de-CH', ...item.source, answer: item.solution })
      .expect(200)
      .expect(({ body: result }) => expect(result).toEqual({ correct: true }));
    await admin
      .post('/api/admin/preview/check')
      .send({ locale: 'de-CH', ...item.source, answer: 'nope' })
      .expect(400);
  });

  it('validates the item source', async () => {
    await admin
      .get('/api/admin/preview')
      .query({ locale: 'fr-FR' })
      .expect(400);
    await admin
      .get('/api/admin/preview/item')
      .query({
        locale: 'de-CH',
        levelId: 'no-such-level',
        generator: 0,
        seed: 1,
      })
      .expect(404);
    await admin
      .get('/api/admin/preview/item')
      .query({ locale: 'de-CH', levelId: 'Bad Id', generator: 0, seed: 1 })
      .expect(400);
    await admin
      .get('/api/admin/preview/item')
      .query({ locale: 'de-CH', levelId: 'x', generator: 0, seed: -1 })
      .expect(400);
  });
});
