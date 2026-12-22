import { apiClient } from './api';

export interface Revision {
  id: number;
  parent_id: number | null;
  maps: { id: number; name: string }[];
  label: string;
  actor: string | null;
  created_at: string;
  changes: { entity: string; id: number; action: string; fields: Record<string, { before: unknown; after: unknown }> }[];
}
export interface HistoryStatus {
  version: number;
  current_id: number | null;
  can_undo: boolean;
  can_redo: boolean;
  next_before: number | null;
  revisions: Revision[];
}
export interface HistoryFilters {
  search?: string;
  date_from?: string;
  date_to?: string;
  sort?: 'newest' | 'oldest';
}
export const HistoryService = {
  saveNote: (id: number, note: string, expected_note: string) =>
    apiClient.put<{ id: number; label: string }>(`/history/${id}/note`, { note, expected_note }),
  list: (before_id?: number, filters: HistoryFilters = {}) => apiClient.get<HistoryStatus>('/history/', { before_id, limit: 10, ...filters }),
  change: (action: 'undo' | 'redo' | 'restore', expected_version: number, revision_id?: number) =>
    apiClient.post<HistoryStatus>(`/history/${action}`, { expected_version, revision_id }),
};
