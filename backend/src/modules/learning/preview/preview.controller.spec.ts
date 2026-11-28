import { PreviewController } from './preview.controller';
import type { PreviewService } from './preview.service';

describe('PreviewController', () => {
  const service = {
    catalog: jest.fn().mockReturnValue('catalog'),
    item: jest.fn().mockReturnValue('item'),
    check: jest.fn().mockReturnValue('check'),
  };
  const controller = new PreviewController(
    service as unknown as PreviewService,
  );
  const query = {
    locale: 'de-CH' as const,
    levelId: 'l1',
    generator: 1,
    seed: 7,
  };
  const source = { levelId: 'l1', generator: 1, seed: 7 };

  it('delegates to the service with the locale and the item source', () => {
    expect(controller.catalog({ locale: 'en-US' })).toBe('catalog');
    expect(service.catalog).toHaveBeenCalledWith('en-US');
    expect(controller.item(query)).toBe('item');
    expect(service.item).toHaveBeenCalledWith('de-CH', source);
    expect(controller.check({ ...query, answer: { value: 3 } })).toBe('check');
    expect(service.check).toHaveBeenCalledWith('de-CH', source, { value: 3 });
  });
});
