import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import MasterView from './MasterView';
import { DataProvider } from '../store/DataStore';

let mockUser;
vi.mock('../store/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const appointment = {
  id: 7, patientId: 3, patientName: 'Ionescu Maria', contact: '+40741101001',
  doctorId: 1, doctor: 'Dr. Andrei Popa', date: '2030-01-10', time: '10:00', status: 'pending', notes: null,
};

const renderPage = () => render(
  <BrowserRouter>
    <DataProvider>
      <MasterView />
    </DataProvider>
  </BrowserRouter>,
);

describe('MasterView', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url.includes('/api/appointments')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [appointment], pagination: { total: 1, page: 1, limit: 25, totalPages: 1 } }) });
      }
      if (url.includes('/api/doctors')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 1, firstName: 'Andrei', lastName: 'Popa', specialization: 'General' }]) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ bookedSlots: {}, closedDays: {} }) });
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows staff the appointment list with a confirm action for pending bookings', async () => {
    mockUser = { id: 1, role: 'assistant', firstName: 'Elena' };
    renderPage();
    expect(screen.getByRole('heading', { name: 'Appointments' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Ionescu Maria')).toBeInTheDocument());
    expect(screen.getByTitle('Confirm')).toBeInTheDocument();
  });

  it('opens the booking form without an appointment type field', async () => {
    mockUser = { id: 1, role: 'assistant', firstName: 'Elena' };
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /New appointment/ }));
    expect(await screen.findByText('Day and time')).toBeInTheDocument();
    expect(screen.queryByText(/Type/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Search for a patient')).toBeInTheDocument();
  });

  it('shows a patient their own upcoming appointments with a cancel button', async () => {
    mockUser = { id: 5, role: 'patient', firstName: 'Maria', patientId: 3 };
    renderPage();
    expect(screen.getByRole('heading', { name: 'My appointments' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('at 10:00')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Cancel/ })).toBeInTheDocument();
  });
});
