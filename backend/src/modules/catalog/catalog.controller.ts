import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { ListProductsDto } from './dto/list-products.dto';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('products')
  list(@Query() query: ListProductsDto) {
    return this.catalog.list(query);
  }

  @Get('products/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.findOne(id);
  }

  @Get('categories')
  categories() {
    return this.catalog.categories();
  }
}
