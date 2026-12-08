import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SNAP } from '../cameraUrls.js';

// Podgląd kamery na pulpicie: odświeżany co 10 s, tylko gdy karta jest widoczna.
// Gdy pobranie zdjęcia się nie uda, zamiast zepsutego obrazka jest komunikat, a kolejne odświeżenie próbuje ponownie.
export default function CameraSnap() {
  const img = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && img.current) img.current.src = `${SNAP}?t=${Date.now()}`;
    }, 10000);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="card">
      <div className="row"><h3>Kamera</h3><Link className="tab" to="/camera">Na żywo</Link></div>
      {failed && <p className="err" role="alert">Kamera niedostępna. Kolejna próba za kilka sekund.</p>}
      <img ref={img} className="cam" alt="Podgląd kamery" src={SNAP} hidden={failed}
           onLoad={() => setFailed(false)} onError={() => setFailed(true)} />
    </section>
  );
}
