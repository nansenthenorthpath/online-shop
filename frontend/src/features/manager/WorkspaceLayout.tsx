import { NavLink, Outlet } from 'react-router';
import { useUser } from '../auth/auth.api';
import { Icon } from '../../ui';

export function WorkspaceLayout() {
  const { user } = useUser();
  return (
    <div className="workspace">
      <nav className="workspace-nav" aria-label="Workspace">
        <NavLink to="/manager/orders"><Icon name="list" />Orders</NavLink>
        {user?.role === 'ADMIN' && (
          <>
            <NavLink to="/admin/reports"><Icon name="chart" />Reports</NavLink>
            <NavLink to="/admin/products"><Icon name="box" />Products</NavLink>
            <NavLink to="/admin/promocodes"><Icon name="percent" />Promocodes</NavLink>
            <NavLink to="/admin/logs"><Icon name="logs" />Logs</NavLink>
          </>
        )}
      </nav>
      <div className="workspace-main"><Outlet /></div>
    </div>
  );
}
