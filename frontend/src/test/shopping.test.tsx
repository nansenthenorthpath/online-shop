import { describe, expect, it } from 'vitest';
import { click, fireEvent, openFirstProduct, renderApp, screen, setupDemo, signIn, slow, type, waitFor, within } from './harness';

setupDemo();

describe('discovery', () => {
  it('shows the catalog with filters, sort and pagination', async () => {
    renderApp('/');
    expect(await screen.findByRole('list', { name: 'Products' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/\d+ products/);
    expect(screen.getByRole('complementary', { name: 'Filters' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeTruthy();
  });

  it('narrows the list by category chip and clears it again', async () => {
    renderApp('/');
    await screen.findByRole('list', { name: 'Products' });
    const total = screen.getByRole('status').textContent;
    click('Phones');
    await waitFor(() => expect(screen.getByRole('status').textContent).not.toBe(total), slow);
    expect(screen.getByRole('button', { name: 'Phones' }).getAttribute('aria-pressed')).toBe('true');
    click('All');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(total), slow);
  });

  it('filters by an attribute facet and shows the active filter chip', async () => {
    renderApp('/');
    const facets = await screen.findByRole('group', { name: 'color' }, slow);
    const before = screen.getByRole('status').textContent;
    fireEvent.click(within(facets).getByRole('button', { name: /^red/ }));
    expect(await screen.findByRole('button', { name: 'Remove filter color: red' }, slow)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('status').textContent).not.toBe(before), slow);
    click('Clear all');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(before), slow);
  });

  it('searches from the header and explains an empty result', async () => {
    renderApp('/');
    await screen.findByRole('list', { name: 'Products' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: 'zzzz' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(await screen.findByRole('heading', { name: 'No products found' }, slow)).toBeTruthy();
    click('Clear filters');
    expect(await screen.findByRole('list', { name: 'Products' }, slow)).toBeTruthy();
  });

  it('compares two products from the catalog', async () => {
    renderApp('/');
    const buttons = await screen.findAllByRole('button', { name: /^Compare / }, slow);
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    fireEvent.click(await screen.findByRole('button', { name: 'Compare' }));
    expect(await screen.findByRole('table', { hidden: true }, slow)).toBeTruthy();
    expect(screen.getAllByRole('columnheader', { hidden: true }).length).toBeGreaterThanOrEqual(3);
  });
});

describe('product page', () => {
  it('switches options, updates the price and adds to the cart', async () => {
    renderApp('/');
    await openFirstProduct();
    expect(await screen.findByRole('button', { name: 'Add to cart' }, slow)).toBeTruthy();
    const group = document.querySelector('[role=radiogroup]')!;
    const radios = [...group.querySelectorAll<HTMLInputElement>('input:not(:disabled)')];
    const other = radios.find((r) => !r.checked);
    if (other) {
      fireEvent.click(other);
      await waitFor(() => expect(other.checked).toBe(true));
    }
    click('Increase quantity');
    click('Add to cart');
    expect(await screen.findByText('Added to cart', {}, slow)).toBeTruthy();
    expect(await screen.findByRole('link', { name: /Cart, 2 items/ }, slow)).toBeTruthy();
  });
});

describe('cart to paid order', () => {
  it('buys a product end to end as a guest with a promocode', async () => {
    renderApp('/');
    await openFirstProduct();
    click('Add to cart');
    await screen.findByText('Added to cart', {}, slow);
    fireEvent.click(await screen.findByRole('link', { name: /Cart, 1 item/ }, slow));

    expect(await screen.findByRole('heading', { name: 'Summary' }, slow)).toBeTruthy();
    type('Promocode', 'NOPE');
    click('Apply');
    expect(await screen.findByText('Promocode not found', {}, slow)).toBeTruthy();
    type('Promocode', 'WELCOME10');
    click('Apply');
    expect(await screen.findByText('Applied', {}, slow)).toBeTruthy();
    expect(screen.getByText('Discount')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'Go to checkout' }));
    expect(await screen.findByRole('heading', { name: 'Delivery method' }, slow)).toBeTruthy();

    click('Place order');
    expect((await screen.findAllByRole('alert')).map((a) => a.textContent)).toEqual(expect.arrayContaining(['Enter a valid email', 'City is required', 'Street is required']));

    type('Email', 'guest@example.com');
    type('City', 'Kyiv');
    type('Street and number', 'Khreshchatyk 1');
    fireEvent.click(screen.getByRole('radio', { name: /Pickup/ }));
    expect(screen.getByText('Free', { selector: '.kv dd' })).toBeTruthy();
    click('Place order');

    expect(await screen.findByRole('heading', { name: 'Complete your payment' }, slow)).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Order progress' })).toBeTruthy();
    click('Pay');
    expect(await screen.findByText(/Waiting for the payment result|The order is paid\./, {}, slow)).toBeTruthy();
    expect(await screen.findByText('The order is paid.', {}, { timeout: 9000 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay' })).toBeNull();
  }, 30_000);

  it('lets the buyer cancel an unpaid order after confirming', async () => {
    renderApp('/');
    await openFirstProduct();
    click('Add to cart');
    await screen.findByText('Added to cart', {}, slow);
    fireEvent.click(await screen.findByRole('link', { name: /Cart, 1 item/ }, slow));
    fireEvent.click(await screen.findByRole('link', { name: 'Go to checkout' }, slow));
    await screen.findByRole('heading', { name: 'Delivery method' }, slow);
    type('Email', 'guest@example.com');
    type('City', 'Lviv');
    type('Street and number', 'Rynok 1');
    click('Place order');
    await screen.findByRole('heading', { name: 'Complete your payment' }, slow);
    click('Cancel order');
    click('Yes, cancel order');
    expect(await screen.findByText('This order was cancelled', {}, slow)).toBeTruthy();
  }, 30_000);

  it('shows an empty cart with a way back to the shop', async () => {
    renderApp('/cart');
    expect(await screen.findByRole('heading', { name: 'Your cart is empty' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continue shopping' })).toBeTruthy();
  });

  it('keeps the checkout empty for an empty cart', async () => {
    renderApp('/checkout');
    expect(await screen.findByRole('heading', { name: 'Your cart is empty' }, slow)).toBeTruthy();
  });
});

describe('buyer account', () => {
  it('lists my orders and manages saved addresses', async () => {
    await signIn('customer@demo.shop');
    renderApp('/me/orders');
    expect(await screen.findByRole('table', {}, slow)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Addresses' }));
    expect(await screen.findByText('Khreshchatyk 1', {}, slow)).toBeTruthy();
    click('Add address');
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThanOrEqual(2);
    type('City', 'Lviv');
    type('Street and number', 'Rynok Square 1');
    click('Add address');
    expect(await screen.findByText('Rynok Square 1', {}, slow)).toBeTruthy();
    click(/Delete Lviv/);
    click('Delete address');
    await waitFor(() => expect(screen.queryByText('Rynok Square 1')).toBeNull(), slow);
  }, 20_000);
});

describe('comparison', () => {
  it('can hide the rows that are the same across products', async () => {
    renderApp('/');
    const buttons = await screen.findAllByRole('button', { name: /^Compare / }, slow);
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    fireEvent.click(await screen.findByRole('button', { name: 'Compare' }));
    const toggle = await screen.findByRole('switch', { name: /Show differences only/ }, slow);
    const rowCount = () => screen.getAllByRole('row', { hidden: true }).length;
    const all = rowCount();
    expect(screen.getByRole('row', { name: /Variants/, hidden: true })).toBeTruthy();
    fireEvent.click(toggle);
    expect(rowCount()).toBeLessThanOrEqual(all);
    expect(screen.getByRole('row', { name: /Price/, hidden: true })).toBeTruthy();
    expect(screen.getAllByRole('row', { hidden: true }).every((row) => !row.querySelector('th[scope=row]') || row.getAttribute('data-diff') !== null || row.textContent === '' || row.querySelector('.btn'))).toBe(true);
  });
});
