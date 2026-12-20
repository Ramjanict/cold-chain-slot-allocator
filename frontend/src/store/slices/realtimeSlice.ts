import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { LiveStreamEvent } from '@/lib/types';

export type SocketConnectionState = 'connecting' | 'connected' | 'disconnected';

interface RealtimeState {
  connectionState: SocketConnectionState;
  events: LiveStreamEvent[];
  lastEventAt: string | null;
}

const initialState: RealtimeState = {
  connectionState: 'connecting',
  events: [],
  lastEventAt: null,
};

export const realtimeSlice = createSlice({
  name: 'realtime',
  initialState,
  reducers: {
    setConnectionState(state, action: PayloadAction<SocketConnectionState>) {
      state.connectionState = action.payload;
    },
    pushEvent(state, action: PayloadAction<LiveStreamEvent>) {
      state.events = [action.payload, ...state.events].slice(0, 60);
      state.lastEventAt = action.payload.publishedAt;
    },
    clearEvents(state) {
      state.events = [];
    },
  },
});

export const { setConnectionState, pushEvent, clearEvents } = realtimeSlice.actions;
export default realtimeSlice.reducer;
