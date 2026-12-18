import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

function hasNullByte(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000');
  if (Array.isArray(value)) return value.some(hasNullByte);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, item]) => hasNullByte(key) || hasNullByte(item),
    );
  }
  return false;
}

@Injectable()
export class NoNullBytesPipe implements PipeTransform {
  transform(value: unknown) {
    if (hasNullByte(value)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Text must not contain NUL characters',
      });
    }
    return value;
  }
}
