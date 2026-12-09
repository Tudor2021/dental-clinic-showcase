import { Link } from 'react-router-dom';
import { CLINIC } from '../config/clinic';
import styles from './PrivacyPage.module.css';

// TEMPLATE — the clinic must review this text (ideally with its DPO / lawyer)
// and fill in the operator details before going live.
export default function PrivacyPage() {
  const contact = [CLINIC.address, CLINIC.phone, CLINIC.email].filter(Boolean).join(' · ') || '[datele de contact ale clinicii]';
  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>← Înapoi</Link>
      <h1>Politica de confidențialitate</h1>
      <p className={styles.draft}>
        Document șablon — trebuie verificat și completat de clinică înainte de utilizare.
      </p>

      <h2>Cine prelucrează datele</h2>
      <p>Operatorul datelor este {CLINIC.name}, {contact}.</p>

      <h2>Ce date prelucrăm</h2>
      <ul>
        <li>Date de identificare și contact: nume, CNP, data nașterii, telefon, email (opțional), județ și localitate.</li>
        <li>Date medicale: istoric medical, alergii, medicație, starea dinților, tratamente, fotografii și radiografii.</li>
        <li>Programări și mesajele SMS de reamintire trimise.</li>
      </ul>

      <h2>De ce</h2>
      <p>
        Pentru acordarea tratamentului stomatologic, ținerea fișei medicale, gestionarea programărilor
        și — doar dacă vă exprimați acordul — trimiterea de SMS-uri de reamintire.
      </p>

      <h2>Cine are acces</h2>
      <p>
        Doar personalul clinicii (medici, asistenți, recepție), în limita atribuțiilor. Fiecare modificare a
        datelor medicale este înregistrată (cine și când). Pozele și radiografiile sunt stocate privat și nu
        sunt accesibile public.
      </p>

      <h2>Cât timp păstrăm datele</h2>
      <p>[Perioada de păstrare a documentelor medicale, conform legislației în vigoare.]</p>

      <h2>Drepturile dumneavoastră</h2>
      <p>
        Aveți dreptul de acces, rectificare, restricționare, portabilitate și opoziție, precum și dreptul de a
        retrage acordul pentru SMS-uri oricând. Pentru exercitarea lor ne puteți contacta la datele de mai sus.
        Aveți dreptul să depuneți plângere la ANSPDCP.
      </p>

      <h2>Cookie-uri</h2>
      <p>
        Site-ul folosește doar un cookie strict necesar pentru menținerea sesiunii de autentificare. Nu folosim
        cookie-uri de urmărire sau publicitate.
      </p>
    </div>
  );
}
