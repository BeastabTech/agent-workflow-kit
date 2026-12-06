'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardTitle, ErrorText } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { apiClient, errorMessage } from '@/lib/api-client';
import type { CreateUserRequest, UserRole } from '@/lib/types/api';

const PAGE_SIZE = 20;
const emptyForm: CreateUserRequest = { name: '', email: '', password: '', role: 'USER' };

/**
 * The pattern for a data screen: one query for the list, one mutation per action, and after every
 * successful action "invalidate" the list so it is read again from the backend. The screen never
 * edits its own copy of the data, so it cannot disagree with the database.
 */
export default function UsersPage() {
  const { user: me } = useAuth();
  const isAdmin = me?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyForm);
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
      return reload();
    },
  });
  const changeRole = useMutation({ mutationFn: (v: { id: string; role: UserRole }) => apiClient.updateUser(v.id, { role: v.role }), onSuccess: reload });
  const remove = useMutation({ mutationFn: (id: string) => apiClient.deleteUser(id), onSuccess: reload });

  if (!isAdmin) return <Card>Admins only.</Card>;

  const rows = users.data?.pages.flatMap((page) => page.items) ?? [];
  const actionError = changeRole.error ?? remove.error;

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Add user</CardTitle>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(form);
          }}
        >
          <div>
            <Label htmlFor="new-name">Name</Label>
            <Input id="new-name" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="new-email">Email</Label>
            <Input id="new-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="new-password">Password</Label>
            <Input id="new-password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="new-role">Role</Label>
            <Select id="new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
              <option value="USER">USER</option>
              <option value="ADMIN">ADMIN</option>
            </Select>
          </div>
          <Button type="submit" disabled={create.isPending}>
            Add user
          </Button>
        </form>
        <div className="mt-3">
          <ErrorText>{create.isError && errorMessage(create.error)}</ErrorText>
        </div>
      </Card>

      <Card>
        <CardTitle>Users</CardTitle>
        <ErrorText>{users.isError && errorMessage(users.error)}</ErrorText>
        <ErrorText>{actionError && errorMessage(actionError)}</ErrorText>
        {users.isLoading ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isMe = u.id === me?.id; // the backend refuses demoting or deleting yourself; do not offer it
                return (
                  <tr key={u.id}>
                    <Td>{u.name}</Td>
                    <Td>{u.email}</Td>
                    <Td>
                      {isMe ? (
                        u.role
                      ) : (
                        <Select aria-label={`Role of ${u.name}`} value={u.role} disabled={changeRole.isPending} onChange={(e) => changeRole.mutate({ id: u.id, role: e.target.value as UserRole })}>
                          <option value="USER">USER</option>
                          <option value="ADMIN">ADMIN</option>
                        </Select>
                      )}
                    </Td>
                    <Td className="text-right">
                      {!isMe && (
                        <Button variant="danger" disabled={remove.isPending} onClick={() => window.confirm(`Delete ${u.email}?`) && remove.mutate(u.id)}>
                          Delete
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
          <Button variant="outline" className="mt-4" disabled={users.isFetchingNextPage} onClick={() => users.fetchNextPage()}>
            Load more
          </Button>
        )}
      </Card>
    </div>
  );
}
