import { Anchor, Menu } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useUIStore } from '../../stores/uiStore';
import { Button } from '../common/Button';

export const Navbar = () => {
  const { user, logout } = useAuth();
  const toggleSidebar = useUIStore(state => state.toggleSidebar);
  return <nav className="flex shrink-0 items-center justify-between gap-3 border-b bg-white px-4 py-3">
    <div className="flex items-center gap-3">
      <Button variant="ghost" size="sm" className="lg:hidden" onClick={toggleSidebar} aria-label="Open boat listings"><Menu size={20} /></Button>
      <div className="rounded-lg bg-blue-600 p-2 text-white"><Anchor size={22} /></div>
      <div><h1 className="font-semibold text-slate-900">Pier 11 Marina</h1><p className="text-xs text-slate-500">Boat placement · Map 1</p></div>
    </div>
    <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">{user?.full_name}</span><Button variant="ghost" size="sm" onClick={logout}>Sign out</Button></div>
  </nav>;
};
