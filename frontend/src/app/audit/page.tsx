'use client';

import React, { useState } from 'react';
import { ClipboardList, Send, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useGetAuditLogsQuery, useGetOutboxEventsQuery } from '@/store/api/coldChainApi';
import { cn, formatDateTime, shortId } from '@/lib/utils';
import type { AuditLogEntry } from '@/lib/types';

function getActionBadgeVariant(
  action: string,
): 'success' | 'destructive' | 'warning' | 'info' | 'secondary' {
  if (action.includes('CONFLICT') || action.includes('REJECTED') || action.includes('DISRUPTION')) {
    return 'destructive';
  }
  if (action.includes('APPROVED') || action.includes('CONFIRMED') || action.includes('RESCUED')) {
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

export default function AuditPage() {
  const [entityFilter, setEntityFilter] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const { data: auditRes } = useGetAuditLogsQuery(
    { entityType: entityFilter || undefined, limit: 150 },
    { pollingInterval: 8000 },
  );
  const { data: outboxRes } = useGetOutboxEventsQuery(
    { pendingOnly, limit: 150 },
    { pollingInterval: 8000 },
  );

  const logs = auditRes?.data ?? [];
  const outbox = outboxRes?.data ?? [];
  const activeLog = selectedLog ?? logs[0] ?? null;

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coldchain-audit-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${logs.length} audit log records`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
            Audit Logs
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            View immutable system activity, conflict attempts, and transactional outbox events.
          </p>
        </div>
        <Button onClick={handleExport} size="sm" className="bg-blue-600 hover:bg-blue-700 rounded-xl">
          <Download className="h-3.5 w-3.5" />
          Export Logs
        </Button>
      </div>

      <Tabs defaultValue="audit">
        <TabsList className="bg-white border border-slate-200 shadow-sm">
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
                  <CardDescription>Click any row to inspect structured JSON metadata</CardDescription>
                </div>
                <Select
                  className="w-40 h-8 text-xs"
                  value={entityFilter}
                  onChange={(e) => setEntityFilter(e.target.value)}
                >
                  <option value="">All Entities</option>
                  <option value="SHIPMENT">SHIPMENT</option>
                  <option value="DISRUPTION">DISRUPTION</option>
                  <option value="RESCUE_PLAN">RESCUE_PLAN</option>
                  <option value="TRUCK">TRUCK</option>
                  <option value="JOURNEY">JOURNEY</option>
                </Select>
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
                    {logs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-12 text-slate-400">
                          No audit entries yet. Create a booking or run the Stress Simulator to populate logs.
                        </TableCell>
                      </TableRow>
                    ) : (
                      logs.map((log) => (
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
                            <Badge variant={getActionBadgeVariant(log.action)} className="font-mono text-[10px]">
                              {log.action}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-700">
                            {log.entityType}
                            <span className="text-slate-400 ml-1">#{shortId(log.entityId)}</span>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-600">
                            {log.actorRef}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Right-Hand Details Inspector (exact match to Image #2 Audit Logs Details panel!) */}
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
                  Polled by BullMQ worker using <code className="font-mono">FOR UPDATE SKIP LOCKED</code>
                </CardDescription>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pendingOnly}
                  onChange={(e) => setPendingOnly(e.target.checked)}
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
                  {outbox.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-slate-400">
                        No outbox events found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    outbox.map((evt) => (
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
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
