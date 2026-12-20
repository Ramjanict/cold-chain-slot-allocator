'use client';

import React, { useEffect } from 'react';
import { Provider } from 'react-redux';
import { Toaster, toast } from 'sonner';
import { io } from 'socket.io-client';
import { store } from '@/store';
import { coldChainApi } from '@/store/api/coldChainApi';
import { pushEvent, setConnectionState } from '@/store/slices/realtimeSlice';
import { SOCKET_BASE_URL } from '@/lib/raw-api';
import type { LiveStreamEvent } from '@/lib/types';

function SocketBridge() {
  useEffect(() => {
    store.dispatch(setConnectionState('connecting'));

    const socket = io(`${SOCKET_BASE_URL}/events`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      store.dispatch(setConnectionState('connected'));
    });

    socket.on('disconnect', () => {
      store.dispatch(setConnectionState('disconnected'));
    });

    socket.on('connect_error', () => {
      store.dispatch(setConnectionState('disconnected'));
    });

    socket.on('connected', (payload: { message?: string; timestamp?: string }) => {
      store.dispatch(
        pushEvent({
          id: `sys-${Date.now()}`,
          eventType: 'socket.connected',
          payload: { message: payload?.message || 'Connected to real-time stream' },
          publishedAt: payload?.timestamp || new Date().toISOString(),
        }),
      );
    });

    socket.on('coldchain.event', (evt: LiveStreamEvent) => {
      store.dispatch(pushEvent(evt));

      // Keep Redux RTK Query cache synced automatically on live backend events
      store.dispatch(
        coldChainApi.util.invalidateTags([
          'Trucks',
          'Capacity',
          'Bookings',
          'Disruptions',
          'RescuePlans',
          'Audit',
          'Outbox',
        ]),
      );

      if (evt.eventType === 'disruption.created') {
        toast.error(`Disruption detected: ${String(evt.payload?.truckCode ?? '')}`, {
          description: String(evt.payload?.summary ?? ''),
        });
      } else if (evt.eventType === 'rescue.dispatched') {
        toast.success(`Rescue dispatched: ${String(evt.payload?.rescueTruckCode ?? '')}`);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return null;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <Provider store={store}>
      <SocketBridge />
      {children}
      <Toaster position="top-right" richColors closeButton />
    </Provider>
  );
}
