import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { fetchWithAuth } from '../utils/fetchWithAuth';

// Small shared cache for data many pages need (the doctor list) plus helpers
// for slot lookups. Appointments are always read from / written to the server
// directly: bookings are validated there (free slot, working day, holidays),
// so they are never queued offline.

const DataContext = createContext(null);

export const DataProvider = ({ children }) => {
  const { user } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  const fetchDoctors = useCallback(async () => {
    try {
      const res = await fetchWithAuth('/api/doctors');
      if (res.ok) setDoctors(await res.json());
    } catch { /* offline — keep the last list */ }
  }, []);

  useEffect(() => {
    if (!user) { setDoctors([]); return undefined; }
    fetchDoctors();
    const online = () => setIsOffline(false);
    const offline = () => setIsOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [user, fetchDoctors]);

  // Booked hours and closed days (holidays, leave) for a doctor in a date range
  const fetchDoctorSlots = useCallback(async (doctorId, dateFrom, dateTo) => {
    try {
      const params = new URLSearchParams({ dateFrom, dateTo });
      const res = await fetchWithAuth(`/api/appointments/slots/${doctorId}?${params}`);
      if (res.ok) return await res.json();
    } catch { /* fall through */ }
    return { bookedSlots: {}, closedDays: {} };
  }, []);

  // Appointments for one doctor in a date range (calendar)
  const fetchDoctorAppointments = useCallback(async (doctorId, dateFrom, dateTo) => {
    try {
      const params = new URLSearchParams({ doctorId: String(doctorId), dateFrom, dateTo, limit: '500' });
      const res = await fetchWithAuth(`/api/appointments?${params}`);
      if (res.ok) return (await res.json()).data || [];
    } catch { /* fall through */ }
    return [];
  }, []);

  return (
    <DataContext.Provider value={{ doctors, fetchDoctors, isOffline, fetchDoctorSlots, fetchDoctorAppointments }}>
      {children}
    </DataContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(DataContext);
