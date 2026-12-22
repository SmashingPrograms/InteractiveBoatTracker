import { PositionService } from '../../services/positions';
import { MapPin, Pencil, Trash2 } from 'lucide-react';
import type { BoatListing } from '../../types/boat';
import { useUIStore } from '../../stores/uiStore';
import { useMapStore } from '../../stores/mapStore';
import { useMapActions } from '../../hooks/useMapActions';
import { Button } from '../common/Button';

export const BoatCard = ({ boat }: { boat: BoatListing }) => {
  const { selectedPositionId, focusPosition, setSidebarOpen, showConfirm, editBoat } = useUIStore();
  const { currentMap, isSaving, isLoading, loadMap, assignBoat, removeBoat } = useMapStore();
  const perform = useMapActions();
  const selected = currentMap?.boats.find(item => item.position.id === selectedPositionId);
  const highlighted = !!boat.position_id && boat.position_id === selectedPositionId;
  const canAssign = !!selected && !selected.boat && !isSaving;
  return <article className={`rounded-xl border bg-white p-3 transition-colors ${highlighted ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'}`}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><p className="text-xs font-semibold text-blue-600">#{boat.index} · {boat.is_mapped ? (currentMap?.boats.some(item => item.position.id === boat.position_id) ? 'On this map' : 'On another map') : 'Unassigned'}</p><h3 className="mt-1 truncate text-sm font-semibold text-slate-900" title={boat.name}>{boat.name || boat.make_model || 'Untitled boat'}</h3><p className="text-xs text-slate-500">{boat.customer_name}</p></div>
      <div className="flex"><Button size="sm" variant="ghost" aria-label={`Edit boat ${boat.index}`} onClick={() => editBoat(boat)}><Pencil size={14} /></Button><Button size="sm" variant="ghost" aria-label={`Delete boat ${boat.index}`} disabled={isSaving} onClick={() => showConfirm({ title: 'Delete boat listing?', message: `Delete boat #${boat.index}? Any map position will remain available for another boat.`, onCancel: () => {}, onConfirm: () => { void perform(async () => { await removeBoat(boat.id); }); } })}><Trash2 size={14} /></Button></div>
    </div>
    <p className="mt-2 text-xs text-slate-500">{[boat.make_model, boat.size, boat.section && `Section ${boat.section}`].filter(Boolean).join(' · ')}</p>
    <div className="mt-3">
      {boat.is_mapped ? <Button size="sm" variant="secondary" className="w-full" disabled={isSaving || isLoading} onClick={() => { void perform(async () => {
        const position = await PositionService.getPosition(boat.position_id!);
        if (position.map_id !== useMapStore.getState().selectedMapId) await loadMap(position.map_id);
        if (useMapStore.getState().currentMap?.map.id === position.map_id) focusPosition(position.id);
      }); }}><MapPin size={14} className="mr-1" />Find on map</Button> : <Button size="sm" className="w-full" disabled={!canAssign} onClick={() => { void perform(async () => { await assignBoat(boat.id, selectedPositionId!); setSidebarOpen(false); }); }}>Assign to selected position</Button>}
      {!boat.is_mapped && !canAssign && <p className="mt-1 text-center text-xs text-slate-400">Select an available marker first</p>}
    </div>
  </article>;
};
