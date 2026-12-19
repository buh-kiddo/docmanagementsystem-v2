import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ApprovalPanel, { canActOnStep } from './ApprovalPanel';

const manager = { id: 'm1', role: 'manager' };
const user = { id: 'u1', role: 'user' };
const step = (overrides) => ({ id: 's1', position: 1, name: 'Manager approval', approverRole: 'manager', status: 'pending', ...overrides });

describe('canActOnStep', () => {
  it('lets any manager act on a manager step', () => {
    expect(canActOnStep(step(), manager)).toBe(true);
    expect(canActOnStep(step(), user)).toBe(false);
  });

  it('only lets the named person act on a named step', () => {
    const named = step({ approverRole: null, approverUserId: 'u1' });
    expect(canActOnStep(named, user)).toBe(true);
    expect(canActOnStep(named, manager)).toBe(false);
  });

  it('ignores steps that are not pending', () => {
    expect(canActOnStep(step({ status: 'waiting' }), manager)).toBe(false);
  });
});

describe('ApprovalPanel', () => {
  it('offers to send a draft for approval', () => {
    const onSubmit = vi.fn();
    render(<ApprovalPanel doc={{ workflow: 'draft', approval: [] }} user={user} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(onSubmit).toHaveBeenCalled();
  });

  it('needs a comment before rejecting', () => {
    const onReject = vi.fn();
    render(
      <ApprovalPanel
        doc={{ workflow: 'pending', approval: [step()] }}
        user={manager}
        onApprove={vi.fn()}
        onReject={onReject}
      />
    );
    const reject = screen.getByRole('button', { name: 'Reject' });
    expect(reject).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Comment'), { target: { value: 'Wrong price' } });
    expect(reject).toBeEnabled();
  });
});
