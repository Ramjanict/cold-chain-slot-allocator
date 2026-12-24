'use client';

import React, { useMemo, useState } from 'react';
import { ClipboardList, Send } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import CommonSelect from '@/components/common-select';
import { ExportJsonButton } from '@/components/export-json-button';
import { PageHeader } from '@/components/page-header';
import { InlineSyncBadge } from '@/components/page-skeletons';
import { DataTablePagination } from '@/components/data-table-pagination';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useGetAuditLogsQuery,
  useGetOutboxEventsQuery,
} from '@/store/api/coldChainApi';
import { cn, formatDateTime, shortId } from '@/lib/utils';
import type { AuditLogEntry, OutboxEventEntry } from '@/lib/types';

function getActionBadgeVariant(
  action: string,
): 'success' | 'destructive' | 'warning' | 'info' | 'secondary' {
  if (
    action.includes('CONFLICT') ||
    action.includes('REJECTED') ||
    action.includes('DISRUPTION')
  ) {
    return 'destructive';
  }
  if (
    action.includes('APPROVED') ||
    action.includes('CONFIRMED') ||
    action.includes('RESCUED')
  ) {
    return 'success';
  }
  if (action.includes('OVERRIDDEN') || action.includes('CANCELLED')) {
    return 'warning';
  }
  if (action.includes('RESCUE_PLAN')) {
    return 'info';
  }
  return 'secondary';
}

const ENTITY_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Entities' },
  { value: 'SHIPMENT', label: 'SHIPMENT' },
  { value: 'DISRUPTION', label: 'DISRUPTION' },
  { value: 'RESCUE_PLAN', label: 'RESCUE_PLAN' },
  { value: 'TRUCK', label: 'TRUCK' },
  { value: 'JOURNEY', label: 'JOURNEY' },
] as const;

const AUDIT_PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

interface AuditClientProps {
  initialLogs: AuditLogEntry[];
  initialOutbox: OutboxEventEntry[];
}

