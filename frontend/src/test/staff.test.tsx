import { describe, expect, it } from 'vitest';
import { click, fireEvent, renderApp, screen, setupDemo, signIn, slow, type, waitFor, within } from './harness';

setupDemo();

describe('manager orders', () => {
  it('filters by status, opens an order and ships it', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders');
    await screen.findByRole('group', { name: 'Filter by status' }, slow);
    click('Paid');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Paid' }).getAttribute('aria-pressed')).toBe('true'));
    const rows = await screen.findAllByRole('link', { name: /^#\d+/ }, slow);
    fireEvent.click(rows[0]);
    expect(await screen.findByRole('button', { name: 'Mark as shipped' }, slow)).toBeTruthy();
    click('Mark as shipped');
    expect(await screen.findByRole('button', { name: 'Mark as delivered' }, slow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as shipped' })).toBeNull();
  }, 20_000);

  it('opens the filters drawer and narrows by buyer email', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders');
    await screen.findAllByRole('link', { name: /^#\d+/ }, slow);
    click('Filters');
    type(/^Email/, 'nobody@example.com');
    click('Apply filters');
    expect(await screen.findByRole('heading', { name: 'No orders found' }, slow)).toBeTruthy();
  });

  it('creates a refund by amount and refuses an empty reason', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders?status=PAID');
    fireEvent.click((await screen.findAllByRole('link', { name: /^#\d+/ }, slow))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Refund' }, slow));
    const drawer = await screen.findByRole('dialog', { hidden: true }, slow);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Create refund', hidden: true }));
    expect(await within(drawer).findByText('Reason is required', {}, slow)).toBeTruthy();
    fireEvent.change(within(drawer).getByLabelText('Amount, UAH'), { target: { value: '10.00' } });
    fireEvent.change(within(drawer).getByLabelText('Reason'), { target: { value: 'Customer request' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Create refund', hidden: true }));
    expect(await screen.findByText('Refund created', {}, slow)).toBeTruthy();
    expect(await screen.findByText(/Customer request/, {}, slow)).toBeTruthy();
  }, 20_000);

  it('quotes a refund by items before it can be created', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders?status=PAID');
    fireEvent.click((await screen.findAllByRole('link', { name: /^#\d+/ }, slow))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Refund' }, slow));
    const drawer = await screen.findByRole('dialog', { hidden: true }, slow);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Items', hidden: true }));
    const create = within(drawer).getByRole('button', { name: 'Create refund', hidden: true }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.click(within(drawer).getAllByRole('button', { name: 'Increase quantity', hidden: true })[0]);
    await waitFor(() => expect(create.disabled).toBe(false), slow);
  }, 20_000);

  it('confirms before cancelling an order', async () => {
    await signIn('manager@demo.shop');
    renderApp('/manager/orders?status=PAID');
    fireEvent.click((await screen.findAllByRole('link', { name: /^#\d+/ }, slow))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel order' }, slow));
    click('Yes, cancel order');
    expect(await screen.findByText('Order cancelled', {}, slow)).toBeTruthy();
  }, 20_000);
});

describe('admin tools', () => {
  it('reports sales, conversion and top products', async () => {
    await signIn('admin@demo.shop');
    renderApp('/admin/reports');
    expect(await screen.findByRole('heading', { name: 'Conversion' }, slow)).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Top products' }, slow)).toBeTruthy();
    expect(await screen.findByText('Paid share', {}, slow)).toBeTruthy();
    expect((await screen.findAllByRole('row', {}, slow)).length).toBeGreaterThan(3);
  });

  it('creates and edits a promocode', async () => {
    await signIn('admin@demo.shop');
    renderApp('/admin/promocodes');
    expect((await screen.findAllByText('WELCOME10', {}, slow)).length).toBeGreaterThan(0);
    click('New promocode');
    let drawer = await screen.findByRole('dialog', { hidden: true }, slow);
    fireEvent.change(within(drawer).getByLabelText('Code'), { target: { value: 'TESTCODE' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Create promocode', hidden: true }));
    expect(await screen.findByText('Promocode created', {}, slow)).toBeTruthy();
    expect((await screen.findAllByText('TESTCODE', {}, slow)).length).toBeGreaterThan(0);
    click(/Edit TESTCODE/);
    drawer = await screen.findByRole('dialog', { hidden: true }, slow);
    fireEvent.change(within(drawer).getByLabelText('Value, %'), { target: { value: '0' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save promocode', hidden: true }));
    expect(await within(drawer).findByText('Enter a whole percent from 1 to 100', {}, slow)).toBeTruthy();
  }, 20_000);

  it('creates a product with a first variant', async () => {
    await signIn('admin@demo.shop');
    renderApp('/admin/products');
    await screen.findAllByRole('button', { name: /^Edit / }, slow);
    click('New product');
    const drawer = await screen.findByRole('dialog', { hidden: true }, slow);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Create product', hidden: true }));
    expect((await within(drawer).findAllByRole('alert', {}, slow)).length).toBeGreaterThanOrEqual(3);
    fireEvent.change(within(drawer).getByLabelText('Name'), { target: { value: 'Test Speaker' } });
    fireEvent.change(within(drawer).getByLabelText('Category (created if new)'), { target: { value: 'Audio' } });
    fireEvent.change(within(drawer).getByLabelText('SKU'), { target: { value: 'SPK-1' } });
    fireEvent.change(within(drawer).getByLabelText('Price, UAH'), { target: { value: '999.50' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Create product', hidden: true }));
    expect(await screen.findByText('Product created', {}, slow)).toBeTruthy();
  }, 20_000);

  it('filters the logs by type', async () => {
    await signIn('admin@demo.shop');
    renderApp('/admin/logs');
    expect(await screen.findByRole('tab', { name: 'Received webhooks' }, slow)).toBeTruthy();
    click('Requests to the payment service', 'tab');
    expect(await screen.findByRole('heading', { name: 'No entries' }, slow)).toBeTruthy();
  });
});
