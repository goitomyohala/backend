import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateQuoteRequestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  company?: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsUUID()
  serviceId: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  projectTitle: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  budgetRange?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timeline?: string;

  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  message: string;

  /** Honeypot — must stay empty. Bots fill it, humans never see it. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}
