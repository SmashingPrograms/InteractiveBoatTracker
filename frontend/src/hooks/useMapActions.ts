import { useQueryClient } from '@tanstack/react-query';
import { useMapStore } from '../stores/mapStore';

// Keep list filters and assignment badges synchronized with changes to the map.
export const useMapActions = () => {
  const queryClient = useQueryClient();
  return async (operation: () => Promise<unknown>) => {
    try {
      await operation();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['history'] }),
        queryClient.invalidateQueries({ queryKey: ['boats'] }),
        queryClient.invalidateQueries({ queryKey: ['maps'] }),
        queryClient.invalidateQueries({ queryKey: ['mapWithBoats'] }),
      ]);
      return true;
    } catch (error) {
      useMapStore.setState({ error: error instanceof Error ? error.message : 'Unable to save change. Please retry.' });
      return false;
    }
  };
};
