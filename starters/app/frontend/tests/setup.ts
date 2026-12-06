import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Pages call the router; tests only need to see where they tried to go.
export const push = vi.fn();
export const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }), usePathname: () => '/dashboard' }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});
