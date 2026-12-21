// frontend/src/App.tsx (Updated with routing)
import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { Layout } from './components/layout/Layout';
import { MapCanvas } from './components/map/MapCanvas';
import { BoatForm } from './components/boat/BoatForm';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { useUIStore } from './stores/uiStore';
import { useAuthStore } from './stores/authStore';

// Create a client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
});

const AppContent: React.FC = () => {
  const { showConfirmDialog, confirmDialogConfig, hideConfirm, editingBoat } = useUIStore();


  return (
    <Layout>
      <MapCanvas />
      
      {/* Global modals */}
      <BoatForm key={editingBoat?.id ?? 'new'} boat={editingBoat ?? undefined} />
      
      {showConfirmDialog && confirmDialogConfig && (
        <ConfirmDialog
          isOpen={showConfirmDialog}
          title={confirmDialogConfig.title}
          message={confirmDialogConfig.message}
          onConfirm={() => { hideConfirm(); confirmDialogConfig.onConfirm(); }}
          onCancel={() => { hideConfirm(); confirmDialogConfig.onCancel?.(); }}
          variant="danger"
        />
      )}
    </Layout>
  );
};

export const App: React.FC = () => {
  const loadUser = useAuthStore(state => state.loadUser);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ProtectedRoute>
          <AppContent />
        </ProtectedRoute>
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;