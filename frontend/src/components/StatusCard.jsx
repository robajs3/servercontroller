import { useRef, useState } from 'react';
import { action, get } from '../api.js';
import { useMsg, usePoll } from '../hooks.js';
import { Msg, Pill, Time, Tile, Updated } from './ui.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';

const LABEL = { ONLINE: 'ONLINE', OFFLINE: 'OFFLINE', BOOTING: 'URUCHAMIANIE…', SHUTTING_DOWN: 'WYŁĄCZANIE…' };
const CLS = { ONLINE: 'ok', OFFLINE: 'bad' };
// Czas odpowiedzi do kafelka: „brak” gdy sonda nie przeszła, „–” gdy przeszła, ale agent nie podał czasu (null)
const fmtMs = (ok, v) => (ok ? (v != null ? `${v.toFixed(1)} ms` : '–') : 'brak');

export default function StatusCard({ name }) {
  const { data: s, error, updatedAt, reload } = usePoll(() => get('/api/status'), [], 5000);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useMsg();
  const [busy, setBusy] = useState(false);
  const [dlg, setDlg] = useState(null);   // null | 'wake' | 'shutdown'
  const [dlgErr, setDlgErr] = useState(null);
  const pwRef = useRef(null);

  const close = () => { setDlg(null); setPw(''); setDlgErr(null); };

  // Sukces zamyka okno i pokazuje komunikat pod kartą. Błąd (np. złe hasło) zostawia okno otwarte
  // z komunikatem w środku, żeby można było poprawić hasło bez ponownego otwierania.
  const run = async (url, body) => {
    setBusy(true);
    setDlgErr(null);
    const res = await action(url, body);
    setBusy(false);
    if (res.ok) {
      setMsg(res);
      close();
    } else {
      setDlgErr(res.message || 'Akcja nie powiodła się.');
      if (dlg === 'shutdown') { setPw(''); pwRef.current?.focus(); }
    }
    reload();
  };

  // Przyciski zależne od stanu serwera. Dopóki nie ma żadnej odpowiedzi (ładowanie, błąd), oba są nieaktywne.
  // Przy braku świeżych danych (stale, worker stoi) WoL zostaje aktywny: serwer może być wyłączony, a stanu nie znamy.
  const state = s && !s.stale ? s.state : null;
  const canWake = !busy && !!s && state !== 'ONLINE' && state !== 'BOOTING' && state !== 'SHUTTING_DOWN';
  const canShutdown = !busy && state === 'ONLINE';

  return (
    <section className="card">
      <h3>{name}</h3>
      <Updated at={updatedAt} error={error} />
      {!s ? (error ? <p className="err">{error}</p> : '…') : s.stale ? (
        <><Pill cls="warn">BRAK DANYCH</Pill><p className="muted">Worker nie zapisuje pomiarów.</p></>
      ) : (
        <div className="metrics">
          <Tile wide label="Status" sub={s.host}>
            <span><Pill cls={CLS[s.state] || 'warn'}>{LABEL[s.state] || '—'}</Pill></span>
          </Tile>
          <Tile label="ICMP" value={fmtMs(s.icmp_ok, s.icmp_ms)} />
          <Tile label="TCP" value={fmtMs(s.tcp_ok, s.tcp_ms)} />
          {s.since && <Tile wide label="Od"><b className="t-val net"><Time iso={s.since} /></b></Tile>}
        </div>
      )}
      <div className="ctrl">
        <button onClick={() => setDlg('wake')} disabled={!canWake}>Włącz (WoL)</button>
        <button className="danger" onClick={() => setDlg('shutdown')} disabled={!canShutdown}>Wyłącz</button>
      </div>
      <Msg msg={msg} onClose={() => setMsg(null)} />

      <ConfirmDialog open={dlg === 'wake'} title={`Włączyć ${name}?`} confirmLabel="Wyślij WoL"
                     busy={busy} error={dlg === 'wake' ? dlgErr : null} onConfirm={() => run('/api/actions/wake')} onCancel={close}>
        <p>Do serwera {name} zostanie wysłany pakiet Wake-on-LAN.</p>
      </ConfirmDialog>

      <ConfirmDialog open={dlg === 'shutdown'} title={`Wyłączyć ${name}?`} confirmLabel="Wyłącz" danger
                     busy={busy} error={dlg === 'shutdown' ? dlgErr : null} onConfirm={() => run('/api/actions/shutdown', { password: pw })} onCancel={close}>
        <label>Hasło do konta
          <input ref={pwRef} type="password" autoComplete="current-password" required
                 value={pw} onChange={e => setPw(e.target.value)} />
        </label>
      </ConfirmDialog>
    </section>
  );
}