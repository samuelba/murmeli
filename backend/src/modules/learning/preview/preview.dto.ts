import { Type } from 'class-transformer';
import { type Locale, LOCALES } from '@murmeli/content';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LEVEL_ID_PATTERN } from '../content/curriculum';

const MAX_SEED = 2 ** 32 - 1;
const MAX_GENERATOR = 99;

export class PreviewCatalogQuery {
  @IsIn(LOCALES)
  locale: Locale;
}

export class PreviewItemQuery extends PreviewCatalogQuery {
  @IsString()
  @MaxLength(100)
  @Matches(LEVEL_ID_PATTERN)
  levelId: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_GENERATOR)
  generator: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_SEED)
  seed: number;
}

export class PreviewCheckDto extends PreviewItemQuery {
  @IsDefined()
  answer: unknown;
}
