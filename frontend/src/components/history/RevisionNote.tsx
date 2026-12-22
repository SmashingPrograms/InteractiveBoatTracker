import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HistoryService } from '../../services/history';
import type { Revision } from '../../services/history';
import { Button } from '../common/Button';

export const RevisionNote = ({ revision, disabled }: { revision: Revision; disabled: boolean }) => {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [original, setOriginal] = useState('');
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({
    mutationFn: () => HistoryService.saveNote(revision.id, draft.trim(), original),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['history'] });
      setEditing(false);
      setSaved(true);
    },
  });
  const start = () => {
    setDraft(revision.label); setOriginal(revision.label);
    setEditing(true); setSaved(false); mutation.reset();
  };
  return <div className="mt-3 text-sm">
    {editing ? <form onSubmit={event => { event.preventDefault(); if (!disabled && !mutation.isPending && draft.trim()) mutation.mutate(); }}>
      <label htmlFor={`revision-note-${revision.id}`} className="text-xs font-medium text-slate-600">Note</label>
      <textarea id={`revision-note-${revision.id}`} autoFocus rows={3} maxLength={255} required value={draft} disabled={mutation.isPending}
        onChange={event => setDraft(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm" />
      <div className="mt-2 flex items-center gap-2">
        <Button type="submit" size="sm" disabled={disabled || mutation.isPending || !draft.trim()} isLoading={mutation.isPending}>Save note</Button>
        <Button type="button" size="sm" variant="secondary" disabled={mutation.isPending} onClick={() => { setEditing(false); mutation.reset(); }}>Cancel</Button>
        <span className="text-xs text-slate-500">{draft.length}/255</span>
      </div>
      {mutation.isError && <p role="alert" className="mt-2 text-xs text-red-700">{mutation.error.message} <button type="button" className="underline" onClick={async () => { await client.invalidateQueries({ queryKey: ['history'] }); setEditing(false); mutation.reset(); }}>Reload saved note</button></p>}
    </form> : <>
      <div className="flex items-center justify-between gap-3"><span className="text-xs font-medium text-slate-500">Note</span><button type="button" disabled={disabled} onClick={start} className="text-xs text-blue-600 hover:underline disabled:opacity-50" aria-label={`Edit note for revision ${revision.id}`}>Edit note</button></div>
      <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{revision.label}</p>
      {saved && <p role="status" className="mt-1 text-xs text-green-700">Note saved.</p>}
    </>}
  </div>;
};
