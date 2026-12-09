'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, Trash2, UserPlus, Users } from 'lucide-react';
import { useRef, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Page, PageHeader, Panel } from '@/components/ui/card';
import { ErrorText, Field, Input, Select } from '@/components/ui/input';
import { ConfirmDialog, Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';
import { apiClient, errorMessage } from '@/lib/api-client';
import type { CreateUserRequest, User, UserRole } from '@/lib/types/api';

const PAGE_SIZE = 20;
const emptyForm: CreateUserRequest = { name: '', email: '', password: '', role: 'USER' };
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The pattern for a data screen: one query for the list, one mutation per action, and after every
 * successful action "invalidate" the list so it is read again from the backend. The screen never
 * edits its own copy of the data, so it cannot disagree with the database.
 * Every state is drawn: loading, error with retry, empty with the next action, and the data.
 */
export default function UsersPage() {
  const { user: me } = useAuth();
  const isAdmin = me?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [toDelete, setToDelete] = useState<User | null>(null);
  // One key per user to be added. Sent with every attempt for that user, so a double click or a
  // retry cannot create two; a new key is made only after a success.
  const idempotencyKey = useRef(crypto.randomUUID());

  const users = useInfiniteQuery({
    queryKey: ['users'],
    enabled: isAdmin, // a plain user would only get a 403
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiClient.listUsers({ limit: PAGE_SIZE, cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor ?? undefined, // undefined = no more pages
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const create = useMutation({
    mutationFn: (body: CreateUserRequest) => apiClient.createUser(body, idempotencyKey.current),
    onSuccess: () => {
      idempotencyKey.current = crypto.randomUUID();
      setForm(emptyForm);
      setAdding(false);
      return reload();
    },
  });
  const changeRole = useMutation({ mutationFn: (v: { id: string; role: UserRole }) => apiClient.updateUser(v.id, { role: v.role }), onSuccess: reload });
  const remove = useMutation({
    mutationFn: (id: string) => apiClient.deleteUser(id),
    onSuccess: () => {
      setToDelete(null);
      return reload();
    },
  });

  if (!isAdmin) {
    return (
      <Page width="mid">
        <EmptyState icon={ShieldAlert} title="Admins only" text="Ask an admin if you need to manage users." />
      </Page>
    );
  }

  const rows = users.data?.pages.flatMap((page) => page.items) ?? [];
  const actionError = changeRole.error ?? remove.error;
  const openAdd = () => {
    create.reset();
    setAdding(true);
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Admin"
        title="Users"
        description="Everyone who can sign in. Admins can add people, change roles and remove accounts."
        actions={
          <Button onClick={openAdd}>
            <UserPlus size={16} aria-hidden />
            Add user
          </Button>
        }
      />

      <Panel flush title="All users" subtitle={users.isSuccess ? `${rows.length}${users.hasNextPage ? '+' : ''} shown` : undefined} icon={Users}>
        {actionError && (
          <div className="p-4 pb-0">
            <ErrorText>{errorMessage(actionError)}</ErrorText>
          </div>
        )}
        {users.isLoading ? (
          <LoadingState rows={4} label="Loading users" />
        ) : users.isError ? (
          <ErrorState text={errorMessage(users.error)} onRetry={() => users.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title="No users yet" text="Add the first person who should sign in." action={<Button onClick={openAdd}>Add user</Button>} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Joined</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isMe = u.id === me?.id; // the backend refuses demoting or deleting yourself; do not offer it
                return (
                  <tr key={u.id} className="transition-colors md:hover:bg-sunken/50">
                    <Td primary>
                      <span className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-bold uppercase text-accent">{u.name.slice(0, 2)}</span>
                        {u.name}
                        {isMe && <Badge tone="info">You</Badge>}
                      </span>
                    </Td>
                    <Td label="Email" className="break-all text-muted">
                      {u.email}
                    </Td>
                    <Td label="Role">
                      {isMe ? (
                        <Badge tone="accent">{u.role === 'ADMIN' ? 'Admin' : 'User'}</Badge>
                      ) : (
                        <Select aria-label={`Role of ${u.name}`} value={u.role} disabled={changeRole.isPending} onChange={(e) => changeRole.mutate({ id: u.id, role: e.target.value as UserRole })} className="w-auto min-w-28">
                          <option value="USER">User</option>
                          <option value="ADMIN">Admin</option>
                        </Select>
                      )}
                    </Td>
                    <Td label="Joined" className="text-muted">
                      {day(u.createdAt)}
                    </Td>
                    <Td className="text-right">
                      {!isMe && (
                        <Button variant="danger" size="icon" aria-label={`Delete ${u.name}`} onClick={() => setToDelete(u)}>
                          <Trash2 size={16} aria-hidden />
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {users.hasNextPage && (
          <div className="border-t border-line p-4 text-center">
            <Button variant="ghost" busy={users.isFetchingNextPage} onClick={() => users.fetchNextPage()}>
              Load more
            </Button>
          </div>
        )}
      </Panel>

      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title="Add user"
        description="They can sign in right away with this email and password."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-user" busy={create.isPending}>
              Create user
            </Button>
          </>
        }
      >
        <form
          id="add-user"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(form);
          }}
        >
          <Field id="new-name" label="Name">
            <Input id="new-name" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field id="new-email" label="Email">
            <Input id="new-email" type="email" inputMode="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field id="new-password" label="Password" hint="At least 8 characters.">
            <Input id="new-password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field id="new-role" label="Role">
            <Select id="new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
              <option value="USER">User</option>
              <option value="ADMIN">Admin</option>
            </Select>
          </Field>
          <ErrorText>{create.isError && errorMessage(create.error)}</ErrorText>
        </form>
      </Sheet>

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.name ?? ''}?`}
        text={`${toDelete?.email ?? ''} will no longer be able to sign in. This cannot be undone.`}
        busy={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
        onClose={() => setToDelete(null)}
      />
    </Page>
  );
}
