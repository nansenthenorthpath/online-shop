import { NavLink, Outlet } from 'react-router';
import { Icon } from '../../ui';

export function AccountLayout() {
  return (
    <div className="workspace">
      <nav className="workspace-nav" aria-label="Account">
        <NavLink to="/me/orders"><Icon name="package" />My orders</NavLink>
        <NavLink to="/me/addresses"><Icon name="pin" />Addresses</NavLink>
      </nav>
      <div className="workspace-main"><Outlet /></div>
    </div>
  );
}
