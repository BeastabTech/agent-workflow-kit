'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardTitle, ErrorText } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { apiClient, errorMessage } from '@/lib/api-client';

/** Home: who is signed in, and the one thing every user may change about themselves. */
export default function DashboardPage() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.name ?? '');

  const rename = useMutation({
    mutationFn: () => apiClient.updateUser(user!.id, { name }),
    onSuccess: refresh, // the header shows the name, so read the user again
  });

  if (!user) return null;
  return (
    <div className="max-w-md space-y-6">
      <Card>
        <CardTitle>Welcome, {user.name}</CardTitle>
        <p className="text-sm text-zinc-600">
          {user.email} · role {user.role}
        </p>
      </Card>
      <Card>
        <CardTitle>Your name</CardTitle>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            rename.mutate();
          }}
        >
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <ErrorText>{rename.isError && errorMessage(rename.error)}</ErrorText>
          <Button type="submit" disabled={rename.isPending || name === user.name}>
            {rename.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
