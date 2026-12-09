import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DataProvider, useData } from './DataStore';

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'admin', token: 't' } }),
}));

const doctors = [{ id: 1, firstName: 'Andrei', lastName: 'Popa', specialization: 'Generală' }];

describe('DataStore', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url.includes('/api/doctors')) return Promise.resolve({ ok: true, json: () => Promise.resolve(doctors) });
      if (url.includes('/api/appointments/slots/1')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ bookedSlots: { '2030-01-10': ['10:00'] }, closedDays: {} }) });
      }
      return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  const wrapper = ({ children }) => <DataProvider>{children}</DataProvider>;

  it('loads the doctor list for a logged-in user', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    await waitFor(() => expect(result.current.doctors).toHaveLength(1));
    expect(result.current.doctors[0].lastName).toBe('Popa');
  });

  it('returns booked slots for a doctor', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    const slots = await result.current.fetchDoctorSlots(1, '2030-01-07', '2030-01-18');
    expect(slots.bookedSlots['2030-01-10']).toEqual(['10:00']);
  });

  it('falls back to empty slots when the server fails', async () => {
    const { result } = renderHook(() => useData(), { wrapper });
    const slots = await result.current.fetchDoctorSlots(99, '2030-01-07', '2030-01-18');
    expect(slots).toEqual({ bookedSlots: {}, closedDays: {} });
  });
});
