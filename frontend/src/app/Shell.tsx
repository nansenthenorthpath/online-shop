import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useLogout, useUser } from '../features/auth/auth.api';
import { useCart } from '../features/cart/cart.api';
import { CompareTray } from '../features/catalog/compare';
import { isDemo, restartDemo } from '../demo';
import { Icon, Menu, useToast } from '../ui';

function SearchBox() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const current = pathname === '/' ? (params.get('search') ?? '') : '';
  const [value, setValue] = useState(current);

  useEffect(() => setValue(current), [current]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    navigate(text ? `/?search=${encodeURIComponent(text)}` : '/');
  }

  return (
    <form className="header-search" role="search" onSubmit={submit}>
      <div className="input-wrap">
        <Icon name="search" />
        <input className="input" type="search" name="q" aria-label="Search products" placeholder="Search products" value={value} onChange={(e) => setValue(e.target.value)} enterKeyHint="search" autoComplete="off" />
      </div>
    </form>
  );
}

function Counter({ value }: { value: number }) {
  if (value <= 0) return null;
  return <span className="counter" aria-hidden="true">{value > 99 ? '99+' : value}</span>;
}

export function Shell() {
  const { user } = useUser();
  const logout = useLogout();
  const cart = useCart();
  const toast = useToast();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const count = cart.data?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const staff = user?.role === 'MANAGER' || user?.role === 'ADMIN';
  const workspace = user?.role === 'ADMIN' ? '/admin/reports' : '/manager/orders';

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const cartLabel = count > 0 ? `Cart, ${count} item${count === 1 ? '' : 's'}` : 'Cart';

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>
      {isDemo && (
        <div className="demo-bar" role="note">
          <span><strong>Demo mode</strong> · data lives in this browser and nothing is sent to a server</span>
          <button type="button" className="link-button" onClick={restartDemo}>Reset demo</button>
        </div>
      )}
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand"><Icon name="bag" />Shop</Link>
          <nav className="primary-nav" aria-label="Main">
            {user && <NavLink to="/me/orders">My orders</NavLink>}
            {staff && <NavLink to={workspace}>Workspace</NavLink>}
          </nav>
          <SearchBox />
          <div className="header-actions">
            <Link to="/cart" className="btn btn-icon btn-plain cart-link" aria-label={cartLabel}>
              <Icon name="bag" />
              <Counter value={count} />
            </Link>
            {user ? (
              <Menu label="Account menu" icon="user">
                <div className="menu-label">{user.email}<br />{user.role.toLowerCase()}</div>
                <div className="menu-sep" />
                <NavLink className="menu-item" to="/me/orders"><Icon name="package" />My orders</NavLink>
                <NavLink className="menu-item" to="/me/addresses"><Icon name="pin" />Addresses</NavLink>
                {staff && <NavLink className="menu-item" to={workspace}><Icon name="grid" />Workspace</NavLink>}
                <div className="menu-sep" />
                <button className="menu-item danger" onClick={() => { logout(); toast({ title: 'Signed out', tone: 'success' }); }}>
                  <Icon name="logout" />Log out
                </button>
              </Menu>
            ) : (
              <Link className="btn btn-primary" to="/login">Log in</Link>
            )}
          </div>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="page">
        <div key={pathname} className="page-enter"><Outlet /></div>
      </main>

      <nav className="tabbar" aria-label="Quick navigation">
        <TabLink to="/" end icon="home">Shop</TabLink>
        <TabLink to="/cart" icon="bag" extra={<Counter value={count} />}>Cart</TabLink>
        {user ? <TabLink to="/me/orders" icon="package">Orders</TabLink> : <TabLink to="/login" icon="user">Log in</TabLink>}
        {staff && <TabLink to={workspace} icon="grid">Workspace</TabLink>}
      </nav>

      <CompareTray />
    </div>
  );
}

function TabLink({ to, end, icon, children, extra }: { to: string; end?: boolean; icon: Parameters<typeof Icon>[0]['name']; children: ReactNode; extra?: ReactNode }) {
  return (
    <NavLink to={to} end={end}>
      <Icon name={icon} />
      {extra}
      <span>{children}</span>
    </NavLink>
  );
}
