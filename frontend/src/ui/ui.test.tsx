import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert, Button, ConfirmDialog, Dialog, EmptyState, ErrorMessage, Pager, Progress, Quantity, Stepper, Switch, Tabs, TextField, ToastProvider, useToast } from './index';
import { ApiError } from '../shared/api';

afterEach(cleanup);

describe('Button', () => {
  it('fires clicks, and is inert while disabled or loading', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Button disabled onClick={onClick}>Save</Button>);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<Button loading onClick={onClick}>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-busy')).toBe('true');
  });
});

describe('fields', () => {
  it('wires label, hint and error to the control', () => {
    const { rerender } = render(<TextField label="Email" hint="We never share it" />);
    const input = screen.getByLabelText('Email');
    expect(input.getAttribute('aria-describedby')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    rerender(<TextField label="Email" hint="We never share it" error="Enter a valid email" />);
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Enter a valid email');
  });

  it('toggles a switch and steps a quantity within limits', () => {
    const onChange = vi.fn();
    render(<><Switch label="In stock only" onChange={onChange} /><Quantity label="Quantity" value={2} min={1} max={3} onChange={onChange} /></>);
    fireEvent.click(screen.getByRole('switch', { name: 'In stock only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect((screen.getByRole('button', { name: 'Decrease quantity' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('disables quantity buttons at the limits', () => {
    render(<Quantity label="Quantity" value={1} min={1} max={1} onChange={() => undefined} />);
    expect((screen.getByRole('button', { name: 'Decrease quantity' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Increase quantity' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Tabs', () => {
  it('selects with the arrow keys and exposes aria-selected', () => {
    function Harness() {
      const [value, setValue] = useState<'a' | 'b'>('a');
      return <Tabs label="Mode" value={value} onChange={setValue} items={[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }]}>panel {value}</Tabs>;
    }
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'One' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Two' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('panel b');
  });
});

describe('Dialog', () => {
  it('opens, closes on Escape and on the close button, and labels itself', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Dialog open={false} onClose={onClose} title="Details">Body</Dialog>);
    expect(screen.queryByText('Body')).toBeNull();
    rerender(<Dialog open onClose={onClose} title="Details">Body</Dialog>);
    expect(screen.getByRole('dialog', { hidden: true }).getAttribute('aria-labelledby')).toBeTruthy();
    expect(screen.getByText('Body')).toBeTruthy();
    fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('cancel', { cancelable: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('confirms and cancels a destructive action', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog open title="Delete it?" confirmLabel="Delete" destructive onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep', hidden: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Toast', () => {
  it('announces a toast and dismisses it', async () => {
    vi.useFakeTimers();
    function Trigger() {
      const toast = useToast();
      return <button onClick={() => toast({ title: 'Saved', tone: 'success' })}>go</button>;
    }
    render(<MemoryRouter><ToastProvider><Trigger /></ToastProvider></MemoryRouter>);
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByText('Saved')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(5300); });
    expect(screen.queryByText('Saved')).toBeNull();
    vi.useRealTimers();
  });
});

describe('feedback and navigation', () => {
  it('renders stepper state, progress values and empty states', () => {
    render(<>
      <Stepper label="Steps" steps={[{ label: 'Cart', state: 'done' }, { label: 'Pay', state: 'current' }, { label: 'Done', state: 'upcoming' }]} />
      <Progress label="Usage" value={30} />
      <EmptyState title="Nothing here" />
      <Alert tone="success" title="Done">All good</Alert>
    </>);
    expect(screen.getByRole('list', { name: 'Steps' }).querySelector('[aria-current="step"]')?.textContent).toBe('Pay');
    expect(screen.getByRole('progressbar', { name: 'Usage' }).getAttribute('aria-valuenow')).toBe('30');
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeTruthy();
    expect(screen.getByText('All good')).toBeTruthy();
  });

  it('shows API errors with status and code, and pages through results', () => {
    const onChange = vi.fn();
    render(<><ErrorMessage error={new ApiError(409, 'INSUFFICIENT_STOCK', 'Only 1 left')} /><Pager page={2} limit={10} total={35} onChange={onChange} /></>);
    expect(screen.getByRole('alert').textContent).toContain('Only 1 left');
    expect(screen.getByRole('alert').textContent).toContain('409');
    fireEvent.click(screen.getByRole('button', { name: /Previous/ }));
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(onChange).toHaveBeenNthCalledWith(1, 1);
    expect(onChange).toHaveBeenNthCalledWith(2, 3);
  });
});
