'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Compass, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { API_BASE_URL, SOCKET_BASE_URL } from '@/lib/raw-api';

interface ServiceLinkItem {
  service: string;
  url: string;
  kind: 'internal' | 'external' | 'websocket';
  href?: string;
}

export function ServiceLinksDialog() {
  const [open, setOpen] = useState(false);
  const [frontendOrigin, setFrontendOrigin] = useState('http://localhost:3000');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      setFrontendOrigin(window.location.origin);
    }
  }, []);

  const links = useMemo<ServiceLinkItem[]>(() => {
    const apiBase = API_BASE_URL.replace(/\/+$/, '');
    const backendOrigin = apiBase.replace(/\/api\/v1$/, '');
    const socketOrigin = SOCKET_BASE_URL.replace(/\/+$/, '');
    const wsUrl = `${socketOrigin.replace(/^http/, 'ws')}/events`;

    return [
      {
        service: 'Operations Dashboard (Frontend)',
        url: frontendOrigin,
        href: '/',
        kind: 'internal',
      },
      {
        service: 'Concurrency & Stress Proof Lab',
        url: `${frontendOrigin}/simulator`,
        href: '/simulator',
        kind: 'internal',
      },
      {
        service: 'Backend REST API (/api/v1)',
        url: apiBase,
        href: apiBase,
        kind: 'external',
      },
      {
        service: 'Swagger / OpenAPI Docs',
        url: `${backendOrigin}/api/docs`,
        href: `${backendOrigin}/api/docs`,
        kind: 'external',
      },
      {
        service: 'Health Check',
        url: `${apiBase}/health`,
        href: `${apiBase}/health`,
        kind: 'external',
      },
      {
        service: 'Socket.IO Real-Time Stream',
        url: wsUrl,
        kind: 'websocket',
      },
    ];
  }, [frontendOrigin]);

  const handleCopy = async (service: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(service);
      window.setTimeout(() => setCopiedKey((prev) => (prev === service ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          title="Quick navigation to all service URLs"
          className="h-9 rounded-xl px-2.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700"
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Service URLs</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Service URLs &amp; Quick Navigation</DialogTitle>
          <DialogDescription>
            Direct links to the frontend console, stress lab, REST API, Swagger docs, health check, and real-time WebSocket stream.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto rounded-xl border border-slate-200/90">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">URL</th>
                <th className="px-3 py-2.5 text-right">Copy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {links.map((item) => {
                const isCopied = copiedKey === item.service;
                return (
                  <tr key={item.service} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {item.service}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px]">
                      {item.kind === 'internal' && item.href ? (
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          className="text-blue-600 hover:text-blue-800 hover:underline break-all"
                        >
                          {item.url}
                        </Link>
                      ) : item.kind === 'external' && item.href ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 hover:underline break-all"
                        >
                          <span>{item.url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-600 break-all">{item.url}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Copy ${item.service} URL`}
                        title={`Copy ${item.url}`}
                        onClick={() => handleCopy(item.service, item.url)}
                        className="h-7 w-7 text-slate-500 hover:text-slate-900"
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
