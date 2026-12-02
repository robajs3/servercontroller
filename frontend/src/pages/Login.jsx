import { useRef, useState } from 'react';
import { ApiError, post } from '../api.js';
import { useCountdown } from '../hooks.js';
import { useSession } from '../session.jsx';

const FALLBACK_WAIT = 60;   // limit logowania to 5/min; tyle czekamy, gdy serwer nie poda Retry-After

export default function Login() {
  const { refresh, expired } = useSession();
  const [f, setF] = useState({ username: '', password: '', code: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [left, startWait] = useCountdown();
  const pwRef = useRef(null);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    if (left > 0) return;
    setBusy(true); setErr(null);
    try {
      await post('/api/login', f, { auth: false });
      await refresh();                      // nowa sesja i token CSRF; guard przełączy widok
    } catch (x) {
      if (x instanceof ApiError && x.status === 429) {
        startWait(x.retryAfter || FALLBACK_WAIT);
        setErr('Zbyt wiele prób logowania. Odczekaj, zanim spróbujesz ponownie.');
      } else {
        setErr(x instanceof ApiError ? x.message : String(x));
      }
      setF(s => ({ ...s, password: '', code: '' }));
      setBusy(false);
      pwRef.current?.focus();
    }
  };
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>Logowanie</h2>
      {err && <p className="err" role="alert">{err}</p>}
      {expired && !err && <p className="muted" role="status">Sesja wygasła. Zaloguj się ponownie.</p>}
      <label className="sr-only" htmlFor="login-user">Użytkownik</label>
      <input id="login-user" name="username" placeholder="Użytkownik" autoComplete="username" required autoFocus value={f.username} onChange={set('username')} />
      <label className="sr-only" htmlFor="login-pw">Hasło</label>
      <input id="login-pw" ref={pwRef} name="password" type="password" placeholder="Hasło" autoComplete="current-password" required value={f.password} onChange={set('password')} />
      <label className="sr-only" htmlFor="login-code">Kod 2FA (6 cyfr)</label>
      <input id="login-code" name="code" placeholder="Kod 2FA (6 cyfr)" inputMode="numeric" autoComplete="one-time-code"
             required pattern="[0-9]{6}" maxLength={6} title="Kod z aplikacji uwierzytelniającej: 6 cyfr" value={f.code} onChange={set('code')} />
      <button disabled={busy || left > 0}>{left > 0 ? `Spróbuj za ${left} s` : 'Zaloguj'}</button>
    </form>
  );
}