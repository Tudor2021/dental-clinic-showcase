import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Odontogram from './Odontogram';

const teeth = (container) => [...container.querySelectorAll('[data-tooth]')].map((b) => Number(b.dataset.tooth));

describe('Odontogram', () => {
  it('shows the 32 permanent teeth in exam-sheet order for adults', () => {
    const { container } = render(<Odontogram mode="adult" />);
    const order = teeth(container);
    expect(order).toHaveLength(32);
    expect(order.slice(0, 16)).toEqual([18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]);
    expect(order.slice(16)).toEqual([48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]);
  });

  it('shows the 20 primary teeth for children', () => {
    const { container } = render(<Odontogram mode="child" />);
    const order = teeth(container);
    expect(order).toEqual([55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75]);
  });

  it('shows both sets for mixed dentition, primary rows next to the midline', () => {
    const { container } = render(<Odontogram mode="both" />);
    const order = teeth(container);
    expect(order).toHaveLength(52);
    expect(order[16]).toBe(55); // upper primary row after the upper permanent row
    expect(order.at(-1)).toBe(38);
  });

  it('paints missing teeth black and reports clicks', () => {
    const onSelect = vi.fn();
    render(<Odontogram mode="adult" statusByTooth={{ 36: 'MISSING' }} onSelect={onSelect} />);
    const tooth = screen.getByRole('button', { name: /Tooth 36/ });
    expect(tooth.dataset.status).toBe('MISSING');
    expect(tooth.style.background).toBe('rgb(17, 24, 39)');
    fireEvent.click(tooth);
    expect(onSelect).toHaveBeenCalledWith(36);
  });
});
