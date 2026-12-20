import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Bookings & Atomic Allocation')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Create an atomic single-truck or split-shipment booking with strict idempotency & deadlock-free locking',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Unique key per logical ERP shipment request to prevent double-booking on retry',
  })
  async createBooking(
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.bookingsService.createBooking(dto, idempotencyKey);
    res.status(result.statusCode);
    if (result.replayed) {
      res.setHeader('X-Idempotency-Replay', 'true');
    }
    const message = result.replayed
      ? 'Booking replayed from idempotency cache'
      : result.body.isSplitShipment
        ? 'Split-shipment booking confirmed atomically'
        : 'Booking confirmed successfully';
    return {
      __envelopeMessage: message,
      __envelopeData: result.body,
    };
  }

  @Get()
  @ResponseMessage('Bookings retrieved successfully')
  @ApiOperation({ summary: 'List all shipments and their pallet allocations' })
  listBookings() {
    return this.bookingsService.listBookings();
  }

  @Get(':id')
  @ResponseMessage('Booking details retrieved successfully')
  @ApiOperation({ summary: 'Get booking details including occupied route segments' })
  getBooking(@Param('id', ParseUUIDPipe) id: string) {
    return this.bookingsService.getBookingById(id);
  }

  @Post(':id/cancel')
  @ResponseMessage('Booking cancelled and capacity released successfully')
  @ApiOperation({ summary: 'Cancel booking and atomically release all reserved capacity buckets' })
  cancelBooking(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string },
  ) {
    return this.bookingsService.cancelBooking(id, body?.reason);
  }
}
