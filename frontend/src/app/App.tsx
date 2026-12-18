import { type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { LogsPage } from '../features/admin/LogsPage';
import { ProductsPage } from '../features/admin/ProductsPage';
import { PromocodesPage } from '../features/admin/PromocodesPage';
import { ReportsPage } from '../features/admin/ReportsPage';
import { AuthPage } from '../features/auth/AuthPage';
import { useUser } from '../features/auth/auth.api';
import { CartPage } from '../features/cart/CartPage';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { ProductPage } from '../features/catalog/ProductPage';
import { CheckoutPage } from '../features/checkout/CheckoutPage';
import { ManagerOrderPage } from '../features/manager/ManagerOrderPage';
import { ManagerOrdersPage } from '../features/manager/ManagerOrdersPage';
import { AccountLayout } from '../features/orders/AccountLayout';
import { AddressesPage } from '../features/orders/AddressesPage';
import { MyOrdersPage } from '../features/orders/MyOrdersPage';
import { OrderPage } from '../features/orders/OrderPage';
import { WorkspaceLayout } from '../features/manager/WorkspaceLayout';
import type { Role } from '../shared/types';
import { EmptyState, LinkButton, LoadingBlock, usePageTitle } from '../ui';
import { Shell } from './Shell';

function Only({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, isLoading } = useUser();
  const location = useLocation();
  if (isLoading) return <LoadingBlock />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!roles.includes(user.role)) {
    return (
      <EmptyState icon="lock" title="You do not have access to this page" actions={<LinkButton to="/" variant="primary">Back to the shop</LinkButton>}>
        Your account does not have the permissions this page needs.
      </EmptyState>
    );
  }
  return children;
}

function NotFound() {
  usePageTitle('Page not found');
  return (
    <EmptyState icon="search" title="Page not found" actions={<LinkButton to="/" variant="primary">Back to the shop</LinkButton>}>
      The page you are looking for does not exist or has moved.
    </EmptyState>
  );
}

const signedIn: Role[] = ['CUSTOMER', 'MANAGER', 'ADMIN'];
const staff: Role[] = ['MANAGER', 'ADMIN'];
const admin: Role[] = ['ADMIN'];

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<CatalogPage />} />
        <Route path="/products/:id" element={<ProductPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders/:id" element={<OrderPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route element={<Only roles={signedIn}><AccountLayout /></Only>}>
          <Route path="/me/orders" element={<MyOrdersPage />} />
          <Route path="/me/addresses" element={<AddressesPage />} />
        </Route>
        <Route element={<Only roles={staff}><WorkspaceLayout /></Only>}>
          <Route path="/manager/orders" element={<ManagerOrdersPage />} />
          <Route path="/manager/orders/:id" element={<ManagerOrderPage />} />
        </Route>
        <Route element={<Only roles={admin}><WorkspaceLayout /></Only>}>
          <Route path="/admin/products" element={<ProductsPage />} />
          <Route path="/admin/promocodes" element={<PromocodesPage />} />
          <Route path="/admin/reports" element={<ReportsPage />} />
          <Route path="/admin/logs" element={<LogsPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
