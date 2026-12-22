import { RevisionNote } from './RevisionNote';
import { useEffect, useState } from 'react';
import { useInfiniteQuery, useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Undo2, Redo2 } from 'lucide-react';
import { HistoryService } from '../../services/history';
import { useMapStore } from '../../stores/mapStore';
import { useUIStore } from '../../stores/uiStore';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';

const valueText = (value: unknown) => value === null ? '—' : String(value);
const localTime = (value: string) => new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString();

export const HistoryControls = () => {
  const client = useQueryClient();
  const saving = useMapStore(state => state.isSaving);
  const ui = useUIStore();
  const mutations = useIsMutating();
  const [open, setOpen] = useState(false);
  const [restoreVersion, setRestoreVersion] = useState<number | null>(null);
  const [restoreId, setRestoreId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const status = useQuery({ queryKey: ['history', 'status'], queryFn: () => HistoryService.list(), refetchInterval: 5000 });
  const revisions = useInfiniteQuery({
    queryKey: ['history', 'list'], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => HistoryService.list(pageParam),
    getNextPageParam: page => page.next_before ?? undefined,
    enabled: open,
  });
  const busy = saving || mutations > 0 || ui.showBoatForm || ui.showConfirmDialog;
  const close = () => { if (!saving) { setOpen(false); setRestoreId(null); } };

  const change = async (action: 'undo' | 'redo' | 'restore', id?: number) => {
    if (busy || !status.data || useMapStore.getState().isSaving) return;
    useMapStore.setState({ isSaving: true, error: null });
    setError(null); setNotice(null);
    try {
      const result = await HistoryService.change(action, action === 'restore' ? restoreVersion ?? status.data.version : status.data.version, id);
      client.setQueryData(['history', 'status'], result);
      useUIStore.getState().setSelectedPosition(null);
      await useMapStore.getState().refreshMap();
      await Promise.all(['boats', 'boat', 'maps', 'mapWithBoats', 'history'].map(key => client.invalidateQueries({ queryKey: [key] })));
      setRestoreId(null);
      setNotice(action === 'restore' ? `Restored revision #${id}. You can undo this restore.` : action === 'undo' ? 'Last change undone.' : 'Change redone.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update history.');
      setRestoreId(null);
      await client.invalidateQueries({ queryKey: ['history'] });
    } finally { useMapStore.setState({ isSaving: false }); }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat || open || busy ||
        target.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      const action = key === 'y' || event.shiftKey ? 'redo' : 'undo';
      if (action === 'undo' ? status.data?.can_undo : status.data?.can_redo) void change(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return <>
    <div className="flex flex-wrap items-center gap-2 border-b bg-white px-5 py-2">
      <Button size="sm" variant="secondary" disabled={busy || !status.data?.can_undo || status.isError} onClick={() => void change('undo')}><Undo2 size={15} className="mr-1" />Undo</Button>
      <Button size="sm" variant="secondary" disabled={busy || !status.data?.can_redo || status.isError} onClick={() => void change('redo')}><Redo2 size={15} className="mr-1" />Redo</Button>
      <Button size="sm" variant="ghost" onClick={() => { setOpen(true); setNotice(null); }}><History size={15} className="mr-1" />History</Button>
      <span className="text-xs text-slate-500">{status.data?.current_id ? `Revision #${status.data.current_id}` : 'History starts with your next edit'}</span>
      {notice && <span role="status" className="text-xs text-green-700">{notice}</span>}
      {(error || status.isError) && <span role="alert" className="text-xs text-red-700">{error || 'History could not load.'} <button className="underline" onClick={() => { setError(null); void status.refetch(); }}>Refresh history</button></span>}
    </div>
    <Modal isOpen={open} onClose={close} title="Marina version history" size="xl">
      <p className="mb-4 text-sm text-slate-600">Shared history for all boats and map positions. Undo: Ctrl/Cmd+Z. Redo: Ctrl/Cmd+Shift+Z. Restoring replaces boat details and the entire layout, including added or deleted boats. It creates a new revision and can be undone.</p>
      {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mb-3 text-sm text-green-700">{notice}</p>}
      {restoreId !== null && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
        <p>Restore the entire marina to revision #{restoreId}? Changes made after that revision will be replaced. Their saved revisions will remain in history.</p>
        <div className="mt-3 flex gap-2"><Button size="sm" disabled={busy} onClick={() => void change('restore', restoreId)}>Restore revision #{restoreId}</Button><Button size="sm" variant="secondary" disabled={saving} onClick={() => setRestoreId(null)}>Cancel</Button></div>
      </div>}
      <div className="max-h-[55vh] space-y-3 overflow-y-auto">
        {revisions.isPending && <p>Loading history…</p>}
        {revisions.isError && <p role="alert">Unable to load revisions. <button className="underline" onClick={() => void revisions.refetch()}>Retry</button></p>}
        {revisions.data?.pages.flatMap(page => page.revisions).map(revision => <article key={revision.id} className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-sm font-semibold">#{revision.id} {status.data?.current_id === revision.id && <span className="ml-1 text-blue-600">Current</span>}</p><p className="mt-1 text-xs text-slate-500">{localTime(revision.created_at)} · {revision.actor || 'System'}{revision.parent_id ? ` · Based on #${revision.parent_id}` : ''}</p></div>
            <Button size="sm" variant="secondary" disabled={busy || revision.id === status.data?.current_id} onClick={() => { setRestoreId(revision.id); setRestoreVersion(status.data?.version ?? null); }}>Restore</Button>
          </div>
          <RevisionNote revision={revision} disabled={busy} />
          {revision.changes.length > 0 && <details className="mt-3 text-xs"><summary className="cursor-pointer text-slate-600">View changes ({revision.changes.length} records)</summary>
            {revision.changes.map(change => <div key={`${change.entity}-${change.id}`} className="mt-3"><p className="font-semibold capitalize">{change.entity} #{change.id} · {change.action}</p><dl className="mt-1 space-y-1">{Object.entries(change.fields).map(([field, values]) => <div key={field} className="break-words"><dt className="inline font-medium">{field}: </dt><dd className="inline"><span className="text-slate-500">{valueText(values.before)}</span> → {valueText(values.after)}</dd></div>)}</dl></div>)}
          </details>}
        </article>)}
        {revisions.data?.pages[0].revisions.length === 0 && <p className="text-sm text-slate-500">No edits recorded yet. Your current marina will be preserved before the first edit.</p>}
        {revisions.hasNextPage && <Button variant="secondary" disabled={revisions.isFetchingNextPage} onClick={() => void revisions.fetchNextPage()}>Load older revisions</Button>}
      </div>
    </Modal>
  </>;
};
