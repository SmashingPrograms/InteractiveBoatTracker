import { MapService } from '../../services/maps';
import { historyDateRange } from '../../utils/historyDates';
import type { DatePreset } from '../../utils/historyDates';
import { RevisionNote } from './RevisionNote';
import { useEffect, useState } from 'react';
import { useInfiniteQuery, useIsMutating, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Undo2, Redo2 } from 'lucide-react';
import type { HistoryFilters } from '../../services/history';
import { HistoryService } from '../../services/history';
import { useMapStore } from '../../stores/mapStore';
import { useUIStore } from '../../stores/uiStore';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';

const valueText = (value: unknown) => value === null ? '—' : String(value);
const localTime = (value: string) => new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString();

export const HistoryControls = () => {
  const client = useQueryClient();
  const currentMapName = useMapStore(state => state.currentMap?.map.name);
  const saving = useMapStore(state => state.isSaving);
  const ui = useUIStore();
  const mutations = useIsMutating();
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [filters, setFilters] = useState<HistoryFilters>({ sort: 'newest' });
  const [searchDraft, setSearchDraft] = useState('');
  const [fromDraft, setFromDraft] = useState('');
  const [toDraft, setToDraft] = useState('');
  const [filterError, setFilterError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [restoreVersion, setRestoreVersion] = useState<number | null>(null);
  const [restoreId, setRestoreId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const status = useQuery({ queryKey: ['history', 'status'], queryFn: () => HistoryService.list(), refetchInterval: 5000 });
  const revisions = useInfiniteQuery({
    queryKey: ['history', 'list', filters], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => HistoryService.list(pageParam, filters),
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
      const maps = await MapService.getMaps({ active_only: true });
      client.setQueryData(['maps'], maps);
      const selected = useMapStore.getState().selectedMapId;
      const nextMap = maps.find(map => map.id === selected) || maps[0];
      if (nextMap) await useMapStore.getState().loadMap(nextMap.id);
      else useMapStore.setState({ currentMap: null, selectedMapId: null });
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
    <Modal isOpen={open} onClose={close} title="Marina version history" size="xl" className="max-h-[90dvh] overflow-y-auto">
      <p className="mb-4 text-sm text-slate-600">Viewing {currentMapName || 'no map'}. History covers all maps and boats; each revision lists the maps it changed. Undo: Ctrl/Cmd+Z. Redo: Ctrl/Cmd+Shift+Z. Restoring replaces boat details and layouts on every map, including added or deleted boats. It creates a new revision and can be undone.</p>
      {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mb-3 text-sm text-green-700">{notice}</p>}
      {restoreId !== null && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
        <p>Restore all maps and boats to revision #{restoreId}? Changes made after that revision will be replaced. Their saved revisions will remain in history.</p>
        <div className="mt-3 flex gap-2"><Button size="sm" disabled={busy} onClick={() => void change('restore', restoreId)}>Restore revision #{restoreId}</Button><Button size="sm" variant="secondary" disabled={saving} onClick={() => setRestoreId(null)}>Cancel</Button></div>
      </div>}
      <form className="mb-4 space-y-3 rounded-lg bg-slate-50 p-3" onSubmit={event => {
        event.preventDefault();
        if (datePreset === 'custom' && fromDraft && toDraft && fromDraft > toDraft) { setFilterError('Start date must be on or before end date.'); return; }
        setFilterError(null); setRestoreId(null);
        const range = datePreset === 'custom' ? { date_from: fromDraft || undefined, date_to: toDraft || undefined } : historyDateRange(datePreset);
        setFilters({ sort: filters.sort, search: searchDraft.trim() || undefined, ...range });
      }}>
        <label className="block text-xs font-medium text-slate-600">Keywords
          <input type="search" value={searchDraft} maxLength={255} onChange={event => setSearchDraft(event.target.value)} placeholder="Search notes, authors, or changed values" className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-sm" />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-600">Date range (UTC)
            <select value={datePreset} onChange={event => {
              const preset = event.target.value as DatePreset;
              setDatePreset(preset); setFilterError(null); setRestoreId(null);
              if (preset !== 'custom') setFilters({ sort: filters.sort, search: filters.search, ...historyDateRange(preset) });
              else { setFromDraft(filters.date_from || ''); setToDraft(filters.date_to || ''); }
            }} className="mt-1 block rounded border border-slate-300 bg-white p-2 text-sm">
              <option value="all">All dates</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This week</option><option value="month">This month</option><option value="year">This year</option><option value="custom">Custom range…</option>
            </select>
          </label>
          {datePreset === 'custom' && <>
          <label className="text-xs font-medium text-slate-600">From (UTC)<input type="date" value={fromDraft} onChange={event => setFromDraft(event.target.value)} className="mt-1 block rounded border border-slate-300 bg-white p-2 text-sm" /></label>
          <label className="text-xs font-medium text-slate-600">Through (UTC)<input type="date" value={toDraft} onChange={event => setToDraft(event.target.value)} className="mt-1 block rounded border border-slate-300 bg-white p-2 text-sm" /></label>
          </>}
          <label className="text-xs font-medium text-slate-600">Sort<select value={filters.sort} onChange={event => { setRestoreId(null); setFilters({ ...filters, sort: event.target.value as 'newest' | 'oldest' }); }} className="mt-1 block rounded border border-slate-300 bg-white p-2 text-sm"><option value="newest">Newest to oldest</option><option value="oldest">Oldest to newest</option></select></label>
          <Button type="submit" size="sm">Apply filters</Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => { setDatePreset('all'); setSearchDraft(''); setFromDraft(''); setToDraft(''); setFilterError(null); setRestoreId(null); setFilters({ sort: 'newest' }); }}>Clear</Button>
        </div>
        <p className="text-xs text-slate-500">Date presets use UTC; weeks start on Monday. Choose Custom range to enter specific dates.</p>
        {filterError && <p role="alert" className="text-xs text-red-700">{filterError}</p>}
      </form>
      <div className="max-h-[45vh] space-y-3 overflow-y-auto">
        {revisions.isPending && <p>Loading history…</p>}
        {revisions.isError && <p role="alert">Unable to load revisions. <button className="underline" onClick={() => void revisions.refetch()}>Retry</button></p>}
        {revisions.data?.pages.flatMap(page => page.revisions).map(revision => <article key={revision.id} className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-sm font-semibold">#{revision.id} {status.data?.current_id === revision.id && <span className="ml-1 text-blue-600">Current</span>}</p><p className="mt-1 text-xs text-slate-500">{localTime(revision.created_at)} · {revision.actor || 'System'}{revision.parent_id ? ` · Based on #${revision.parent_id}` : ''}</p></div>
            <Button size="sm" variant="secondary" disabled={busy || revision.id === status.data?.current_id} onClick={() => { setRestoreId(revision.id); setRestoreVersion(status.data?.version ?? null); }}>Restore</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Affected maps: {revision.maps?.length ? revision.maps.map(map => map.name).join(', ') : 'Unassigned boats / no map'}</p>
          <RevisionNote revision={revision} disabled={busy} />
          {revision.changes.length > 0 && <details className="mt-3 text-xs"><summary className="cursor-pointer text-slate-600">View changes ({revision.changes.length} records)</summary>
            {revision.changes.map(change => <div key={`${change.entity}-${change.id}`} className="mt-3"><p className="font-semibold capitalize">{change.entity} #{change.id} · {change.action}</p><dl className="mt-1 space-y-1">{Object.entries(change.fields).map(([field, values]) => <div key={field} className="break-words"><dt className="inline font-medium">{field}: </dt><dd className="inline"><span className="text-slate-500">{valueText(values.before)}</span> → {valueText(values.after)}</dd></div>)}</dl></div>)}
          </details>}
        </article>)}
        {revisions.data?.pages[0].revisions.length === 0 && <p className="text-sm text-slate-500">No revisions match. Clear the filters to see all history.</p>}
        {revisions.hasNextPage && <Button variant="secondary" disabled={revisions.isFetchingNextPage} onClick={() => void revisions.fetchNextPage()}>Load more</Button>}
      </div>
    </Modal>
  </>;
};
