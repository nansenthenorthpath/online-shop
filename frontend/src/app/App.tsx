import { type ReactNode, useEffect, useRef } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { LogsPage } from '../features/admin/LogsPage';
import { ProductsPage } from '../features/admin/ProductsPage';
import { PromocodesPage } from '../features/admin/PromocodesPage';
import { ReportsPage } from '../features/admin/ReportsPage';
import { AuthPage } from '../features/auth/AuthPage';
import { useLogout, useUser } from '../features/auth/auth.api';
import { CartPage } from '../features/cart/CartPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { ProductPage } from '../features/catalog/ProductPage';
import { CheckoutPage } from '../features/checkout/CheckoutPage';
import { ManagerOrderPage } from '../features/manager/ManagerOrderPage';
import { ManagerOrdersPage } from '../features/manager/ManagerOrdersPage';
import { AddressesPage } from '../features/orders/AddressesPage';
import { MyOrdersPage } from '../features/orders/MyOrdersPage';
import { OrderPage } from '../features/orders/OrderPage';
import type { Role } from '../shared/types';

function Only({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, isLoading } = useUser();
  if (isLoading) return <p>Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <p>You do not have access to this page.</p>;
  return children;
}

const signedIn: Role[] = ['CUSTOMER', 'MANAGER', 'ADMIN'];
const staff: Role[] = ['MANAGER', 'ADMIN'];
const admin: Role[] = ['ADMIN'];

export function App() {
  const { user } = useUser();
  const logout = useLogout();
  const menu = useRef<HTMLDetailsElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const close = (event: Event) => {
      const element = menu.current;
      if (!element?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !element.contains(event.target as Node)) {
        element.open = false;
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  return (
    <div>
      <header className="topbar">
        <nav className="nav glass">
          <div className="nav-links">
            <NavLink to="/" end>Catalog</NavLink>
            <NavLink to="/cart">Cart</NavLink>
            {user && <NavLink to="/me/orders">Orders</NavLink>}
          </div>
          <div className="nav-end">
            {user ? (
              <details className="menu" ref={menu}>
                <summary>{user.role === 'CUSTOMER' ? 'Account' : user.role === 'ADMIN' ? 'Admin' : 'Manager'}</summary>
                <div className="menu-panel">
                  <div className="menu-who">{user.email} ({user.role})</div>
                  <NavLink to="/me/addresses">My addresses</NavLink>
                  {staff.includes(user.role) && <NavLink to="/manager/orders">Manage orders</NavLink>}
                  {user.role === 'ADMIN' && (
                    <>
                      <NavLink to="/admin/products">Products</NavLink>
                      <NavLink to="/admin/promocodes">Promocodes</NavLink>
                      <NavLink to="/admin/reports">Reports</NavLink>
                      <NavLink to="/admin/logs">Logs</NavLink>
                    </>
                  )}
                  <button onClick={logout}>Log out</button>
                </div>
              </details>
            ) : (
              <div className="nav-links"><NavLink to="/login">Log in</NavLink></div>
            )}
          </div>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<CatalogPage />} />
          <Route path="/products/:id" element={<ProductPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders/:id" element={<OrderPage />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="/me/orders" element={<Only roles={signedIn}><MyOrdersPage /></Only>} />
          <Route path="/me/addresses" element={<Only roles={signedIn}><AddressesPage /></Only>} />
          <Route path="/manager/orders" element={<Only roles={staff}><ManagerOrdersPage /></Only>} />
          <Route path="/manager/orders/:id" element={<Only roles={staff}><ManagerOrderPage /></Only>} />
          <Route path="/admin/products" element={<Only roles={admin}><ProductsPage /></Only>} />
          <Route path="/admin/promocodes" element={<Only roles={admin}><PromocodesPage /></Only>} />
          <Route path="/admin/reports" element={<Only roles={admin}><ReportsPage /></Only>} />
          <Route path="/admin/logs" element={<Only roles={admin}><LogsPage /></Only>} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
