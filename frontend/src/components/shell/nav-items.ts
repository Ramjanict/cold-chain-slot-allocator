import {
  AlertTriangle,
  BarChart3,
  Boxes,
  BrainCircuit,
  ClipboardList,
  Home,
  Package,
  Truck,
  Zap,
} from 'lucide-react';
import type React from 'react';

export interface NavItemConfig {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  alertBadge?: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { href: '/', label: 'Operations Dashboard', icon: Home },
  { href: '/bookings', label: 'Bookings', icon: Boxes },
  { href: '/fleet', label: 'Fleet & Trucks', icon: Truck },
  { href: '/shipments', label: 'Shipments', icon: Package },
  {
    href: '/disruptions',
    label: 'Emergency Center',
    icon: AlertTriangle,
    alertBadge: true,
  },
  { href: '/rescue-planner', label: 'AI Rescue Planner', icon: BrainCircuit },
  { href: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { href: '/simulator', label: 'Stress Simulator', icon: Zap },
  { href: '/audit', label: 'Audit Logs', icon: ClipboardList },
];
