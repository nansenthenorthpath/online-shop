import { describe, expect, it } from 'vitest';
import { click, fireEvent, renderApp, screen, setupDemo, signIn, slow, type, waitFor } from './harness';

setupDemo();

describe('authentication', () => {
  it('logs in with a demo account and lands on the shop', async () => {
    renderApp('/login');
    click('Customer');
    click('Log in');
    expect(await screen.findByRole('list', { name: 'Products' }, slow)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    click('Log out');
    expect((await screen.findAllByRole('link', { name: 'Log in' }, slow)).length).toBeGreaterThan(0);
  });

  it('explains a wrong password', async () => {
    renderApp('/login');
    type('Email', 'customer@demo.shop');
    type('Password', 'wrong-pass');
    click('Log in');
    expect(await screen.findByText('Wrong email or password', {}, slow)).toBeTruthy();
  });

  it('validates the login form before calling the API', async () => {
    renderApp('/login');
    click('Log in');
    const alerts = (await screen.findAllByRole('alert')).map((a) => a.textContent);
    expect(alerts).toEqual(expect.arrayContaining(['Email is required', 'Password is required']));
  });

  it('guides a new password and registers when every rule passes', async () => {
    renderApp('/login');
    click('Register', 'tab');
    type('Email', 'Brand.New@Example.com');
    type('Password', 'abc');
    expect(screen.getByRole('progressbar', { name: 'Password strength' }).getAttribute('aria-valuenow')).toBe('0');
    type('Password', 'Sturdy-pass9');
    expect(Number(screen.getByRole('progressbar', { name: 'Password strength' }).getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(3);
    type('Repeat password', 'Different-pass9');
    click('Create account');
    expect(await screen.findByText('Passwords do not match', {}, slow)).toBeTruthy();
    type('Repeat password', 'Sturdy-pass9');
    click('Create account');
    expect(await screen.findByRole('list', { name: 'Products' }, slow)).toBeTruthy();
    expect(localStorage.getItem('token')).toBeTruthy();
  });

  it('rejects a duplicate email from the server', async () => {
    renderApp('/login');
    click('Register', 'tab');
    type('Email', 'customer@demo.shop');
    type('Password', 'Sturdy-pass9');
    type('Repeat password', 'Sturdy-pass9');
    click('Create account');
    expect(await screen.findByText('An account with this email already exists', {}, slow)).toBeTruthy();
  });
});

describe('route protection', () => {
  it('sends guests to the login page', async () => {
    renderApp('/me/orders');
    expect(await screen.findByRole('button', { name: 'Log in' }, slow)).toBeTruthy();
  });

  it('blocks a customer from staff and admin screens', async () => {
    await signIn('customer@demo.shop');
    renderApp('/manager/orders');
    expect(await screen.findByRole('heading', { name: 'You do not have access to this page' }, slow)).toBeTruthy();
  });

  it('shows a manager the orders but not the admin tools', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders');
    expect(await screen.findByRole('navigation', { name: 'Workspace' }, slow)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Reports' })).toBeNull();
  });

  it('shows a friendly page for an unknown route', async () => {
    renderApp('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });
});

describe('order links', () => {
  it('opens a guest order only with its token', async () => {
    renderApp('/orders/does-not-exist?token=x');
    expect(await screen.findByRole('heading', { name: 'We could not load this order' }, slow)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the shop' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull());
  });
});
