import { useState } from 'react';
import { Link } from 'react-router-dom';
import Odontogram from '../components/Odontogram';
import {
  Calendar, Shield, Clock, Phone, MapPin,
  CheckCircle, Smile, Heart, Zap,
  ChevronRight, Sparkles, Users, ArrowRight,
} from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import { CLINIC, OPENING_HOURS } from '../config/clinic';
import styles from './LandingPage.module.css';

const SERVICES = [
  { icon: Smile,    title: 'Routine check-up',      desc: 'Full examination, X-rays and a personalized treatment plan.' },
  { icon: Sparkles, title: 'Professional whitening',    desc: 'Safe teeth whitening with visible results after the first session.' },
  { icon: Heart,    title: 'Cleaning and scaling', desc: 'Professional cleaning for healthy gums and fresh breath.' },
  { icon: Shield,   title: 'Fillings and treatments', desc: 'Pain-free aesthetic restorations with the latest materials.' },
  { icon: Zap,      title: 'Orthodontics',             desc: 'Fixed or invisible braces for a perfectly aligned smile.' },
  { icon: Users,    title: 'Dental implants',          desc: 'High-quality implants that last for years.' },
];

const STEPS = [
  { num: '01', title: 'Create an account',  desc: 'Sign up with your phone number, or we set up your account at the clinic.' },
  { num: '02', title: 'Pick a time',  desc: 'Choose the doctor, day and free slot that suit you.' },
  { num: '03', title: 'Visit the clinic',    desc: 'The clinic confirms your appointment and you get an SMS reminder the day before.' },
];

// Statuses pre-filled in the landing-page odontogram so it looks like a real chart
const DEMO_TEETH = { 18: 'MISSING', 16: 'ROOT_CANAL', 26: 'FILLED', 36: 'CROWN', 46: 'IMPLANT', 25: 'CARIES', 38: 'MISSING', 47: 'TO_EXTRACT' };
const STATUS_CYCLE = ['HEALTHY', 'CARIES', 'FILLED', 'ROOT_CANAL', 'CROWN', 'IMPLANT', 'TO_EXTRACT', 'MISSING'];

