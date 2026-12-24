import { AnalyticsEventType } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const ENTITY_TYPES = ['service', 'project', 'blog_post', 'page'] as const;

export class TrackEventDto {
  @IsEnum(AnalyticsEventType)
  type: AnalyticsEventType;

  @IsString()
  @MaxLength(2048)
  @Matches(/^\/(?!\/)/, { message: 'path must be a relative URL path' })
  path: string;

  @IsOptional()
  @IsIn(ENTITY_TYPES)
  entityType?: (typeof ENTITY_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  entitySlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  medium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  campaign?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  referrer?: string;
}
