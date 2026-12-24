import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ContentStatus } from '@prisma/client';

export class ContentStatusDto {
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;
}

export class SlugDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;
}

export class OrderDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;
}

export class FeaturedDto {
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}

export class AuditActorDto {
  @IsOptional()
  @IsUUID()
  actorId?: string;
}

export { MinLength };
