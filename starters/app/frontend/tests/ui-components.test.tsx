import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Table, Td } from '@/components/ui/table';
import { applyTheme, currentTheme, THEME_KEY } from '@/lib/theme';

function SheetHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Edit thing">
        <input aria-label="Thing name" />
      </Sheet>
    </>
  );
}

describe('ui pieces', () => {
  it('a busy button is disabled and says so', () => {
    render(<Button busy>Save</Button>);
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /save/i })).toHaveAttribute('aria-busy', 'true');
  });
  it('sheet: a labelled dialog, focus on the first field, Esc closes it and focus goes back', async () => {
    render(<SheetHarness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'Edit thing' })).toBeInTheDocument();
    expect(screen.getByLabelText('Thing name')).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden'); // the page behind does not scroll
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });
  it('confirm dialog: Cancel does nothing, the confirm button runs the action', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog open title="Delete it?" onConfirm={onConfirm} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Delete it?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it('states: loading is announced, error offers a retry, empty offers the next action', async () => {
    const retry = vi.fn();
    render(
      <>
        <LoadingState label="Loading things" />
        <ErrorState text="Broke" onRetry={retry} />
        <EmptyState title="Nothing here" action={<Button>Add one</Button>} />
      </>,
    );
    expect(screen.getByRole('status', { name: 'Loading things' })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add one' })).toBeInTheDocument();
  });
  it('table cells carry the labels the phone card layout shows', () => {
    render(
      <Table>
        <tbody>
          <tr>
            <Td primary>Ana</Td>
            <Td label="Email">ana@example.org</Td>
            <Td>actions</Td>
          </tr>
        </tbody>
      </Table>,
    );
    expect(screen.getByRole('table')).toHaveClass('table-cards');
    expect(screen.getByText('Ana')).toHaveAttribute('data-primary');
    expect(screen.getByText('ana@example.org')).toHaveAttribute('data-label', 'Email');
    expect(screen.getByText('actions')).not.toHaveAttribute('data-label');
  });
  it('theme: dark mode is a class on <html>, remembered per browser', () => {
    applyTheme('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(currentTheme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    applyTheme('light');
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
