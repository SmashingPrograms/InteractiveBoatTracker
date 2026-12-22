import { HistoryControls } from '../history/HistoryControls';
import { useRef, useEffect, useState } from 'react';
import { Stage, Layer, Image as KonvaImage } from 'react-konva';
import { Plus, Minus, Maximize2, MousePointer2, X } from 'lucide-react';
import { useMapStore } from '../../stores/mapStore';
import { useUIStore } from '../../stores/uiStore';
import { useMapActions } from '../../hooks/useMapActions';
import { BoatObject } from './BoatObject';
import { MapToolbar } from './MapToolbar';
import { Button } from '../common/Button';
import useImage from 'use-image';
import type Konva from 'konva';
import type { BoatPositionUpdate } from '../../types/boat';

export const MapCanvas = () => {
  const { currentMap, isLoading, isSaving, error, clearError, createPosition, updatePosition, loadMap } = useMapStore();
  const { selectedPositionId, setSelectedPosition, focusRevision, mapZoom, setMapZoom } = useUIStore();
  const perform = useMapActions();
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [showMapHint, setShowMapHint] = useState(true);
  const [image, imageStatus] = useImage(currentMap ? `/assets/maps/${encodeURIComponent(currentMap.map.image_path)}` : '');
  const selected = currentMap?.boats.find(item => item.position.id === selectedPositionId);

  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (selectedPositionId && currentMap && !selected) setSelectedPosition(null);
  }, [selectedPositionId, currentMap, selected, setSelectedPosition]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (document.querySelector('[role="dialog"]')) return;
      if (useUIStore.getState().showBoatForm || useUIStore.getState().showConfirmDialog) return;
      if (!selected || !currentMap || isSaving || event.ctrlKey || event.metaKey || event.altKey ||
        target.closest('input, textarea, select, button, [contenteditable="true"], [role="dialog"]')) return;
      const p = selected.position;
      const speed = event.shiftKey ? 10 : 3;
      let updates: BoatPositionUpdate;
      switch (event.key.toLowerCase()) {
        case 'w': case 'arrowup': updates = { y: Math.max(0, p.y - speed) }; break;
        case 's': case 'arrowdown': updates = { y: Math.min(currentMap.map.image_height, p.y + speed) }; break;
        case 'a': case 'arrowleft': updates = { x: Math.max(0, p.x - speed) }; break;
        case 'd': case 'arrowright': updates = { x: Math.min(currentMap.map.image_width, p.x + speed) }; break;
        case '[': updates = { rotation: (p.rotation - 5 + 360) % 360 }; break;
        case ']': updates = { rotation: (p.rotation + 5 + 360) % 360 }; break;
        case '+': case '=': updates = { width: p.width + 4, height: p.height + 2 }; break;
        case '-': updates = { width: Math.max(12, p.width - 4), height: Math.max(8, p.height - 2) }; break;
        case 'escape': setSelectedPosition(null); return;
        default: return;
      }
      event.preventDefault();
      void perform(() => updatePosition(p.id, updates));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, currentMap, isSaving, updatePosition, setSelectedPosition, perform]);

  const map = currentMap?.map;
  const fit = map ? Math.min(Math.max(1, size.width - 40) / map.image_width, Math.max(1, size.height - 40) / map.image_height) : 1;
  const scale = fit * mapZoom;
  const width = Math.max(size.width, (map?.image_width ?? 0) * scale + 40);
  const height = Math.max(size.height, (map?.image_height ?? 0) * scale + 40);
  const left = (width - (map?.image_width ?? 0) * scale) / 2;
  const top = (height - (map?.image_height ?? 0) * scale) / 2;

  useEffect(() => {
    if (selected && viewport.current) {
      viewport.current.scrollTo({ left: Math.max(0, left + selected.position.x * scale - size.width / 2), top: Math.max(0, top + selected.position.y * scale - size.height / 2), behavior: 'smooth' });
    }
    // Center on an explicit Find request or zoom, never during a drag or nudge.
  }, [focusRevision, mapZoom]);

  const add = (x?: number, y?: number) => {
    if (isSaving) return;
    void perform(async () => {
      const position = await createPosition(x === undefined ? {} : { x, y });
      setSelectedPosition(position.id);
    });
  };
  const background = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => event.target === event.target.getStage() || event.target.name() === 'map-background';

  return <section className="flex h-full flex-col bg-slate-100">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-5 py-3">
      <div><h2 className="font-semibold">{map?.name ?? 'Marina map'}</h2><p className="text-xs text-slate-500">{currentMap?.boats.filter(item => item.boat).length ?? 0} assigned · {currentMap?.boats.filter(item => !item.boat).length ?? 0} available positions</p></div>
      <div className="flex items-center gap-3"><span role="status" className={`text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>{error ? 'Change not saved' : isSaving ? 'Saving…' : 'Changes save automatically'}</span><Button size="sm" disabled={!map || isSaving} onClick={() => add()}><Plus size={16} className="mr-1" />Add position</Button></div>
    </header>
    <HistoryControls />
    {error && <div role="alert" className="flex items-center justify-between gap-3 border-b bg-red-50 px-4 py-2 text-sm text-red-700"><span>{error}</span><button onClick={clearError}>Dismiss</button></div>}
    <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
      <div className="relative min-h-64 min-w-0 flex-1">
        <div ref={viewport} className="h-full overflow-auto">
          {!map ? <div className="flex h-full items-center justify-center p-8 text-center text-slate-500"><div><p>{isLoading ? 'Loading marina map…' : 'The selected map is not available.'}</p>{useMapStore.getState().selectedMapId && <Button className="mt-3" variant="secondary" onClick={() => void loadMap(useMapStore.getState().selectedMapId!)}>Retry</Button>}</div></div> : imageStatus === 'failed' ? <p role="alert" className="p-8 text-red-600">The map image could not be loaded. Please refresh to try again.</p> :
          <Stage width={width} height={height} onClick={event => { if (background(event)) setSelectedPosition(null); }} onTap={event => { if (background(event)) setSelectedPosition(null); }}
            onDblClick={event => {
              if (!background(event)) return;
              const point = event.target.getStage()?.getPointerPosition();
              if (!point) return;
              const x = (point.x - left) / scale, y = (point.y - top) / scale;
              if (x >= 0 && y >= 0 && x <= map.image_width && y <= map.image_height) add(x, y);
            }}>
            <Layer x={left} y={top} scaleX={scale} scaleY={scale}>
              {image && <KonvaImage name="map-background" image={image} width={map.image_width} height={map.image_height} />}
              {currentMap.boats.map(item => <BoatObject key={item.position.id} boatWithPosition={item} isSelected={selectedPositionId === item.position.id} disabled={isSaving}
                mapWidth={map.image_width} mapHeight={map.image_height} onSelect={() => setSelectedPosition(item.position.id)} onMove={updates => { void perform(() => updatePosition(item.position.id, updates)); }} />)}
            </Layer>
          </Stage>}
        </div>
        <div className="absolute bottom-4 left-4 flex items-center gap-1 rounded-xl border bg-white p-1 shadow-sm">
          <Button variant="ghost" size="sm" aria-label="Zoom out" onClick={() => setMapZoom(Math.max(0.5, mapZoom / 1.25))}><Minus size={16} /></Button>
          <span className="w-12 text-center text-xs">{Math.round(mapZoom * 100)}%</span>
          <Button variant="ghost" size="sm" aria-label="Zoom in" onClick={() => setMapZoom(mapZoom * 1.25)}><Plus size={16} /></Button>
          <Button variant="ghost" size="sm" aria-label="Fit map" onClick={() => setMapZoom(1)}><Maximize2 size={16} /></Button>
        </div>
        {showMapHint && !selected && map && <div className="pointer-events-none absolute right-4 top-4 max-w-52 rounded-lg bg-white/95 p-3 text-xs text-slate-600 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <MousePointer2 size={16} className="text-blue-600" />
            <button type="button" aria-label="Dismiss map hint" onClick={() => setShowMapHint(false)} className="pointer-events-auto rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600"><X size={16} /></button>
          </div>
          Double-click the map to add a position, then assign a boat from the list.
        </div>}
      </div>
      <MapToolbar />
    </div>
  </section>;
};
