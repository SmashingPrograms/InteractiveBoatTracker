import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MapService } from '../services/maps';
import { useMapStore } from '../stores/mapStore';
import { useUIStore } from '../stores/uiStore';
import type { MapWithBoats } from '../types/map';

const payload = (id: number): MapWithBoats => ({ map: { id, name: `Map ${id}`, image_path: `Map ${id}.png`, image_width: 100, image_height: 200, is_active: true, created_at: '', updated_at: '' }, boats: [] });

test('rapid map switches ignore stale responses and clear prior selection', async () => {
  const pending: { resolve: (value: MapWithBoats) => void; reject: (error: Error) => void }[] = [];
  const original = MapService.getMapWithBoats;
  MapService.getMapWithBoats = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
  try {
    useUIStore.setState({ selectedPositionId: 42, mapZoom: 3 });
    const first = useMapStore.getState().loadMap(1);
    const second = useMapStore.getState().loadMap(2);
    const third = useMapStore.getState().loadMap(1);
    assert.equal(useMapStore.getState().currentMap, null);
    assert.equal(useUIStore.getState().selectedPositionId, null);
    assert.equal(useUIStore.getState().mapZoom, 1);
    pending[2].resolve(payload(1)); await third;
    pending[0].resolve({ ...payload(1), map: { ...payload(1).map, name: 'Stale response' } }); await first;
    pending[1].reject(new Error('Stale error')); await second;
    assert.equal(useMapStore.getState().currentMap?.map.name, 'Map 1');
    assert.equal(useMapStore.getState().error, null);
    assert.equal(useMapStore.getState().isLoading, false);
    useMapStore.setState({ isSaving: true });
    useMapStore.getState().setCurrentMap(3);
    assert.equal(useMapStore.getState().selectedMapId, 1);
  } finally {
    MapService.getMapWithBoats = original;
    useMapStore.setState({ isSaving: false });
  }
});
