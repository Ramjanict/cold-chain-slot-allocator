import { configureStore } from '@reduxjs/toolkit';
import { coldChainApi } from './api/coldChainApi';
import realtimeReducer from './slices/realtimeSlice';

export const store = configureStore({
  reducer: {
    [coldChainApi.reducerPath]: coldChainApi.reducer,
    realtime: realtimeReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(coldChainApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
