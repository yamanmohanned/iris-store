import { type ArgumentMetadata, applyDecorators, type PipeTransform } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import { DomainError } from '@iris/shared';
import { z } from 'zod';

/** يتحقق من المدخل بمخطط Zod المشترك ويرمي أول رسالة خطأ (بالعربية) كما يعرضها المتجر. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown, _meta?: ArgumentMetadata): z.output<T> {
    const result = this.schema.safeParse(value && typeof value === 'object' ? value : {});
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    const status = (issue as { params?: { status?: number } }).params?.status ?? 400;
    throw new DomainError(issue.code === 'custom' ? issue.message : 'بيانات غير صالحة.', status);
  }
}

export const zod = <T extends z.ZodType>(schema: T) => new ZodPipe(schema);

export function toOpenApi(schema: z.ZodType): Record<string, unknown> {
  return z.toJSONSchema(schema, { io: 'input', target: 'openapi-3.0', unrepresentable: 'any' }) as Record<string, unknown>;
}

/** يوثّق جسم الطلب في Swagger من المخطط نفسه المستخدم في التحقق. */
export const ApiZod = (schema: z.ZodType) => applyDecorators(ApiBody({ schema: toOpenApi(schema) }));