export function AuditClient({ initialLogs, initialOutbox }: AuditClientProps) {
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [outboxPage, setOutboxPage] = useState(1);
  const [outboxPageSize, setOutboxPageSize] = useState<number>(10);

  const { data: auditRes, isFetching: fetchingAudit } = useGetAuditLogsQuery(
    { entityType: entityFilter === 'ALL' ? undefined : entityFilter, limit: 150 },
    { pollingInterval: 8000 },
  );
  const { data: outboxRes, isFetching: fetchingOutbox } = useGetOutboxEventsQuery(
    { pendingOnly, limit: 150 },
    { pollingInterval: 8000 },
  );

  const logs =
    auditRes?.data ?? (entityFilter === 'ALL' ? initialLogs : []);
  const outbox =
    outboxRes?.data ??
    (pendingOnly ? initialOutbox.filter((e) => !e.publishedAt) : initialOutbox);

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedLogs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, currentPage, pageSize]);

  const totalOutboxPages = Math.max(1, Math.ceil(outbox.length / outboxPageSize));
  const currentOutboxPage = Math.min(outboxPage, totalOutboxPages);
  const pagedOutbox = useMemo(() => {
    const start = (currentOutboxPage - 1) * outboxPageSize;
    return outbox.slice(start, start + outboxPageSize);
  }, [outbox, currentOutboxPage, outboxPageSize]);

  const activeLog = selectedLog ?? pagedLogs[0] ?? logs[0] ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Logs"
        description="View immutable system activity, conflict attempts, and transactional outbox events."
        actions={
          <>
            {(fetchingAudit || fetchingOutbox) && <InlineSyncBadge label="Syncing" />}
            <ExportJsonButton
              label="Export Logs"
              filenamePrefix="coldchain-audit-logs"
              payload={logs}
              successMessage={`Exported ${logs.length} audit log records`}
            />
          </>
        }
      />

      <Tabs defaultValue="audit">
        <TabsList>
          <TabsTrigger value="audit" className="gap-1.5">
            <ClipboardList className="h-3.5 w-3.5" />
            Audit Logs ({logs.length})
          </TabsTrigger>
          <TabsTrigger value="outbox" className="gap-1.5">
            <Send className="h-3.5 w-3.5" />
            Transactional Outbox ({outbox.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="audit">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <Card className="xl:col-span-8 cold-card">
              <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>System Activity</CardTitle>
                  <CardDescription>
                    Click any row to inspect structured JSON metadata
                  </CardDescription>
                </div>
                <CommonSelect
                  className="w-40 h-8 text-xs"
                  value={entityFilter}
                  onValueChange={(value) => {
                    setEntityFilter(value);
                    setPage(1);
                    setSelectedLog(null);
                  }}
                  item={ENTITY_FILTER_OPTIONS}
                  aria-label="Filter audit logs by entity"
                />
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Entity</TableHead>
                      <TableHead>Actor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedLogs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-12 text-slate-400">
                          No audit entries yet. Create a booking or run the Stress Simulator to populate logs.
                        </TableCell>
                      </TableRow>
                    ) : (
                      pagedLogs.map((log) => (
                        <TableRow
                          key={log.id}
                          onClick={() => setSelectedLog(log)}
                          className={cn(
                            'cursor-pointer',
                            activeLog?.id === log.id && 'bg-blue-50/70 hover:bg-blue-50',
                          )}
                        >
                          <TableCell className="whitespace-nowrap font-mono text-[11px] text-slate-500">
                            {formatDateTime(log.createdAt)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={getActionBadgeVariant(log.action)}
                              className="font-mono text-[10px]"
                            >
                              {log.action}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-700">
                            {log.entityType}
                            <span className="text-slate-400 ml-1">
                              #{shortId(log.entityId)}
                            </span>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-600">
                            {log.actorRef}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
                <DataTablePagination
                  currentPage={currentPage}
                  totalItems={logs.length}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  pageSizeOptions={AUDIT_PAGE_SIZE_OPTIONS}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  itemLabel="logs"
                />
              </CardContent>
            </Card>

            <Card className="xl:col-span-4 cold-card h-fit">
              <CardHeader className="pb-3">
                <CardTitle>Details</CardTitle>
                <CardDescription>Selected immutable audit record</CardDescription>
              </CardHeader>
              <CardContent>
                {!activeLog ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Select an audit row to view details.
                  </p>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-y-2 border-b border-slate-100 pb-3">
                      <span className="text-slate-400 font-medium">Action</span>
                      <span className="col-span-2 font-mono font-semibold text-slate-900 break-all">
                        {activeLog.action}
                      </span>
                      <span className="text-slate-400 font-medium">Entity</span>
                      <span className="col-span-2 font-mono text-slate-700 break-all">
                        {activeLog.entityType} ({shortId(activeLog.entityId)})
                      </span>
                      <span className="text-slate-400 font-medium">Time</span>
                      <span className="col-span-2 font-mono text-slate-700">
                        {formatDateTime(activeLog.createdAt)}
                      </span>
                      <span className="text-slate-400 font-medium">Actor</span>
                      <span className="col-span-2 font-mono text-slate-700">
                        {activeLog.actorRef}
                      </span>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        Metadata Payload
                      </p>
                      <pre className="rounded-xl bg-slate-950 text-slate-100 p-3 text-[11px] font-mono overflow-auto max-h-[260px]">
                        {JSON.stringify(activeLog.metadata ?? {}, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="outbox">
          <Card className="cold-card">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>outbox_events</CardTitle>
                <CardDescription>
                  Polled by BullMQ worker using{' '}
                  <code className="font-mono">FOR UPDATE SKIP LOCKED</code>
                </CardDescription>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pendingOnly}
                  onChange={(e) => {
                    setPendingOnly(e.target.checked);
                    setOutboxPage(1);
                  }}
                />
                Pending only
              </label>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Created</TableHead>
                    <TableHead>Event Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Attempts</TableHead>
                    <TableHead>Payload</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedOutbox.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-slate-400">
                        No outbox events found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    pagedOutbox.map((evt) => (
                      <TableRow key={evt.id}>
                        <TableCell className="whitespace-nowrap font-mono text-[11px] text-slate-500">
                          {formatDateTime(evt.createdAt)}
                        </TableCell>
                        <TableCell className="font-mono font-semibold text-blue-700 text-[11px]">
                          {evt.eventType}
                        </TableCell>
                        <TableCell>
                          <Badge variant={evt.publishedAt ? 'success' : 'warning'}>
                            {evt.publishedAt ? 'PUBLISHED' : 'PENDING'}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-slate-600">
                          {evt.attempts}
                        </TableCell>
                        <TableCell className="max-w-[380px]">
                          <code className="block truncate font-mono text-[10px] text-slate-500">
                            {JSON.stringify(evt.payload)}
                          </code>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              <DataTablePagination
                currentPage={currentOutboxPage}
                totalItems={outbox.length}
                pageSize={outboxPageSize}
                onPageChange={setOutboxPage}
                pageSizeOptions={AUDIT_PAGE_SIZE_OPTIONS}
                onPageSizeChange={(size) => {
                  setOutboxPageSize(size);
                  setOutboxPage(1);
                }}
                itemLabel="events"
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
