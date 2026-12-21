import { useMapStore } from '../../stores/mapStore';
import { useUIStore } from '../../stores/uiStore';
import { useMapActions } from '../../hooks/useMapActions';
import { Button } from '../common/Button';
import { Anchor, RotateCcw, RotateCw } from 'lucide-react';
import type { BoatPositionUpdate } from '../../types/boat';

export const MapToolbar = () => {
  const { currentMap, isSaving, updatePosition, deletePosition, unassignBoat } = useMapStore();
  const { selectedPositionId, setSelectedPosition, showConfirm, editBoat } = useUIStore();
  const perform = useMapActions();
  const selected = currentMap?.boats.find(item => item.position.id === selectedPositionId);
  const p = selected?.position;
  const update = (updates: BoatPositionUpdate) => { if (p) void perform(() => updatePosition(p.id, updates)); };
  return <aside className="max-h-72 shrink-0 overflow-y-auto border-t bg-white p-5 xl:max-h-none xl:w-64 xl:border-t-0 xl:border-l">
    <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Position details</p>
    {!selected || !p ? <div className="text-sm text-slate-500"><Anchor className="mb-3 text-blue-500" /><p className="font-medium text-slate-800">Arrange your marina</p><ol className="mt-3 space-y-3"><li>1. Add a position on the map.</li><li>2. Select a boat in the list and choose Assign.</li><li>3. Drag the marker into place.</li></ol></div> : <>
      <h3 className="font-semibold text-slate-900">{selected.boat ? `#${selected.boat.index} ${selected.boat.name || 'Boat'}` : `Available position #${p.id}`}</h3>
      <p className="mt-1 text-sm text-slate-500">{selected.boat?.customer_name || 'Choose Assign on a boat listing to link it here.'}</p>
      <fieldset disabled={isSaving} className="mt-5 space-y-4 disabled:opacity-60">
        <div><label className="text-xs font-medium text-slate-600" htmlFor="marker-color">Marker color</label><select id="marker-color" value={p.color} onChange={event => update({ color: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm">
          {['blue', 'red', 'green', 'purple', 'orange', 'yellow', 'pink', 'navy', 'teal', 'gray', 'black'].map(color => <option key={color} value={color}>{color}</option>)}
          {!['blue', 'red', 'green', 'purple', 'orange', 'yellow', 'pink', 'navy', 'teal', 'gray', 'black'].includes(p.color) && <option value={p.color}>{p.color}</option>}
        </select>{!selected.boat && <p className="mt-1 text-xs text-slate-400">Available positions appear gray until assigned.</p>}</div>
        <div><p className="mb-2 text-xs font-medium text-slate-600">Rotation · {Math.round(p.rotation)}°</p><div className="flex gap-2"><Button size="sm" variant="secondary" aria-label="Rotate left" onClick={() => update({ rotation: (p.rotation - 5 + 360) % 360 })}><RotateCcw size={16} /></Button><Button size="sm" variant="secondary" aria-label="Rotate right" onClick={() => update({ rotation: (p.rotation + 5 + 360) % 360 })}><RotateCw size={16} /></Button></div></div>
        <div><p className="mb-2 text-xs font-medium text-slate-600">Size · {Math.round(p.width)} × {Math.round(p.height)}</p><div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" onClick={() => update({ width: Math.max(12, p.width - 4) })}>Narrower</Button><Button size="sm" variant="secondary" onClick={() => update({ width: p.width + 4 })}>Wider</Button>
          <Button size="sm" variant="secondary" onClick={() => update({ height: Math.max(8, p.height - 2) })}>Shorter</Button><Button size="sm" variant="secondary" onClick={() => update({ height: p.height + 2 })}>Longer</Button>
        </div></div>
        <Button className="w-full" size="sm" variant="secondary" onClick={() => update({ x: currentMap!.map.image_width / 2, y: currentMap!.map.image_height / 2 })}>Move to map center</Button>
        {selected.boat && <div className="space-y-2 border-t pt-4"><Button size="sm" variant="secondary" className="w-full" onClick={() => editBoat(selected.boat!)}>Edit boat details</Button><Button size="sm" variant="ghost" className="w-full" onClick={() => { void perform(() => unassignBoat(selected.boat!.id)); }}>Unassign boat</Button></div>}
        <Button className="w-full" size="sm" variant="danger" onClick={() => showConfirm({ title: 'Remove map position?', message: 'The marker will be removed. Its boat listing will remain available in the sidebar.', onCancel: () => {}, onConfirm: () => { void perform(async () => { await deletePosition(p.id); setSelectedPosition(null); }); } })}>Remove position</Button>
      </fieldset>
      <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">Drag to move · WASD / arrows to nudge<br />[ ] rotate · + / − resize<br />Shift + arrows moves faster</div>
    </>}
  </aside>;
};
