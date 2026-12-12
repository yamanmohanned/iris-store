import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { instagramConnectSchema, instagramFetchSchema } from '@iris/shared';
import { ApiZod, zod } from '../../common/zod.js';
import { Can, OwnerOnly } from '../auth/access.js';
import { INSTAGRAM_FETCH, InstagramService } from './instagram.service.js';

@ApiTags('instagram')
@Controller('admin/instagram')
class InstagramController {
  constructor(@Inject(InstagramService) private readonly instagram: InstagramService) {}

  @Get()
  @Can('products', 'edit')
  @ApiOperation({ summary: 'حالة الربط (بلا الرمز)' })
  status() {
    return this.instagram.status();
  }

  @Post('connection')
  @HttpCode(200)
  @OwnerOnly()
  @ApiZod(instagramConnectSchema)
  connect(@Body(zod(instagramConnectSchema)) body: { token: string }) {
    return this.instagram.connect(body.token);
  }

  @Delete('connection')
  @OwnerOnly()
  disconnect() {
    return this.instagram.disconnect();
  }

  @Get('media')
  @Can('products', 'edit')
  @ApiQuery({ name: 'after', required: false })
  media(@Query('after') after?: string) {
    return this.instagram.media(after);
  }

  @Post('fetch')
  @HttpCode(200)
  @Can('products', 'edit')
  @ApiOperation({ summary: 'تنزيل وسائط منشور إلى المتجر' })
  @ApiZod(instagramFetchSchema)
  fetch(@Body(zod(instagramFetchSchema)) body: { id: string; childIds: string[] }) {
    return this.instagram.fetchPost(body.id, body.childIds);
  }
}

@Module({
  controllers: [InstagramController],
  providers: [InstagramService, { provide: INSTAGRAM_FETCH, useValue: (...args: Parameters<typeof fetch>) => fetch(...args) }],
})
export class InstagramModule {}