const TOUR = [
  { Icon: Smile, title: 'FDI dental chart', text: 'Laid out like the exam sheet: 18–11 | 21–28 / 48–41 | 31–38, primary teeth for children, color-coded statuses, treatment history per tooth.' },
  { Icon: Calendar, title: 'No double bookings', text: 'Hourly slots, days off and computed public holidays (including Orthodox Easter), with double booking blocked even at database level.' },
  { Icon: Shield, title: 'Protected medical records', text: 'Alerts (anticoagulants, allergies) everywhere, server-side roles, per-device sessions, identity checks for accounts created online.' },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [tourTeeth, setTourTeeth] = useState(DEMO_TEETH);
  const [tourMode, setTourMode] = useState('adult');

  return (
    <div className={styles.page}>

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className={styles.heroBg} />
        <div className={styles.heroInner}>
          <div className={styles.heroBadge}>
            <CheckCircle size={14} />
            <span>{OPENING_HOURS}</span>
          </div>

          <h1 className={styles.heroTitle}>
            Your smile,<br />
            <span className={styles.heroAccent}>our priority</span>
          </h1>

          <p className={styles.heroSub}>
            Modern dental care in a friendly, relaxed setting. Book online in seconds.
          </p>

          <div className={styles.heroCta}>
            {user ? (
              <Link to={user.role === 'patient' ? '/appointments' : '/today'} className={styles.ctaPrimary}>
                <Calendar size={18} />
                {user.role === 'patient' ? 'My appointments' : "Today's schedule"}
                <ChevronRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/register" className={styles.ctaPrimary}>
                  <Calendar size={18} />
                  Book now
                </Link>
                <Link to="/login" className={styles.ctaSecondary}>
                  I have an account
                  <ChevronRight size={16} />
                </Link>
              </>
            )}
          </div>
        </div>

        <div className={styles.heroVisual}>
          <div className={styles.heroCard}>
            <div className={styles.heroCardTop}>
              <div className={styles.hcAvatar}>
                <Smile size={28} color="#2563eb" />
              </div>
              <div>
                <div className={styles.hcName}>Online booking</div>
                <div className={styles.hcSpec}>Choose the doctor, day and time</div>
              </div>
            </div>
            <div className={styles.hcSlots}>
              <div className={styles.hcSlotsLabel}>Hourly appointments, for example</div>
              <div className={styles.hcSlotsRow}>
                {['09:00', '11:00', '14:00', '16:00'].map(t => (
                  <span key={t} className={styles.slot}>{t}</span>
                ))}
              </div>
            </div>
            <div className={styles.hcConfirm}>
              <CheckCircle size={14} color="#10b981" />
              <span>SMS reminder the day before</span>
            </div>
            <div className={`${styles.hcConfirm} ${styles.hcInfo}`}>
              <Shield size={14} color="#2563eb" />
              <span>Your medical file, always at hand</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Services ─────────────────────────────────────────── */}
      <section className={styles.section} id="services">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Services</span>
          <h2>Everything you need for a healthy smile</h2>
          <p>We offer a full range of dental services, using the latest equipment.</p>
        </div>

        <div className={styles.serviceGrid}>
          {SERVICES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className={styles.serviceCard}>
              <div className={styles.serviceIcon}>
                <Icon size={22} color="#2563eb" />
              </div>
              <h3>{title}</h3>
              <p>{desc}</p>
              <Link to={user ? '/appointments' : '/register'} className={styles.serviceLink}>
                Book <ArrowRight size={14} />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section className={styles.sectionAlt} id="how-it-works">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Quick & easy</span>
          <h2>Book in 3 simple steps</h2>
          <p>No phone calls, no waiting. Manage everything online, at any time.</p>
        </div>

        <div className={styles.steps}>
          {STEPS.map(({ num, title, desc }) => (
            <div key={num} className={styles.step}>
              <div className={styles.stepNum}>{num}</div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </div>
          ))}
        </div>

        <div className={styles.stepsCta}>
          <Link to={user ? '/appointments' : '/register'} className={styles.ctaPrimary}>
            Get started <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      {/* ── Interactive tour ─────────────────────────────────── */}
      <section className={styles.sectionAlt} id="demo">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Try it</span>
          <h2>The dental chart, right in your browser</h2>
          <p>Tap a tooth to change its status — the same component doctors use in the app.</p>
        </div>
        <div className={styles.tour}>
          <div className={styles.tourChart}>
            <p className={styles.tourHint}>View: <strong>{tourMode === 'adult' ? 'adult' : 'adult + primary'}</strong> ·{' '}
              <button type="button" className={styles.link} onClick={() => setTourMode((m) => (m === 'adult' ? 'both' : 'adult'))}>
                {tourMode === 'adult' ? 'show primary teeth too' : 'adult only'}
              </button>
            </p>
            <Odontogram
              mode={tourMode}
              statusByTooth={tourTeeth}
              onSelect={(n) => setTourTeeth((t) => ({ ...t, [n]: STATUS_CYCLE[(STATUS_CYCLE.indexOf(t[n] || 'HEALTHY') + 1) % STATUS_CYCLE.length] }))}
            />
          </div>
          <div className={styles.tourFeatures}>
            {TOUR.map(({ Icon, title, text }) => (
              <div key={title} className={styles.tourFeature}>
                <h3><Icon size={18} color="#2563eb" /> {title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Contact ──────────────────────────────────────────── */}
      <section className={styles.contactSection} id="contact">
        <div className={styles.contactGrid}>
          <div className={styles.contactInfo}>
            <span className={styles.pill}>Contact</span>
            <h2>We're here for you</h2>
            <div className={styles.contactItems}>
              {CLINIC.address && (
                <div className={styles.contactItem}>
                  <MapPin size={18} color="#2563eb" />
                  <span>{CLINIC.address}</span>
                </div>
              )}
              {CLINIC.phone && (
                <div className={styles.contactItem}>
                  <Phone size={18} color="#2563eb" />
                  <a href={`tel:${CLINIC.phone.replace(/\s/g, '')}`}>{CLINIC.phone}</a>
                </div>
              )}
              <div className={styles.contactItem}>
                <Clock size={18} color="#2563eb" />
                <span>{OPENING_HOURS}</span>
              </div>
            </div>
          </div>

          <div className={styles.contactCta}>
            <h3>Ready to smile?</h3>
            <p>Pick the day and time that suit you, right from your phone.</p>
            <Link to={user ? '/appointments' : '/register'} className={styles.ctaPrimary}>
              <Calendar size={18} />
              Book an appointment
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>© {new Date().getFullYear()} {CLINIC.name}</span>
          <Link to="/privacy">Privacy policy</Link>
        </div>
      </footer>
    </div>
  );
}
