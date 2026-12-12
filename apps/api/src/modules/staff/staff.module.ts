import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { staffSchema, type StaffFields } from '@iris/shared';
import { ApiZod, zod } from '../../common/zod.js';
import { OwnerOnly } from '../auth/access.js';
import { StaffService } from './staff.service.js';

@ApiTags('staff')
@OwnerOnly()
@Controller('admin/staff')
class StaffController {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}

  @Get()
  list() {
    return this.staff.list();
  }

  @Post()
  @HttpCode(200)
  @ApiZod(staffSchema)
  create(@Body(zod(staffSchema)) body: StaffFields) {
    return this.staff.create(body);
  }

  @Patch(':id')
  @ApiZod(staffSchema)
  update(@Param('id') id: string, @Body(zod(staffSchema)) body: StaffFields) {
    return this.staff.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.staff.remove(id);
  }
}

@Module({ controllers: [StaffController], providers: [StaffService] })
export class StaffModule {}
