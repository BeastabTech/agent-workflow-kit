'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/lib/api-client';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  // useState keeps one cache for the life of the page instead of a new one on every render.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Retrying helps with a network blip, never with "not allowed" or "not found".
            retry: (failures, error) => failures < 2 && !(error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500),
          },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
