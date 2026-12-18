import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { ListProductsDto } from './dto/list-products.dto';

const MAX_ATTRIBUTE_FILTERS = 10;
import {
  CreateProductDto,
  CreateVariantDto,
  UpdateProductDto,
  UpdateVariantDto,
} from './dto/product.dto';

const withVariants = {
  category: { select: { id: true, name: true } },
  variants: { orderBy: { sku: 'asc' } },
} satisfies Prisma.ProductInclude;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&');

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListProductsDto) {
    const variantWhere = this.variantFilter(query);
    const where: Prisma.ProductWhereInput = {
      variants: { some: variantWhere },
      ...(query.category && { category: { name: query.category } }),
      ...(query.search && {
        OR: [
          {
            name: { contains: escapeLike(query.search), mode: 'insensitive' },
          },
          {
            description: {
              contains: escapeLike(query.search),
              mode: 'insensitive',
            },
          },
        ],
      }),
    };

    const [total, items] = await Promise.all([
      this.prisma.product.count({ where }),
      this.page(query, where, variantWhere),
    ]);

    return { items, total, page: query.page, limit: query.limit };
  }

  categories() {
    return this.prisma.category.findMany({ orderBy: { name: 'asc' } });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: withVariants,
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  create({ category, variants, ...data }: CreateProductDto) {
    return this.handle(() =>
      this.prisma.product.create({
        data: {
          ...data,
          category: this.categoryByName(category),
          variants: { create: variants },
        },
        include: withVariants,
      }),
    );
  }

  update(id: string, { category, ...data }: UpdateProductDto) {
    return this.handle(() =>
      this.prisma.product.update({
        where: { id },
        data: {
          ...data,
          ...(category && { category: this.categoryByName(category) }),
        },
        include: withVariants,
      }),
    );
  }

  addVariant(productId: string, data: CreateVariantDto) {
    return this.handle(() =>
      this.prisma.variant.create({
        data: { ...data, product: { connect: { id: productId } } },
      }),
    );
  }

  updateVariant(id: string, { expectedStock, ...data }: UpdateVariantDto) {
    if (data.stock !== undefined && expectedStock === undefined) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'expectedStock is required when stock is changed',
      });
    }

    return this.handle(async () => {
      if (data.stock === undefined) {
        return this.prisma.variant.update({ where: { id }, data });
      }

      return this.prisma.$transaction(async (tx) => {
        const { count } = await tx.variant.updateMany({
          where: { id, stock: expectedStock },
          data,
        });
        const variant = await tx.variant.findUnique({ where: { id } });
        if (!variant) throw new NotFoundException('Variant not found');
        if (count === 0) {
          throw new ConflictException({
            code: 'STOCK_CHANGED',
            message: 'The stock has changed since it was loaded',
            details: { stock: variant.stock },
          });
        }
        return variant;
      });
    });
  }

  async removeVariant(id: string) {
    await this.handle(() => this.prisma.variant.delete({ where: { id } }));
  }

  private async page(
    query: ListProductsDto,
    where: Prisma.ProductWhereInput,
    variantWhere: Prisma.VariantWhereInput,
  ) {
    const skip = (query.page - 1) * query.limit;
    const take = query.limit;

    if (query.sort === 'price_asc' || query.sort === 'price_desc') {
      const direction = query.sort === 'price_asc' ? 'asc' : 'desc';
      const groups = await this.prisma.variant.groupBy({
        by: ['productId'],
        where: { ...variantWhere, product: where },
        orderBy: [{ _min: { price: direction } }, { productId: 'asc' }],
        skip,
        take,
      });
      const ids = groups.map((g) => g.productId);
      const products = await this.prisma.product.findMany({
        where: { id: { in: ids } },
        include: withVariants,
      });
      return products.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }

    return this.prisma.product.findMany({
      where,
      include: withVariants,
      orderBy: [
        query.sort === 'name' ? { name: 'asc' } : { createdAt: 'desc' },
        { id: 'asc' },
      ],
      skip,
      take,
    });
  }

  private variantFilter(query: ListProductsDto): Prisma.VariantWhereInput {
    const filters = Object.entries(query.attributes ?? {});
    if (filters.length > MAX_ATTRIBUTE_FILTERS) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `At most ${MAX_ATTRIBUTE_FILTERS} attribute filters are allowed`,
      });
    }
    const attributes = filters.map(([key, value]) => {
      if (typeof value !== 'string') {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Attribute filters must be strings',
        });
      }
      return { attributes: { path: [key], equals: value } };
    });

    return {
      price: { gte: query.minPrice, lte: query.maxPrice },
      ...(query.inStock && { stock: { gt: 0 } }),
      AND: attributes,
    };
  }

  private categoryByName(name: string) {
    return { connectOrCreate: { where: { name }, create: { name } } };
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException({
            code: 'SKU_TAKEN',
            message: 'A variant with this SKU already exists',
          });
        }
        if (error.code === 'P2003') {
          throw new ConflictException({
            code: 'IN_USE',
            message: 'This record is referenced by other data',
          });
        }
        if (error.code === 'P2025') throw new NotFoundException();
      }
      throw error;
    }
  }
}
