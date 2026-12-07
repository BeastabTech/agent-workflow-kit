import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UsersPage from '@/app/dashboard/users/page';
import type { User } from '@/lib/types/api';

const row = (n: number, role: User['role'] = 'USER'): User => ({ id: `id${n}`, email: `u${n}@example.org`, name: `User ${n}`, role, isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });

const api = vi.hoisted(() => ({ listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), deleteUser: vi.fn() }));
vi.mock('@/lib/api-client', async (original) => ({ ...(await original<typeof import('@/lib/api-client')>()), apiClient: api }));

let current: User = row(1, 'ADMIN');
vi.mock('@/components/providers/auth-provider', () => ({ useAuth: () => ({ user: current, loading: false }) }));

function show() {
  // A fresh cache per test, without retries, so a failing call fails at once.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><UsersPage /></QueryClientProvider>);
}

describe('users page', () => {
  beforeEach(() => {
    current = row(1, 'ADMIN');
    api.listUsers.mockResolvedValue({ items: [row(1, 'ADMIN'), row(2)], nextCursor: null });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('tells a plain user the page is for admins and loads nothing', () => {
    current = row(2);
    show();
    expect(screen.getByText(/admins only/i)).toBeInTheDocument();
    expect(api.listUsers).not.toHaveBeenCalled();
  });
  it('lists users for an admin', async () => {
    show();
    expect(await screen.findByText('u2@example.org')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3); // header + 2 users
  });
  it('adds a user and reloads the list', async () => {
    api.createUser.mockResolvedValue(row(3));
    show();
    await screen.findByText('u2@example.org');
    await userEvent.type(screen.getByLabelText(/name/i), 'New One');
    await userEvent.type(screen.getByLabelText(/email/i), 'new@example.org');
    await userEvent.type(screen.getByLabelText(/password/i), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: /add user/i }));
    expect(api.createUser).toHaveBeenCalledWith({ name: 'New One', email: 'new@example.org', password: 'Password123!', role: 'USER' }, expect.any(String)); // + an idempotency key
    expect(api.listUsers.mock.calls.length).toBeGreaterThan(1);
  });
  it('changes a role and deletes a user, but offers neither on the admin\'s own row', async () => {
    api.updateUser.mockResolvedValue(row(2, 'ADMIN'));
    api.deleteUser.mockResolvedValue(null);
    show();
    const other = (await screen.findByText('u2@example.org')).closest('tr') as HTMLElement;
    await userEvent.selectOptions(within(other).getByRole('combobox'), 'ADMIN');
    expect(api.updateUser).toHaveBeenCalledWith('id2', { role: 'ADMIN' });
    await userEvent.click(within(other).getByRole('button', { name: /delete/i }));
    expect(api.deleteUser).toHaveBeenCalledWith('id2');

    const own = screen.getByText('u1@example.org').closest('tr') as HTMLElement;
    expect(within(own).queryByRole('combobox')).toBeNull();
    expect(within(own).queryByRole('button', { name: /delete/i })).toBeNull();
  });
  it('loads the next page with the cursor from the last answer', async () => {
    api.listUsers.mockResolvedValueOnce({ items: [row(1, 'ADMIN')], nextCursor: 'c1' }).mockResolvedValueOnce({ items: [row(2)], nextCursor: null });
    show();
    await userEvent.click(await screen.findByRole('button', { name: /load more/i }));
    expect(await screen.findByText('u2@example.org')).toBeInTheDocument();
    expect(api.listUsers).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c1' }));
    expect(screen.queryByRole('button', { name: /load more/i })).toBeNull();
  });
  it('shows the backend message when adding fails', async () => {
    const { ApiError } = await import('@/lib/api-client');
    api.createUser.mockRejectedValue(new ApiError(409, 'Already exists'));
    show();
    await screen.findByText('u2@example.org');
    await userEvent.type(screen.getByLabelText(/name/i), 'Dup');
    await userEvent.type(screen.getByLabelText(/email/i), 'u2@example.org');
    await userEvent.type(screen.getByLabelText(/password/i), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: /add user/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Already exists');
  });
});
