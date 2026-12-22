import { useMaps } from '../../hooks/useMaps';
import { useMapStore } from '../../stores/mapStore';
import { Anchor, Menu } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useUIStore } from '../../stores/uiStore';
import { Button } from '../common/Button';

export const Navbar = () => {
  const { data: maps = [], isError, refetch } = useMaps();
  const { selectedMapId, setCurrentMap, currentMap, isSaving } = useMapStore();
  const { user, logout } = useAuth();
  const toggleSidebar = useUIStore(state => state.toggleSidebar);
  return <nav className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b bg-white px-4 py-3">
    <div className="flex items-center gap-3">
      <Button variant="ghost" size="sm" className="lg:hidden" onClick={toggleSidebar} aria-label="Open boat listings"><Menu size={20} /></Button>
      <div className="rounded-lg bg-blue-600 p-2 text-white"><Anchor size={22} /></div>
      <div><h1 className="font-semibold text-slate-900">Pier 11 Marina</h1><p className="text-xs text-slate-500">Boat placement · {currentMap?.map.name || 'Select a map'}</p></div>
    </div>
    <label className="flex items-center gap-2 text-sm text-slate-600">Map
      <select aria-label="Choose marina map" value={selectedMapId ?? ''} disabled={isSaving || !maps.length} onChange={event => setCurrentMap(Number(event.target.value))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900">
        {!maps.length && <option value="">No maps available</option>}
        {maps.map(map => <option key={map.id} value={map.id}>{map.name}</option>)}
      </select>
      {isError && <button type="button" className="text-xs text-red-600 underline" onClick={() => void refetch()}>Retry loading maps</button>}
    </label>
    <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">{user?.full_name}</span><Button variant="ghost" size="sm" onClick={logout}>Sign out</Button></div>
  </nav>;
};
