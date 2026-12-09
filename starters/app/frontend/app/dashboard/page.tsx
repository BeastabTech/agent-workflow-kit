'use client';

import { useMutation } from '@tanstack/react-query';
import { CalendarDays, CircleCheck, KeyRound, ShieldCheck, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Page, PageHeader, Panel, Stat } from '@/components/ui/card';
import { ErrorText, Field, Input } from '@/components/ui/input';
import { apiClient, errorMessage } from '@/lib/api-client';

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Home: who is signed in, and the one thing every user may change about themselves. */
export default function DashboardPage() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.name ?? '');

  const rename = useMutation({
    mutationFn: () => apiClient.updateUser(user!.id, { name: name.trim() }),
    onSuccess: refresh, // the sidebar shows the name, so read the user again
  });

  if (!user) return null;
  const isAdmin = user.role === 'ADMIN';
  return (
    <Page>
      <PageHeader hero eyebrow="Overview" title={`Hi, ${user.name.split(' ')[0]}`} description="Your account at a glance.">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Stat icon={ShieldCheck} label="Role" value={isAdmin ? 'Admin' : 'User'} />
          <Stat icon={CircleCheck} label="Status" value={user.isActive ? 'Active' : 'Inactive'} />
          <Stat icon={CalendarDays} label="Member since" value={day(user.createdAt)} />
        </div>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Your name" subtitle="Shown in the menu and to admins." icon={UserRound}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate();
            }}
          >
            <Field id="name" label="Name">
              <Input id="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <ErrorText>{rename.isError && errorMessage(rename.error)}</ErrorText>
            <div className="flex items-center gap-3">
              <Button type="submit" busy={rename.isPending} disabled={!name.trim() || name.trim() === user.name}>
                Save
              </Button>
              {rename.isSuccess && name.trim() === user.name && <span role="status" className="text-sm text-success">Saved</span>}
            </div>
          </form>
        </Panel>

        <Panel title="Account" subtitle="Read only." icon={KeyRound}>
          <dl className="divide-y divide-line text-sm">
            {[
              ['Email', user.email],
              ['Role', <Badge key="r" tone={isAdmin ? 'accent' : 'neutral'}>{isAdmin ? 'Admin' : 'User'}</Badge>],
              ['Account id', <span key="i" className="font-mono text-xs text-muted">{user.id}</span>],
            ].map(([label, value]) => (
              <div key={label as string} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 break-all text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </Page>
  );
}
