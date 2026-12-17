import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router';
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

  return (
    <div className="column">
      <nav className="row">
        <Link to="/">Catalog</Link>
        <Link to="/cart">Cart</Link>
        {user && <Link to="/me/orders">My orders</Link>}
        {user && <Link to="/me/addresses">My addresses</Link>}
        {user && staff.includes(user.role) && <Link to="/manager/orders">Manager: orders</Link>}
        {user?.role === 'ADMIN' && (
          <>
            <Link to="/admin/products">Admin: products</Link>
            <Link to="/admin/promocodes">Admin: promocodes</Link>
            <Link to="/admin/reports">Admin: reports</Link>
            <Link to="/admin/logs">Admin: logs</Link>
          </>
        )}
        {user ? (
          <>
            <span>{user.email} ({user.role})</span>
            <button onClick={logout}>Log out</button>
          </>
        ) : (
          <Link to="/login">Log in / Register</Link>
        )}
      </nav>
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
