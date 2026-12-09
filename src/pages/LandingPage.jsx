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
  { icon: Smile,    title: 'Control de rutină',      desc: 'Examinare completă, radiografii și plan de tratament personalizat.' },
  { icon: Sparkles, title: 'Albire profesională',    desc: 'Albire dentară sigură cu rezultate vizibile după prima ședință.' },
  { icon: Heart,    title: 'Igienizare și detartraj', desc: 'Curățare profesională pentru gingii sănătoase și respirație proaspătă.' },
  { icon: Shield,   title: 'Obturații și tratamente', desc: 'Restaurări estetice cu materiale de ultimă generație, fără durere.' },
  { icon: Zap,      title: 'Ortodonție',             desc: 'Aparate dentare fixe sau invizibile pentru un zâmbet perfect aliniat.' },
  { icon: Users,    title: 'Implantologie',          desc: 'Implanturi dentare de înaltă calitate cu durată de viață îndelungată.' },
];

const STEPS = [
  { num: '01', title: 'Îți faci cont',  desc: 'Te înregistrezi cu numărul de telefon sau îți facem contul direct la clinică.' },
  { num: '02', title: 'Alegi ora',  desc: 'Alegi medicul, ziua și ora liberă care ți se potrivește.' },
  { num: '03', title: 'Vii la clinică',    desc: 'Clinica îți confirmă programarea și primești SMS de reamintire cu o zi înainte.' },
];

// Statuses pre-filled in the landing-page odontogram so it looks like a real chart
const DEMO_TEETH = { 18: 'MISSING', 16: 'ROOT_CANAL', 26: 'FILLED', 36: 'CROWN', 46: 'IMPLANT', 25: 'CARIES', 38: 'MISSING', 47: 'TO_EXTRACT' };
const STATUS_CYCLE = ['HEALTHY', 'CARIES', 'FILLED', 'ROOT_CANAL', 'CROWN', 'IMPLANT', 'TO_EXTRACT', 'MISSING'];

const TOUR = [
  { Icon: Smile, title: 'Odontogramă FDI', text: 'Ca pe foaia de examen: 18–11 | 21–28 / 48–41 | 31–38, dentiție temporară pentru copii (din CNP), stări colorate, istoric de tratamente pe dinte.' },
  { Icon: Calendar, title: 'Programări fără suprapuneri', text: 'Sloturi orare, zile libere și sărbători legale calculate (inclusiv Paștele ortodox), protecție la dublă programare chiar și în baza de date.' },
  { Icon: Shield, title: 'Fișă medicală protejată', text: 'Alerte (anticoagulant, alergii) peste tot, roluri pe server, sesiuni per dispozitiv, verificarea identității pentru conturile create online.' },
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
            Zâmbetul tău,<br />
            <span className={styles.heroAccent}>prioritatea noastră</span>
          </h1>

          <p className={styles.heroSub}>
            Îngrijire dentară modernă, într-un mediu prietenos și relaxant.
            Programează-te online în câteva secunde.
          </p>

          <div className={styles.heroCta}>
            {user ? (
              <Link to={user.role === 'patient' ? '/appointments' : '/today'} className={styles.ctaPrimary}>
                <Calendar size={18} />
                {user.role === 'patient' ? 'Programările mele' : 'Programul zilei'}
                <ChevronRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/register" className={styles.ctaPrimary}>
                  <Calendar size={18} />
                  Programează-te acum
                </Link>
                <Link to="/login" className={styles.ctaSecondary}>
                  Am deja cont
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
                <div className={styles.hcName}>Programare online</div>
                <div className={styles.hcSpec}>Alegi medicul, ziua și ora</div>
              </div>
            </div>
            <div className={styles.hcSlots}>
              <div className={styles.hcSlotsLabel}>Sloturi disponibile azi</div>
              <div className={styles.hcSlotsRow}>
                {['09:00', '11:00', '14:00', '16:00'].map(t => (
                  <span key={t} className={styles.slot}>{t}</span>
                ))}
              </div>
            </div>
            <div className={styles.hcConfirm}>
              <CheckCircle size={14} color="#10b981" />
              <span>Reamintire prin SMS cu o zi înainte</span>
            </div>
            <div className={`${styles.hcConfirm} ${styles.hcInfo}`}>
              <Shield size={14} color="#2563eb" />
              <span>Fișa medicală, mereu la îndemână</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Services ─────────────────────────────────────────── */}
      <section className={styles.section} id="servicii">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Servicii</span>
          <h2>Tot ce ai nevoie pentru un zâmbet sănătos</h2>
          <p>Oferim o gamă completă de servicii stomatologice, folosind echipamente de ultimă generație.</p>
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
                Programează <ArrowRight size={14} />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section className={styles.sectionAlt} id="cum-functioneaza">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Simplu & Rapid</span>
          <h2>Programare în 3 pași simpli</h2>
          <p>Fără telefoane, fără așteptare. Gestionează totul online, oricând.</p>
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
            Începe acum <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      {/* ── Interactive tour ─────────────────────────────────── */}
      <section className={styles.sectionAlt} id="demo">
        <div className={styles.sectionHead}>
          <span className={styles.pill}>Încearcă</span>
          <h2>Fișa dentară, direct în browser</h2>
          <p>Apasă pe un dinte ca să-i schimbi starea — exact componenta folosită de medici în aplicație.</p>
        </div>
        <div className={styles.tour}>
          <div className={styles.tourChart}>
            <p className={styles.tourHint}>Mod: <strong>{tourMode === 'adult' ? 'adult' : 'adult + temporari'}</strong> ·{' '}
              <button type="button" className={styles.link} onClick={() => setTourMode((m) => (m === 'adult' ? 'both' : 'adult'))}>
                {tourMode === 'adult' ? 'arată și dinții temporari' : 'doar adult'}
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
            <h2>Suntem aici pentru tine</h2>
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
            <h3>Gata să zâmbești?</h3>
            <p>Alege ziua și ora care ți se potrivesc, direct de pe telefon.</p>
            <Link to={user ? '/appointments' : '/register'} className={styles.ctaPrimary}>
              <Calendar size={18} />
              Programează-te
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>© {new Date().getFullYear()} {CLINIC.name}</span>
          <Link to="/confidentialitate">Politica de confidențialitate</Link>
        </div>
      </footer>
    </div>
  );
}
