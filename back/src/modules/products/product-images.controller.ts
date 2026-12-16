import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { maxProductImageBytes } from './product-image-content';
import {
  ProductImageCoverDto,
  ProductImageFieldsDto,
  ProductImageQueryDto,
  ProductImageUploadDto,
} from './product-image.dto';
import { ProductImagesService } from './product-images.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });
const scope = ({ user }: Request, productId: string) => ({
  userId: user.id,
  tenantId: user.tenantId,
  productId,
});

@ApiTags('Imágenes de producto')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products/:productId/images')
export class ProductImagesController {
  constructor(private readonly images: ProductImagesService) {}

  @Get()
  list(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Query() query: ProductImageQueryDto,
  ) {
    return this.images.list(scope(req, productId), query);
  }

  @Get('cover')
  cover(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Query() query: ProductImageCoverDto,
  ) {
    return this.images.cover(scope(req, productId), query.variantId);
  }

  @Get(':id/content')
  @ApiProduces('image/webp')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async content(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
  ) {
    const bytes = await this.images.binary(
      scope(req, productId),
      id,
      'content',
    );
    return new StreamableFile(bytes, {
      type: 'image/webp',
      disposition: 'inline',
    });
  }

  @Get(':id/preview')
  @ApiProduces('image/webp')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async preview(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
  ) {
    const bytes = await this.images.binary(
      scope(req, productId),
      id,
      'preview',
    );
    return new StreamableFile(bytes, {
      type: 'image/webp',
      disposition: 'inline',
    });
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ProductImageUploadDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: maxProductImageBytes,
        files: 1,
        fields: 4,
        fieldSize: 1024,
        parts: 6,
      },
    }),
  )
  upload(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: ProductImageFieldsDto,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return this.images.upload(scope(req, productId), fields, file?.buffer);
  }

  @Patch(':id')
  update(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: ProductImageFieldsDto,
  ) {
    return this.images.update(scope(req, productId), id, fields);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
  ) {
    return this.images.remove(scope(req, productId), id);
  }
}
