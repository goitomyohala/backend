import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { QuotationsService } from './quotations.service';
import { CreateQuoteRequestDto } from './dto/create-quote-request.dto';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

@Controller('quote-requests')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: { fileSize: MAX_ATTACHMENT_BYTES },
    }),
  )
  @HttpCode(201)
  create(
    @Body() dto: CreateQuoteRequestDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (file && file.size > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException('Attachment exceeds the 10 MB limit');
    }
    return this.quotations.createQuoteRequest(dto, file);
  }
}
