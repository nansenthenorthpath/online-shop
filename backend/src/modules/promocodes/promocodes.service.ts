import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { allocateDiscount } from './allocate-discount';
import { calculateDiscount } from './calculate-discount';
import { CreatePromocodeDto, UpdatePromocodeDto } from './dto/promocode.dto';

const withCategories = {
  categories: { include: { category: true } },
} satisfies Prisma.PromocodeInclude;

type PromocodeWithCategories = Prisma.PromocodeGetPayload<{
  include: typeof withCategories;
}>;

export type PromocodeLine = { categoryId: string; lineTotal: number };

@Injectable()
export class PromocodesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.promocode.findMany({
      include: withCategories,
      orderBy: { code: 'asc' },
    });
  }

  async create({ categories = [], ...dto }: CreatePromocodeDto) {
    const data = {
      ...dto,
      code: dto.code.toUpperCase(),
      startsAt: new Date(dto.startsAt),
      endsAt: new Date(dto.endsAt),
    };
    this.assertRules(data);
    const categoryIds = await this.categoryIds(categories);

    return this.handle(() =>
      this.prisma.promocode.create({
        data: {
          ...data,
          categories: {
            create: categoryIds.map((categoryId) => ({ categoryId })),
          },
        },
        include: withCategories,
      }),
    );
  }

  async update(id: string, { categories, ...dto }: UpdatePromocodeDto) {
    const current = await this.prisma.promocode.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Promocode not found');

    const data = {
      ...dto,
      code: dto.code?.toUpperCase(),
      startsAt: dto.startsAt ? new Date(dto.startsAt) : current.startsAt,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : current.endsAt,
    };
    this.assertRules({
      type: dto.type ?? current.type,
      value: dto.value ?? current.value,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
    });
    if ((dto.totalLimit ?? current.totalLimit) < current.usedCount) {
      throw this.invalid('totalLimit cannot be lower than the used count');
    }
    const categoryIds = categories && (await this.categoryIds(categories));

    return this.handle(() =>
      this.prisma.promocode.update({
        where: { id },
        data: {
          ...data,
          ...(categoryIds && {
            categories: {
              deleteMany: {},
              create: categoryIds.map((categoryId) => ({ categoryId })),
            },
          }),
        },
        include: withCategories,
      }),
    );
  }

  async findApplicable(code: string, lines: PromocodeLine[]) {
    const promocode = await this.prisma.promocode.findUnique({
      where: { code: code.toUpperCase() },
      include: withCategories,
    });
    if (!promocode) {
      throw new NotFoundException({
        code: 'PROMOCODE_NOT_FOUND',
        message: 'Promocode not found',
      });
    }
    this.evaluate(promocode, lines);
    return promocode.id;
  }

  async preview(id: string, lines: PromocodeLine[]) {
    const promocode = await this.prisma.promocode.findUniqueOrThrow({
      where: { id },
      include: withCategories,
    });

    try {
      return {
        code: promocode.code,
        valid: true,
        discount: this.evaluate(promocode, lines).discount,
      };
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      const { code, message } = error.getResponse() as {
        code: string;
        message: string;
      };
      return {
        code: promocode.code,
        valid: false,
        discount: 0,
        error: { code, message },
      };
    }
  }

  evaluate(promocode: PromocodeWithCategories, lines: PromocodeLine[]) {
    const now = new Date();
    if (now < promocode.startsAt || now > promocode.endsAt) {
      throw this.reject('PROMOCODE_INACTIVE', 'Promocode is not active now');
    }
    if (promocode.usedCount >= promocode.totalLimit) {
      throw this.reject(
        'PROMOCODE_LIMIT_REACHED',
        'Promocode usage limit is reached',
      );
    }

    const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
    if (subtotal < promocode.minOrderAmount) {
      throw this.reject(
        'PROMOCODE_MIN_AMOUNT',
        'Order amount is below the promocode minimum',
      );
    }

    const allowed = new Set(promocode.categories.map((c) => c.categoryId));
    const eligible = lines.map((line) =>
      allowed.size === 0 || allowed.has(line.categoryId) ? line.lineTotal : 0,
    );
    const eligibleSubtotal = eligible.reduce((sum, value) => sum + value, 0);
    if (eligibleSubtotal === 0) {
      throw this.reject(
        'PROMOCODE_NOT_APPLICABLE',
        'Promocode does not apply to these items',
      );
    }

    const discount = calculateDiscount(eligibleSubtotal, {
      type: promocode.type,
      value: promocode.value,
    });
    return { discount, lineDiscounts: allocateDiscount(eligible, discount) };
  }

  private assertRules(data: {
    type: string;
    value: number;
    startsAt: Date;
    endsAt: Date;
  }) {
    if (data.type === 'PERCENT' && data.value > 100) {
      throw this.invalid('Percent value cannot exceed 100');
    }
    if (data.endsAt <= data.startsAt) {
      throw this.invalid('endsAt must be after startsAt');
    }
  }

  private async categoryIds(names: string[]) {
    const unique = [...new Set(names)];
    const found = await this.prisma.category.findMany({
      where: { name: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw this.invalid('One or more categories do not exist');
    }
    return found.map((category) => category.id);
  }

  private invalid(message: string) {
    return new BadRequestException({ code: 'VALIDATION_ERROR', message });
  }

  private reject(code: string, message: string) {
    return new ConflictException({ code, message });
  }

  private async handle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.reject('PROMOCODE_EXISTS', 'This code already exists');
      }
      throw error;
    }
  }
}
