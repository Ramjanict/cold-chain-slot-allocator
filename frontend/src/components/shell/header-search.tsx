'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

/**
 * Isolated Client Component for global command search routing in the top header.
 */
export function HeaderSearch() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    if (q.startsWith('trk')) router.push('/fleet');
    else if (q.startsWith('shp') || q.startsWith('erp')) router.push('/bookings');
    else if (q.startsWith('dsr') || q.includes('alert') || q.includes('fail')) {
      router.push('/disruptions');
    } else router.push('/audit');
  };

  return (
    <form onSubmit={handleSearch} className="flex-1 max-w-md relative">
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search shipments, trucks, or routes..."
        className="w-full h-10 rounded-xl bg-slate-100/90 border border-slate-200/70 pl-10 pr-4 text-[13px] text-slate-700 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
      />
    </form>
  );
}
