import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Audit & Outbox')
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ResponseMessage('Audit logs retrieved successfully')
  @ApiOperation({ summary: 'List immutable operational audit logs' })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'entityId', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'limit', required: false })
  listLogs(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('action') action?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.listAuditLogs({
      entityType,
      entityId,
      action,
      limit: limit ? parseInt(limit, 10) : 50,
    });
  }

  @Get('outbox')
  @ResponseMessage('Outbox events retrieved successfully')
  @ApiOperation({ summary: 'Inspect transactional outbox events and delivery status' })
  @ApiQuery({ name: 'pendingOnly', required: false })
  @ApiQuery({ name: 'limit', required: false })
  listOutbox(
    @Query('pendingOnly') pendingOnly?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.listOutboxEvents({
      pendingOnly: pendingOnly === 'true',
      limit: limit ? parseInt(limit, 10) : 50,
    });
  }
}
