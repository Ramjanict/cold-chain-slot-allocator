import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTempRange(min: number, max: number): string {
  return `${min}°C to ${max}°C`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

export function getZoneBadgeClass(code?: string): string {
  switch (code?.toUpperCase()) {
    case 'FROZEN':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'CHILLED':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'COOL':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function getStatusBadgeClass(status?: string): string {
  switch (status?.toUpperCase()) {
    case 'ACTIVE':
    case 'CONFIRMED':
    case 'RESCUED':
    case 'DISPATCHED':
    case 'APPROVED':
    case 'COMPLETED':
    case 'OK':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'IN_TRANSIT':
    case 'RESERVED':
    case 'SCHEDULED':
    case 'RESCUE_PROPOSED':
    case 'RESCUE_DISPATCHED':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'OPEN':
    case 'TRIAGING':
    case 'PENDING':
    case 'MEDIUM':
    case 'MAINTENANCE':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'DISRUPTED':
    case 'AFFECTED':
    case 'CRITICAL':
    case 'HIGH':
    case 'REJECTED':
    case 'CANCELLED':
    case 'FAILED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'SUPERSEDED':
    case 'RELEASED':
    case 'INACTIVE':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}
