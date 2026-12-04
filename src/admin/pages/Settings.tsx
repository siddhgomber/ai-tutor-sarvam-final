import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { adminApi, download, type LinkSecret } from '../api';
import { adminKeys } from '../keys';
import { ConfirmDialog, ErrorBox, Field, Loading, PageHeader, Panel, Table, Td, TextArea, TextInput, Th } from '../ui';
import { errorMessage, fmtAgo, fmtDate } from '../format';
import { useToasts } from '../toasts';

const PASSWORD_HINT = '12+ characters with upper- and lower-case letters and a digit.';

export default function Settings() {
  const qc = useQueryClient();
  const toast = useToasts((s) => s.push);
  const me = useQuery({ queryKey: adminKeys.me, queryFn: adminApi.session });
  const admins = useQuery({ queryKey: adminKeys.admins, queryFn: adminApi.admins });
  const [removing, setRemoving] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const changePw = useMutation({
    mutationFn: () => adminApi.changePassword(current, next),
    onSuccess: () => {
      toast('Password changed. Other sessions were signed out.');
      setCurrent('');
      setNext('');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const create = useMutation({
    mutationFn: () => adminApi.createAdmin(username, password),
    onSuccess: () => {
      toast(`Admin ${username} added`);
      setUsername('');
      setPassword('');
      void qc.invalidateQueries({ queryKey: adminKeys.admins });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: (u: string) => adminApi.deleteAdmin(u),
    onSuccess: () => {
      toast('Admin removed');
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: adminKeys.admins });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const submit = (fn: () => void) => (e: FormEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Backups, console admins and your password." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Backup">
          <p className="text-[14.5px] text-ink-2">
            Download everything — content, learners and their full practice history — as one JSON file. Admin passwords are never included. Keep backups somewhere safe: they contain learners’ data.
          </p>
          <Button className="mt-4" size="md" onClick={() => void download('/backup', 'ai-tutor-backup.json').then(() => toast('Backup downloaded')).catch((e: unknown) => toast(errorMessage(e), 'error'))}>
            Download backup
          </Button>
        </Panel>

        <NudgePanel />

        <LinkKeyPanel />

        <Panel title="Change your password">
          <form onSubmit={submit(() => changePw.mutate())} className="flex flex-col gap-4">
            <Field label="Current password">{(id) => <TextInput id={id} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />}</Field>
            <Field label="New password" hint={PASSWORD_HINT}>{(id, d) => <TextInput id={id} aria-describedby={d} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={12} />}</Field>
            <Button type="submit" size="md" className="self-start" disabled={changePw.isPending}>Change password</Button>
          </form>
        </Panel>

        <Panel title="Console admins" className="xl:col-span-2">
          {admins.isPending ? (
            <Loading />
          ) : admins.error ? (
            <ErrorBox error={admins.error} />
          ) : (
            <Table caption="Admins" head={<tr><Th>Username</Th><Th>Added</Th><Th>Last sign-in</Th><Th><span className="sr-only">Actions</span></Th></tr>}>
              {admins.data.map((a) => (
                <tr key={a.username}>
                  <Td className="font-bold">{a.username}{a.username === me.data?.username && <span className="ml-2 text-[12.5px] font-semibold text-ink-2">(you)</span>}</Td>
                  <Td className="text-ink-2">{fmtDate(a.createdAt)}</Td>
                  <Td className="text-ink-2">{a.lastLoginAt ? fmtAgo(a.lastLoginAt) : 'Never'}</Td>
                  <Td className="text-right">
                    {a.username !== me.data?.username && (
                      <Button size="sm" variant="danger-outline" onClick={() => setRemoving(a.username)}>Remove</Button>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <form onSubmit={submit(() => create.mutate())} className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="New admin username">{(id) => <TextInput id={id} value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} pattern="[A-Za-z0-9_.@-]+" autoComplete="off" />}</Field>
            <Field label="Their password" hint={PASSWORD_HINT}>{(id, d) => <TextInput id={id} aria-describedby={d} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={12} autoComplete="new-password" />}</Field>
            <Button type="submit" size="md" disabled={create.isPending} className="sm:mb-6">Add admin</Button>
          </form>
        </Panel>
      </div>
      <ConfirmDialog
        open={removing !== null}
        title="Remove admin"
        body={<>Remove <b>{removing}</b>? They’ll be signed out and can’t use the console any more.</>}
        confirmLabel="Remove"
        danger
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}

const LINK_SOURCE: Record<'env' | 'generated' | 'none', string> = {
  env: 'Set by ENTRY_LINK_SECRET on the server.',
  generated: 'Made by this deployment on its first start and kept in the database. Restarts keep it.',
  none: 'Development mode: unsigned links are accepted, so there is no key.',
};

const PROBLEM_TEXT: Record<string, string> = {
  bad_signature: 'Wrong signature: Buddy’s World signs with a different key, or signs different text',
  expired: 'Expired: the link was older than allowed when it was opened',
  from_future: 'From the future: a clock is wrong (here or at Buddy’s World)',
  missing: 'Not signed: the link had no ts / sig',
  malformed: 'Malformed ts or sig',
  cookie_blocked: 'Signed in, but the browser or app refused the cookie',
};

/** Why sign-in links failed lately (reason and timing only; never who). */
function LinkProblems({ data }: { data: LinkSecret }) {
  const entries = Object.entries(data.problems.counts).sort((a, b) => b[1] - a[1]);
  return (
    <div className="mt-4 rounded-xl border border-line px-3 py-2.5 text-[14px]">
      <p className="font-bold">Sign-in problems, last 24 hours</p>
      {entries.length === 0 ? (
        <p className="text-ink-2">None since the server started. Links open in {Math.round(data.maxAgeSeconds / 60)} minutes or less.</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {entries.map(([reason, n]) => (
            <li key={reason}>
              <b>{n}×</b> {PROBLEM_TEXT[reason] ?? reason}
            </li>
          ))}
          {data.problems.lastAgeSeconds !== null && (
            <li className="text-ink-2">
              Last one: {data.problems.lastReason}, link age {data.problems.lastAgeSeconds} s{data.problems.milliseconds ? ' (ts in milliseconds)' : ''}.
            </li>
          )}
        </ul>
      )}
      <p className="mt-1 text-[12.5px] text-ink-2">
        Server time {data.serverTime ? new Date(data.serverTime).toLocaleString() : '—'}. Check a link with <code>python -m ai_tutor check-link "&lt;link&gt;"</code>.
      </p>
    </div>
  );
}

/** The key Buddy's World signs /in links with. Revealing it is audit-logged. */
function LinkKeyPanel() {
  const toast = useToasts((s) => s.push);
  const info = useQuery({ queryKey: adminKeys.linkSecret, queryFn: adminApi.linkSecret });
  const [secret, setSecret] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: adminApi.revealLinkSecret,
    onSuccess: (d) => setSecret(d.secret ?? null),
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const copy = () => {
    if (!secret) return;
    void navigator.clipboard.writeText(secret).then(
      () => toast('Key copied'),
      () => toast('Couldn’t copy. Select the key and copy it by hand.', 'error'),
    );
  };
  return (
    <Panel title="Buddy’s World link key">
      {info.isPending ? (
        <Loading />
      ) : info.error ? (
        <ErrorBox error={info.error} />
      ) : (
        <>
          <p className="text-[14.5px] text-ink-2">
            Buddy’s World signs each VANI link with this key (docs/HOST-INTEGRATION.md). Give it to their server team only; never put it in the app.
          </p>
          <p className="mt-2 text-[14px] font-semibold text-ink">{LINK_SOURCE[info.data.source]}</p>
          {info.data.ephemeral && (
            <p role="alert" className="mt-3 rounded-xl bg-danger-wash px-3 py-2 text-[14px] font-semibold text-danger-ink">
              This key is kept in SQLite inside the container, so the next deploy makes a new one and Buddy’s World’s links stop working. Set ENTRY_LINK_SECRET, add PostgreSQL, or mount a volume at /app/backend/data.
            </p>
          )}
          <LinkProblems data={info.data} />
          {info.data.source !== 'none' &&
            (secret ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <code className="min-w-0 flex-1 break-all rounded-xl bg-mist px-3 py-2 text-[13px]" aria-label="Link key">{secret}</code>
                <Button size="sm" variant="outline" onClick={copy}>Copy</Button>
                <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>Hide</Button>
              </div>
            ) : (
              <Button className="mt-4" size="md" variant="outline" disabled={reveal.isPending} onClick={() => reveal.mutate()}>
                Show key
              </Button>
            ))}
        </>
      )}
    </Panel>
  );
}

/** FR-31…34: the host app sends the reminders; here: one central encouragement and school holidays. */
function NudgePanel() {
  const qc = useQueryClient();
  const toast = useToasts((s) => s.push);
  const query = useQuery({ queryKey: adminKeys.nudges, queryFn: adminApi.nudgeSettings });
  const [draft, setDraft] = useState<{ encouragement: string; holidays: string } | null>(null);
  const save = useMutation({
    mutationFn: (d: { encouragement: string; holidays: string }) =>
      adminApi.saveNudgeSettings({ encouragement: d.encouragement, holidays: d.holidays.split(/[\s,]+/).filter(Boolean) }),
    onSuccess: (data) => {
      qc.setQueryData(adminKeys.nudges, data);
      setDraft(null);
      toast('Reminder settings saved');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  if (query.isPending) return <Panel title="Reminders"><Loading /></Panel>;
  if (query.error) return <Panel title="Reminders"><ErrorBox error={query.error} onRetry={() => void query.refetch()} /></Panel>;
  const value = draft ?? { encouragement: query.data.encouragement, holidays: query.data.holidays.join('\n') };
  return (
    <Panel title="Reminders">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(value);
        }}
      >
        <p className="text-[14px] text-ink-2">
          Teachers choose their own reminder time. The host app fetches due reminders from <code>/api/host/nudges</code> (needs HOST_API_KEY). None on weekends, holidays or after 8 pm.
        </p>
        <Field label="Encouragement from head office" hint="Sent instead of the usual reminder, at most once a week per teacher. Keep it kind — never mention missed days.">
          {(id, d) => <TextArea id={id} aria-describedby={d} maxLength={200} value={value.encouragement} onChange={(e) => setDraft({ ...value, encouragement: e.target.value })} />}
        </Field>
        <Field label="School holidays" hint="One date per line (YYYY-MM-DD). No reminders, and they don’t break streaks.">
          {(id, d) => <TextArea id={id} aria-describedby={d} value={value.holidays} onChange={(e) => setDraft({ ...value, holidays: e.target.value })} className="font-mono" />}
        </Field>
        <Button type="submit" size="md" className="self-start" disabled={!draft || save.isPending}>Save</Button>
      </form>
    </Panel>
  );
}
