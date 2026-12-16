import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  CustomizationApprovalStatus,
  CustomizationAttachmentKind,
} from './order-customization.entity';

export const MAX_CUSTOMIZATION_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB

export const ALLOWED_CUSTOMIZATION_MIME_TYPES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
  'application/postscript',
]);

export class OrderCustomizationAttachmentDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: CustomizationAttachmentKind })
  kind: CustomizationAttachmentKind;

  @ApiProperty()
  originalFileName: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  sizeBytes: number;

  @ApiProperty()
  sha256: string;

  @ApiProperty()
  uploadedByUserId: string;

  @ApiProperty()
  createdAt: Date;
}

export class OrderLineCustomizationItemInputDto {
  @ApiPropertyOptional({
    description:
      'UUID existente si se edita una personalización ya guardada (conserva sus archivos adjuntos)',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID('4')
  id?: string | null;

  @ApiProperty()
  @IsUUID('4')
  techniqueId: string;

  @ApiProperty()
  @IsUUID('4')
  locationId: string;

  @ApiPropertyOptional({ example: '10.00', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(16)
  widthCm?: string | null;

  @ApiPropertyOptional({ example: '12.50', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Transform(({ value }) =>
    value === undefined || value === null ? null : String(value),
  )
  @IsString()
  @MaxLength(16)
  heightCm?: string | null;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9999)
  printCount?: number;

  @ApiPropertyOptional({
    description:
      'Número de unidad específica (1..N) cuando los diseños difieren por unidad; null si aplica a todas las unidades',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9999)
  unitIndex?: number | null;

  @ApiPropertyOptional({
    enum: CustomizationApprovalStatus,
    default: CustomizationApprovalStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(CustomizationApprovalStatus)
  approvalStatus?: CustomizationApprovalStatus;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class SaveOrderLineCustomizationsDto {
  @ApiProperty({ type: [OrderLineCustomizationItemInputDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderLineCustomizationItemInputDto)
  customizations: OrderLineCustomizationItemInputDto[];
}

export class UpdateCustomizationApprovalDto {
  @ApiProperty({ enum: CustomizationApprovalStatus })
  @IsEnum(CustomizationApprovalStatus)
  approvalStatus: CustomizationApprovalStatus;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class UploadCustomizationAttachmentDto {
  @ApiProperty({ enum: CustomizationAttachmentKind })
  @IsEnum(CustomizationAttachmentKind)
  kind: CustomizationAttachmentKind;
}

export class OrderLineCustomizationDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  orderId: string;

  @ApiProperty()
  orderLineId: string;

  @ApiProperty()
  sequenceNumber: number;

  @ApiProperty()
  techniqueId: string;

  @ApiProperty()
  techniqueNameSnapshot: string;

  @ApiProperty()
  locationId: string;

  @ApiProperty()
  locationNameSnapshot: string;

  @ApiPropertyOptional({ nullable: true })
  widthCm: string | null;

  @ApiPropertyOptional({ nullable: true })
  heightCm: string | null;

  @ApiProperty()
  printCount: number;

  @ApiPropertyOptional({ nullable: true })
  unitIndex: number | null;

  @ApiProperty({ enum: CustomizationApprovalStatus })
  approvalStatus: CustomizationApprovalStatus;

  @ApiPropertyOptional({ nullable: true })
  approvedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  approvedByUserId: string | null;

  @ApiPropertyOptional({ nullable: true })
  notes: string | null;

  @ApiPropertyOptional({ nullable: true })
  productionBatchRef: string | null;

  @ApiProperty()
  dtfReady: boolean;

  @ApiProperty({ type: [OrderCustomizationAttachmentDto] })
  attachments: OrderCustomizationAttachmentDto[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class ProductCustomizationRuleDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  techniqueId: string;

  @ApiProperty()
  techniqueName: string;

  @ApiProperty()
  locationId: string;

  @ApiProperty()
  locationName: string;

  @ApiPropertyOptional({ nullable: true })
  minWidthCm: string | null;

  @ApiPropertyOptional({ nullable: true })
  maxWidthCm: string | null;

  @ApiPropertyOptional({ nullable: true })
  minHeightCm: string | null;

  @ApiPropertyOptional({ nullable: true })
  maxHeightCm: string | null;

  @ApiPropertyOptional({ nullable: true })
  dimensionNotes: string | null;
}
