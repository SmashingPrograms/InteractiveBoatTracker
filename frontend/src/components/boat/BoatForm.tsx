import { useMaps } from '../../hooks/useMaps';
import { useMapStore } from '../../stores/mapStore';
// frontend/src/components/boat/BoatForm.tsx
import React, { useState, useEffect } from 'react';
import { BoatListing, BoatListingCreate, BoatListingUpdate } from '../../types/boat';
import { useCreateBoat, useUpdateBoat } from '../../hooks/useBoats';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { useUIStore } from '../../stores/uiStore';

interface BoatFormProps {
  boat?: BoatListing;
}

export const BoatForm: React.FC<BoatFormProps> = ({ boat }) => {
  const { showBoatForm, hideBoatFormModal } = useUIStore();
  const { data: maps = [], isError: mapsError, isPending: mapsPending } = useMaps();
  const [mapId, setMapId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const createBoat = useCreateBoat();
  const updateBoat = useUpdateBoat();
  
  const [formData, setFormData] = useState<BoatListingCreate>({
    index: 0,
    customer_name: '',
    name: '',
    size: '',
    make_model: '',
    vehicle_type: '',
    section: '',
    notes: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load boat data when editing
  useEffect(() => {
    if (boat) {
      setFormData({
        index: boat.index,
        customer_name: boat.customer_name,
        name: boat.name || '',
        size: boat.size || '',
        make_model: boat.make_model || '',
        vehicle_type: boat.vehicle_type || '',
        section: boat.section || '',
        notes: boat.notes || '',
      });
    } else {
      // Reset form for new boat
      setFormData({
        index: 0,
        customer_name: '',
        name: '',
        size: '',
        make_model: '',
        vehicle_type: '',
        section: '',
        notes: '',
      });
    }
    setMapId(boat?.map_id ? String(boat.map_id) : '');
    setErrors({});
  }, [boat, showBoatForm]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    
    if (!formData.customer_name.trim()) {
      newErrors.customer_name = 'Customer name is required';
    }
    
    if (!formData.index || formData.index <= 0) {
      newErrors.index = 'Index must be a positive number';
    }
    
    if (formData.section && !['A', 'B', 'C', 'D', 'E', 'F'].includes(formData.section.toUpperCase())) {
      newErrors.section = 'Section must be A, B, C, D, E, or F';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload = { ...formData, index: Number(formData.index), section: formData.section || undefined };
      if (boat) {
        const destination = mapId ? Number(mapId) : null;
        const mapChanged = destination !== (boat.map_id ?? null);
        const updated = await updateBoat.mutateAsync({
          id: boat.id,
          data: { ...payload, section: formData.section || null, ...(mapChanged ? { map_id: destination } : {}) } as BoatListingUpdate
        });
        if (mapChanged && updated.map_id && updated.position_id) {
          await useMapStore.getState().loadMap(updated.map_id);
          if (useMapStore.getState().currentMap?.map.id === updated.map_id) {
            useUIStore.getState().focusPosition(updated.position_id);
          }
        }
      } else {
        await createBoat.mutateAsync(payload);
      }
      
      hideBoatFormModal();
    } catch (error) {
      setErrors({ submit: error instanceof Error ? error.message : 'Unable to save boat. Please retry.' });
    } finally { setSubmitting(false); }
  };

  const isLoading = submitting || createBoat.isPending || updateBoat.isPending;

  return (
    <Modal
      isOpen={showBoatForm}
      onClose={() => { if (!isLoading) hideBoatFormModal(); }}
      title={boat ? 'Edit Boat' : 'Add New Boat'}
      size="md"
      className="max-h-[90dvh] overflow-y-auto"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errors.submit && <p role="alert" className="text-sm text-red-600">{errors.submit}</p>}
        {boat && <div className="rounded-lg bg-blue-50 p-3">
          <label htmlFor="boat-map" className="mb-1 block text-sm font-medium text-slate-800">Map</label>
          <select id="boat-map" value={mapId} disabled={isLoading || mapsPending || mapsError} onChange={event => setMapId(event.target.value)} className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm">
            <option value="">Unassigned</option>
            {boat.map_id && !maps.some(map => map.id === boat.map_id) && <option value={boat.map_id}>{boat.map_name || 'Current map'}</option>}
            {maps.map(map => <option key={map.id} value={map.id}>{map.name}</option>)}
          </select>
          <p className="mt-2 text-xs text-slate-600">Changing maps places this boat at the center of the new map. Save to open that map with the boat selected.</p>
          {mapsError && <p role="alert" className="mt-1 text-xs text-red-600">Unable to load maps. Reopen the editor to retry.</p>}
        </div>}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="index" className="block text-sm font-medium text-gray-700 mb-1">
              Index *
            </label>
            <input
              id="index"
              name="index"
              type="number"
              min="1"
              value={formData.index}
              onChange={handleChange}
              className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                errors.index ? 'border-red-300' : 'border-gray-300'
              }`}
              disabled={isLoading}
            />
            {errors.index && <p className="text-red-600 text-sm mt-1">{errors.index}</p>}
          </div>
          
          <div>
            <label htmlFor="section" className="block text-sm font-medium text-gray-700 mb-1">
              Section
            </label>
            <select
              id="section"
              name="section"
              value={formData.section}
              onChange={handleChange}
              className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                errors.section ? 'border-red-300' : 'border-gray-300'
              }`}
              disabled={isLoading}
            >
              <option value="">Select section</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
              <option value="D">Section D</option>
              <option value="E">Section E</option>
              <option value="F">Section F</option>
            </select>
            {errors.section && <p className="text-red-600 text-sm mt-1">{errors.section}</p>}
          </div>
        </div>

        <div>
          <label htmlFor="customer_name" className="block text-sm font-medium text-gray-700 mb-1">
            Customer Name *
          </label>
          <input
            id="customer_name"
            name="customer_name"
            type="text"
            value={formData.customer_name}
            onChange={handleChange}
            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              errors.customer_name ? 'border-red-300' : 'border-gray-300'
            }`}
            disabled={isLoading}
          />
          {errors.customer_name && <p className="text-red-600 text-sm mt-1">{errors.customer_name}</p>}
        </div>

        <div>
          <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
            Boat Name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            value={formData.name}
            onChange={handleChange}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={isLoading}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="size" className="block text-sm font-medium text-gray-700 mb-1">
              Size
            </label>
            <input
              id="size"
              name="size"
              type="text"
              placeholder="e.g., 30 ft"
              value={formData.size}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isLoading}
            />
          </div>
          
          <div>
            <label htmlFor="vehicle_type" className="block text-sm font-medium text-gray-700 mb-1">
              Vehicle Type
            </label>
            <input
              id="vehicle_type"
              name="vehicle_type"
              type="text"
              placeholder="e.g., boat, trailer, jetski"
              value={formData.vehicle_type}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isLoading}
            />
          </div>
        </div>

        <div>
          <label htmlFor="make_model" className="block text-sm font-medium text-gray-700 mb-1">
            Make & Model
          </label>
          <input
            id="make_model"
            name="make_model"
            type="text"
            placeholder="e.g., Sea Ray Sundancer"
            value={formData.make_model}
            onChange={handleChange}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={isLoading}
          />
        </div>

        <div>
          <label htmlFor="notes" className="block text-sm font-medium text-gray-700 mb-1">
            Notes
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            value={formData.notes}
            onChange={handleChange}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={isLoading}
          />
        </div>

        <div className="flex justify-end space-x-3 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={hideBoatFormModal}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            isLoading={isLoading}
          >
            {boat ? 'Update Boat' : 'Create Boat'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};