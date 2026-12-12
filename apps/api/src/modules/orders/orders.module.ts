import { Body, Controller, Get, Headers, HttpCode, Inject, Module, Param, ParseIntPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DomainError, type NewOrderInput, orderInputSchema, orderStatusSchema, type OrderStatus, trackOrderSchema } from '@iris/shared';
import type { Request } from 'express';
import { clientIp } from '../../common/client.js';
import { ApiZod, zod } from '../../common/zod.js';
import { Can, Public } from '../auth/access.js';
import { OrdersService } from './orders.service.js';

const IDEMPOTENCY = /^[A-Za-z0-9-]{16,80}$/;

@ApiTags('orders')
@Controller('orders')
class PublicOrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Public()
  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'إنشاء طلب (الدفع عند الاستلام)، مع حجز المخزون' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'معرّف عشوائي لمحاولة الشراء يمنع تكرار الطلب' })
  @ApiZod(orderInputSchema)
  async create(@Body() body: unknown, @Req() req: Request, @Headers('idempotency-key') key?: string) {
    await this.orders.checkCreateRate(clientIp(req));
    const input: NewOrderInput = zod(orderInputSchema).transform(body);
    return { order: await this.orders.create(input, key && IDEMPOTENCY.test(key) ? key : null) };
  }

  @Public()
  @Post('track')
  @HttpCode(200)
  @ApiOperation({ summary: 'تتبع طلب برقمه ورقم الهاتف' })
  @ApiZod(trackOrderSchema)
  async track(@Body() body: unknown, @Req() req: Request) {
    await this.orders.checkTrackRate(clientIp(req));
    const { id, phone } = zod(trackOrderSchema).transform(body);
    return { order: await this.orders.track(id, phone) };
  }
}

@ApiTags('orders (admin)')
@Controller('admin/orders')
class AdminOrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get()
  @Can('orders', 'view')
  async list() {
    return { orders: await this.orders.list() };
  }

  @Get(':id')
  @Can('orders', 'view')
  async get(@Param('id', ParseIntPipe) id: number) {
    return { order: await this.orders.get(id) };
  }

  @Patch(':id/status')
  @Can('orders', 'edit')
  @ApiZod(orderStatusSchema)
  async status(@Param('id', ParseIntPipe) id: number, @Body(zod(orderStatusSchema)) body: { status: OrderStatus }) {
    if (id < 1 || id > 2_147_483_647) throw new DomainError('الطلب غير موجود.', 404);
    return { order: await this.orders.setStatus(id, body.status) };
  }
}

@Module({ controllers: [PublicOrdersController, AdminOrdersController], providers: [OrdersService], exports: [OrdersService] })
export class OrdersModule {}
