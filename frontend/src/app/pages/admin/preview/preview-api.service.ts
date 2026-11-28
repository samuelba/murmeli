import { Injectable, inject } from '@angular/core';
import type {
  ItemSource,
  PreviewCatalog,
  PreviewCheckResponse,
  PreviewItem,
} from '@murmeli/content';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/http/api.service';
import type { Language } from '../../../core/i18n/languages';
import type { AnyAnswer } from '../../../learn/learn.models';

export type { ItemSource, PreviewCatalog, PreviewCheckResponse, PreviewItem };
export type { PreviewFailure, PreviewLevel, PreviewTrack, PreviewWorld } from '@murmeli/content';

/** The admin preview of every exercise (`/api/admin/preview`); nothing is stored. */
@Injectable({ providedIn: 'root' })
export class PreviewApi {
  private readonly api = inject(ApiService);

  catalog(locale: Language): Promise<PreviewCatalog> {
    return firstValueFrom(this.api.get<PreviewCatalog>('admin/preview', { locale }));
  }

  item(locale: Language, source: ItemSource): Promise<PreviewItem> {
    return firstValueFrom(
      this.api.get<PreviewItem>('admin/preview/item', { locale, ...sourceParams(source) }),
    );
  }

  check(locale: Language, source: ItemSource, answer: AnyAnswer): Promise<PreviewCheckResponse> {
    return firstValueFrom(
      this.api.post<PreviewCheckResponse>('admin/preview/check', {
        locale,
        ...sourceParams(source),
        answer,
      }),
    );
  }
}

function sourceParams({ levelId, generator, seed }: ItemSource) {
  return { levelId, generator, seed };
}
