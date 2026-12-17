import { ApiOkResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import {
  CategoryResponse,
  ProductPageResponse,
  ProductResponse,
} from './dto/catalog.response';
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { ListProductsDto } from './dto/list-products.dto';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @ApiOkResponse({ type: ProductPageResponse })
  @Get('products')
  list(@Query() query: ListProductsDto) {
    return this.catalog.list(query);
  }

  @ApiOkResponse({ type: ProductResponse })
  @Get('products/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.findOne(id);
  }

  @ApiOkResponse({ type: [CategoryResponse] })
  @Get('categories')
  categories() {
    return this.catalog.categories();
  }
}

export type CatalogContract = [
  Assert<Returns<CatalogService['list'], ProductPageResponse>>,
  Assert<Returns<CatalogService['findOne'], ProductResponse>>,
  Assert<Returns<CatalogService['categories'], CategoryResponse[]>>,
];
