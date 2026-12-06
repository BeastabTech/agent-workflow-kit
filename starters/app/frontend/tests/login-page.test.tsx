import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '@/app/login/page';
import { ApiError } from '@/lib/api-client';

const login = vi.fn();
vi.mock('@/components/providers/auth-provider', () => ({ useAuth: () => ({ user: null, loading: false, login }) }));

describe('login page', () => {
  it('sends what was typed to login', async () => {
    login.mockResolvedValue(undefined);
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText(/email/i), 'admin@example.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(login).toHaveBeenCalledWith('admin@example.com', 'Password123!');
  });
  it('shows the backend message when login fails and lets the user try again', async () => {
    login.mockRejectedValue(new ApiError(401, 'Wrong email or password'));
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText(/email/i), 'a@example.org');
    await userEvent.type(screen.getByLabelText(/password/i), 'nope');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
    expect(screen.getByRole('button', { name: /sign in/i })).toBeEnabled();
  });
});
