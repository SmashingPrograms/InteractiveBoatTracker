import { useUIStore } from './uiStore';
import { create } from 'zustand';
import type { Map, MapWithBoats } from '../types/map';
import type { BoatPosition, BoatPositionCreate, BoatPositionUpdate } from '../types/boat';
import { MapService, PositionService, BoatService } from '../services';

interface MapState {
  maps: Map[];
  currentMap: MapWithBoats | null;
  selectedMapId: number | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  loadMaps: () => Promise<void>;
  loadMap: (id: number) => Promise<void>;
  refreshMap: () => Promise<void>;
  setCurrentMap: (id: number) => void;
  createPosition: (data: Omit<BoatPositionCreate, 'map_id'>) => Promise<BoatPosition>;
  updatePosition: (id: number, updates: BoatPositionUpdate) => Promise<void>;
  deletePosition: (id: number) => Promise<void>;
  assignBoat: (boatId: number, positionId: number) => Promise<void>;
  unassignBoat: (boatId: number) => Promise<void>;
  removeBoat: (boatId: number) => Promise<void>;
  clearError: () => void;
}

export const useMapStore = create<MapState>((set, get) => {
  let loadSequence = 0;
  const save = async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (get().isSaving) throw new Error('Please wait for the current change to finish saving.');
    set({ isSaving: true, error: null });
    try { return await operation(); }
    catch (error) {
      set({ error: error instanceof Error ? error.message : 'Unable to save this change. Please retry.' });
      throw error;
    } finally { set({ isSaving: false }); }
  };
  return {
    maps: [], currentMap: null, selectedMapId: null, isLoading: false, isSaving: false, error: null,
    loadMaps: async () => {
      try { set({ maps: await MapService.getMaps({ active_only: true }) }); }
      catch (error) { set({ error: String(error) }); }
    },
    loadMap: async (id) => {
      const sequence = ++loadSequence;
      useUIStore.setState({ selectedPositionId: null, mapZoom: 1 });
      set({ isLoading: true, selectedMapId: id, currentMap: null, error: null });
      try {
        const currentMap = await MapService.getMapWithBoats(id);
        if (sequence === loadSequence) set({ currentMap });
      } catch (error) { if (sequence === loadSequence) set({ error: error instanceof Error ? error.message : 'Unable to load map' }); }
      finally { if (sequence === loadSequence) set({ isLoading: false }); }
    },
    refreshMap: async () => {
      const id = get().selectedMapId;
      if (!id) return;
      const currentMap = await MapService.getMapWithBoats(id);
      if (get().selectedMapId === id) set({ currentMap });
    },
    setCurrentMap: id => { if (!get().isSaving) void get().loadMap(id); },
    createPosition: data => save(async () => {
      const map = get().currentMap?.map;
      if (!map) throw new Error('The map has not loaded yet.');
      const position = await PositionService.createPosition({
        width: 44, height: 22, color: 'blue', rotation: 0,
        x: map.image_width / 2, y: map.image_height / 2,
        ...data, map_id: map.id,
      });
      set(state => ({ currentMap: state.currentMap?.map.id === position.map_id ? {
        ...state.currentMap, boats: [...state.currentMap.boats, { position }],
      } : state.currentMap }));
      return position;
    }),
    updatePosition: (id, updates) => save(async () => {
      const position = await PositionService.updatePosition(id, updates);
      set(state => ({ currentMap: state.currentMap?.map.id === position.map_id ? {
        ...state.currentMap, boats: state.currentMap.boats.map(item => item.position.id === id ? { ...item, position } : item),
      } : state.currentMap }));
    }),
    deletePosition: id => save(async () => {
      await PositionService.deletePosition(id);
      await get().refreshMap();
    }),
    assignBoat: (boatId, positionId) => save(async () => {
      await BoatService.assignBoatToPosition(boatId, positionId);
      await get().refreshMap();
    }),
    unassignBoat: boatId => save(async () => {
      await BoatService.unassignBoat(boatId);
      await get().refreshMap();
    }),
    removeBoat: boatId => save(async () => {
      await BoatService.deleteBoat(boatId);
      await get().refreshMap();
    }),
    clearError: () => set({ error: null }),
  };
});
