import { useMapStore } from '../stores/mapStore';
// frontend/src/hooks/useBoats.ts
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BoatService } from '../services/boats';
import { BoatListing, BoatListingCreate, BoatListingUpdate, BoatSearchParams } from '../types/boat';

export const useBoats = (params?: BoatSearchParams) => {
  return useQuery({
    queryKey: ['boats', params],
    queryFn: () => BoatService.getBoats(params),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
};

// Fetch one extra record so a full final page does not offer an empty next page.
export const useBoatPages = (params: BoatSearchParams) => {
  const { skip: _skip, limit = 10, ...filters } = params;
  const pageSize = Math.min(Math.max(limit, 1), 99);

  return useInfiniteQuery({
    queryKey: ['boats', 'pages', filters, pageSize],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const rows = await BoatService.getBoats({
        ...filters,
        skip: pageParam,
        limit: pageSize + 1,
      });
      return {
        boats: rows.slice(0, pageSize),
        nextOffset: rows.length > pageSize ? pageParam + pageSize : undefined,
      };
    },
    getNextPageParam: lastPage => lastPage.nextOffset,
    staleTime: 1000 * 60 * 5,
  });
};

export const useBoat = (id: number) => {
  return useQuery({
    queryKey: ['boat', id],
    queryFn: () => BoatService.getBoat(id),
    enabled: !!id,
  });
};

export const useCreateBoat = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (boatData: BoatListingCreate) => BoatService.createBoat(boatData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['boats'] });
      void useMapStore.getState().refreshMap().catch(error => useMapStore.setState({ error: String(error) }));
    },
  });
};

export const useUpdateBoat = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: BoatListingUpdate }) => 
      BoatService.updateBoat(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['boat', id] });
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['boats'] });
      void useMapStore.getState().refreshMap().catch(error => useMapStore.setState({ error: String(error) }));
    },
  });
};

export const useDeleteBoat = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (id: number) => BoatService.deleteBoat(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['boats'] });
      void useMapStore.getState().refreshMap().catch(error => useMapStore.setState({ error: String(error) }));
    },
  });
};

export const useAssignBoat = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: ({ boatId, positionId }: { boatId: number; positionId: number }) =>
      BoatService.assignBoatToPosition(boatId, positionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['boats'] });
      void useMapStore.getState().refreshMap().catch(error => useMapStore.setState({ error: String(error) }));
      queryClient.invalidateQueries({ queryKey: ['maps'] });
    },
  });
};

