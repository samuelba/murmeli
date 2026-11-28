import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import type {
  PreviewCatalog,
  PreviewCheckResponse,
  PreviewItem,
} from '@murmeli/content';
import { AdminOnly } from '../../auth/decorators/auth.decorators';
import {
  PreviewCatalogQuery,
  PreviewCheckDto,
  PreviewItemQuery,
} from './preview.dto';
import { PreviewService } from './preview.service';

/** Every exercise for the admin preview page. Nothing here is stored. */
@AdminOnly()
@Controller('admin/preview')
export class PreviewController {
  constructor(private readonly preview: PreviewService) {}

  @Get()
  catalog(@Query() query: PreviewCatalogQuery): PreviewCatalog {
    return this.preview.catalog(query.locale);
  }

  @Get('item')
  item(@Query() query: PreviewItemQuery): PreviewItem {
    return this.preview.item(query.locale, sourceOf(query));
  }

  @Post('check')
  @HttpCode(200)
  check(@Body() dto: PreviewCheckDto): PreviewCheckResponse {
    return this.preview.check(dto.locale, sourceOf(dto), dto.answer);
  }
}

function sourceOf({ levelId, generator, seed }: PreviewItemQuery) {
  return { levelId, generator, seed };
}
