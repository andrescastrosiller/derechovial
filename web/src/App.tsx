import { useEffect, useMemo, useState } from 'react';
import { Chat } from './Chat';
import {
  ALCOHOL_STEPS, FINES, REGLAMENTO, RULES, STOP_STEPS, TICKET_FIELDS, TOW_DOCS, UMA, pesos,
  type Fine, type Step,
} from './content';

type View = 'inicio' | 'preguntar' | 'detenido' | 'alcoholimetro' | 'grua' | 'multa' | 'reglas';
const VIEWS: { id: Exclude<View, 'inicio'>; label: string; hint: string }[] = [
  { id: 'preguntar', label: 'Pregúntale a la IA', hint: 'Cuenta tu situación y recibe la respuesta completa, con artículos' },
  { id: 'detenido', label: 'Me detuvieron', hint: 'Qué debe hacer el agente y cómo guardar sus datos' },
  { id: 'alcoholimetro', label: 'Alcoholímetro', hint: 'El límite, la prueba y qué pasa si no la pasas' },
  { id: 'grua', label: 'Se llevaron mi auto', hint: 'Cuándo procede la grúa y qué llevar al corralón' },
  { id: 'multa', label: 'Tengo una multa', hint: 'Cuánto cuesta, plazo de descuento y cómo impugnar' },
  { id: 'reglas', label: 'Buscar en el reglamento', hint: 'Respuestas cortas con su artículo' },
];

// Almacenamiento local seguro: puede no existir en algunos navegadores.
function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
}
function useStored<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => load(key, initial));
  useEffect(() => save(key, v), [key, v]);
  return [v, setV] as const;
}

const viewFromHash = (): View => {
  const h = location.hash.slice(1);
  return (VIEWS.some(v => v.id === h) ? h : 'inicio') as View;
};

export default function App() {
  const [view, setView] = useState<View>(viewFromHash);
  useEffect(() => {
    const on = () => { setView(viewFromHash()); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  return (
    <>
      <header className="bar">
        <a href="#" className="brand" aria-label="Inicio">
          <span className="mark" aria-hidden="true" />DerechoVial
        </a>
        <nav className="scroll tabs" aria-label="Secciones">
          {VIEWS.map(v => (
            <a key={v.id} href={'#' + v.id} aria-current={view === v.id ? 'page' : undefined}>{v.label}</a>
          ))}
        </nav>
      </header>
      <main>
        {view === 'inicio' && <Home />}
        {view === 'preguntar' && <Chat />}
        {view === 'detenido' && <Stopped />}
        {view === 'alcoholimetro' && <Alcohol />}
        {view === 'grua' && <Tow />}
        {view === 'multa' && <Ticket />}
        {view === 'reglas' && <Search />}
      </main>
      <footer>
        <p>Información legal general, no asesoría legal. Basado en el {REGLAMENTO}. UMA 2026: {pesos(1)} por día.</p>
      </footer>
    </>
  );
}

function Home() {
  return (
    <>
      <section className="hero">
        <div>
          <h1>Si te detienen en la CDMX, aquí está lo que dice la ley</h1>
          <p>Abre la situación en la que estás. Cada paso cita el artículo del Reglamento de Tránsito para que lo puedas mostrar.</p>
          <div className="actions">
            <a className="sos" href="#preguntar">Cuéntale tu situación a la IA</a>
            <a className="sos alt" href="#detenido">Ver qué debe hacer el agente</a>
          </div>
        </div>
      </section>
      <section className="grid">
        {VIEWS.map(v => (
          <a key={v.id} className="card" href={'#' + v.id}>
            <strong>{v.label}</strong>
            <span>{v.hint}</span>
          </a>
        ))}
      </section>
    </>
  );
}

function Steps({ steps, store }: { steps: Step[]; store: string }) {
  const [done, setDone] = useStored<number[]>(store, []);
  const toggle = (i: number) => setDone(d => (d.includes(i) ? d.filter(x => x !== i) : [...d, i]));
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={i}>
          <label>
            <input id={`${store}-${i}`} type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} />
            <span>{s.text}{s.art && <> <em className="art">{s.art}</em></>}</span>
          </label>
        </li>
      ))}
    </ol>
  );
}

function FineCard({ f }: { f: Fine }) {
  return (
    <div className="fine">
      <p><strong>{f.name}</strong> <em className="art">{f.art}</em></p>
      <div className="range">
        {(['Mínima', 'Media', 'Máxima'] as const).map((l, i) => (
          <div key={l}><span>{l}</span><b>{pesos(f.uma[i])}</b><small>{f.uma[i]} UMA</small></div>
        ))}
      </div>
      <p className="muted">Con 50% de descuento si pagas en 30 días: desde {pesos(f.uma[0] / 2)}.{f.points ? ` Además: ${f.points}.` : ''}</p>
      {f.note && <p className="muted">{f.note}</p>}
    </div>
  );
}

type StopLog = { when: string; name: string; badge: string; patrol: string; reason: string; notes: string; where?: string };
const EMPTY_LOG: Omit<StopLog, 'when'> = { name: '', badge: '', patrol: '', reason: '', notes: '' };

function Stopped() {
  const [draft, setDraft] = useStored('stop-draft', EMPTY_LOG);
  const [logs, setLogs] = useStored<StopLog[]>('stop-logs', []);
  const [fineId, setFineId] = useStored('stop-fine', '');
  const [msg, setMsg] = useState('');
  const fine = FINES.find(f => f.id === fineId);
  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft({ ...draft, [k]: e.target.value });

  const store = (where?: string) => {
    const entry: StopLog = { ...draft, when: new Date().toLocaleString('es-MX'), where };
    setLogs([entry, ...logs]);
    setDraft(EMPTY_LOG);
    setMsg('Registro guardado en este dispositivo.');
  };
  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('Guardando…');
    try {
      navigator.geolocation.getCurrentPosition(
        p => store(`${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`),
        () => store(),
        { timeout: 5000 },
      );
    } catch { store(); }
  };

  return (
    <article>
      <h1>Me detuvieron</h1>
      <p className="lead">Mantén la calma, apaga el motor y deja las manos a la vista. Marca cada paso que el agente cumpla.</p>

      <h2>Lo que el agente debe hacer</h2>
      <Steps steps={STOP_STEPS} store="stop-steps" />

      <div className="callout">
        <p><strong>Solo un agente autorizado para infraccionar puede multarte.</strong> Usa brazalete que dice “Autorizado para infraccionar” y un equipo electrónico portátil. La multa se paga en la Tesorería o en línea, nunca al agente. <em className="art">Art. 60, 62 y 64</em></p>
        <p>Solo pueden retener un documento si tus placas son de otro estado o país, o si rebasas el límite de alcohol. <em className="art">Art. 62</em></p>
        <p>Puedes verificar al agente con la app Mi Policía de la SSC.</p>
      </div>

      <h2>¿Qué infracción te dicen?</h2>
      <label className="field">
        <span>Infracción</span>
        <select id="stop-fine" value={fineId} onChange={e => setFineId(e.target.value)}>
          <option value="">Elige una</option>
          {FINES.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      {fine && <FineCard f={fine} />}

      <h2>Guarda los datos del agente</h2>
      <form className="form" onSubmit={onSave}>
        <label className="field"><span>Nombre del agente</span><input id="stop-name" value={draft.name} onChange={set('name')} /></label>
        <label className="field"><span>Número de placa del agente</span><input id="stop-badge" value={draft.badge} onChange={set('badge')} /></label>
        <label className="field"><span>Número de patrulla</span><input id="stop-patrol" value={draft.patrol} onChange={set('patrol')} /></label>
        <label className="field"><span>Motivo que te dio</span><input id="stop-reason" value={draft.reason} onChange={set('reason')} /></label>
        <label className="field wide"><span>Notas</span><textarea id="stop-notes" rows={3} value={draft.notes} onChange={set('notes')} /></label>
        <button type="submit">Guardar con fecha, hora y ubicación</button>
        {msg && <p className="muted" role="status">{msg}</p>}
      </form>

      {logs.length > 0 && (
        <>
          <h2>Registros guardados</h2>
          <ul className="logs">
            {logs.map((l, i) => (
              <li key={i}>
                <b>{l.when}</b>{l.where ? ` · ${l.where}` : ''}
                <div>{[l.name && `Agente: ${l.name}`, l.badge && `Placa: ${l.badge}`, l.patrol && `Patrulla: ${l.patrol}`, l.reason && `Motivo: ${l.reason}`].filter(Boolean).join(' · ')}</div>
                {l.notes && <div className="muted">{l.notes}</div>}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Qué debe tener la boleta</h2>
      <ul>{TICKET_FIELDS.map(t => <li key={t}>{t}</li>)}</ul>
      <p className="muted"><em className="art">Art. 60</em> Si crees que te detuvieron sin motivo o te pidieron dinero, puedes denunciar ante Asuntos Internos de la SSC, la Contraloría o el Ministerio Público (<em className="art">Art. 70</em>).</p>
    </article>
  );
}

function Alcohol() {
  const [contact, setContact] = useStored('ride-contact', { name: '', phone: '' });
  return (
    <article>
      <h1>Alcoholímetro: maneja sin alcohol</h1>
      <div className="stat">
        <div><b>0.4</b><span>mg/L en aire espirado</span></div>
        <div><b>0.8</b><span>g/L en sangre</span></div>
        <div><b>0</b><span>para transporte público, escolar, de carga y emergencias</span></div>
      </div>
      <p className="lead">Esos son los límites legales. Si tomaste, no manejes. <em className="art">Art. 50</em></p>

      <h2>Antes de salir: ¿quién te lleva de regreso?</h2>
      <p>Guarda a alguien de confianza para llamarle o pide un taxi o una app de viajes.</p>
      <div className="form">
        <label className="field"><span>Nombre</span><input id="ride-name" value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })} /></label>
        <label className="field"><span>Teléfono</span><input id="ride-phone" type="tel" inputMode="tel" value={contact.phone} onChange={e => setContact({ ...contact, phone: e.target.value })} /></label>
      </div>
      {contact.phone && (
        <p><a className="sos" href={'tel:' + contact.phone.replace(/[^\d+]/g, '')}>Llamar a {contact.name || 'mi contacto'}</a> <span className="muted">{contact.phone}</span></p>
      )}

      <h2>Si no pasas la prueba</h2>
      <div className="stat danger">
        <div><b>20 a 36 h</b><span>de arresto, sin opción de pagar multa</span></div>
        <div><b>6</b><span>puntos a tu licencia</span></div>
        <div><b>Corralón</b><span>para tu auto, más arrastre y almacenaje</span></div>
      </div>
      <p className="muted">Además retienen tu licencia (<em className="art">Art. 62</em>). Si el auto es de otra persona y no cumples la sanción en 30 días, el dueño paga 60 UMA, unos {pesos(60)}, para recuperarlo (<em className="art">Art. 50</em>).</p>

      <h2>Cómo debe ser la revisión</h2>
      <Steps steps={ALCOHOL_STEPS} store="alcohol-steps" />
      <p className="muted">Estás obligado a hacerte la prueba si la autoridad lo pide (<em className="art">Art. 50</em>). Pide tu copia de la tirilla de resultados.</p>

      <div className="callout">
        <p><strong>Próximamente:</strong> mapa de zonas donde históricamente hay revisiones, para que planees cómo regresar.</p>
      </div>
    </article>
  );
}

function Tow() {
  const [present, setPresent] = useStored<'' | 'si' | 'no'>('tow-present', '');
  return (
    <article>
      <h1>Se llevaron mi auto</h1>
      <p className="lead">La grúa solo procede en los casos que lista el Artículo 67.</p>

      <h2>¿Estabas presente cuando te multaron por estacionarte?</h2>
      <div className="choice" role="radiogroup">
        <label><input id="tow-si" type="radio" name="tow" checked={present === 'si'} onChange={() => setPresent('si')} /> Sí, estaba ahí</label>
        <label><input id="tow-no" type="radio" name="tow" checked={present === 'no'} onChange={() => setPresent('no')} /> No estaba</label>
      </div>
      {present === 'si' && (
        <div className="callout">
          <p>En la mayoría de las faltas de estacionamiento, si estás presente y retiras el auto justo después de la multa, <strong>no procede la grúa</strong>. <em className="art">Art. 67 fr. II</em></p>
          <p>Excepción: si hay menores, personas mayores de 65, personas con discapacidad o mascotas a bordo, el agente impone la multa y espera a que alguien se haga cargo de ellas antes de remitir el auto. <em className="art">Art. 67</em></p>
        </div>
      )}
      {present === 'no' && (
        <div className="callout"><p>Si no estabas, la grúa procede en las faltas de estacionamiento que lista el Art. 30 (por ejemplo, banqueta, ciclovía o vía primaria). <em className="art">Art. 67 fr. II</em></p></div>
      )}

      <h2>Otros casos en que procede</h2>
      <ul>
        <li>Te detienen por cualquier falta y tienes multas sin pagar de más de 30 días. <em className="art">Art. 67 fr. I</em></li>
        <li>Rebasas el límite de alcohol. <em className="art">Art. 67 fr. VI</em></li>
        <li>Auto abandonado en la vía pública. <em className="art">Art. 67 fr. III</em></li>
      </ul>
      <p>No pueden llevarse autos con permiso para personas con discapacidad ni los que transportan sustancias peligrosas. <em className="art">Art. 68</em></p>
      <p>Antes del arrastre, el agente debe sellar el auto para proteger lo que hay dentro. <em className="art">Art. 67</em></p>

      <h2>Qué llevar al corralón</h2>
      <Steps steps={TOW_DOCS.map(t => ({ text: t, art: '' }))} store="tow-docs" />
      <p className="muted"><em className="art">Art. 67</em> Si no aparecen en el sistema, tendrás que presentarlos en físico.</p>
    </article>
  );
}

function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d + n);
}
const todayIso = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

function Ticket() {
  const [date, setDate] = useStored('ticket-date', '');
  const [fineId, setFineId] = useStored('ticket-fine', '');
  const fine = FINES.find(f => f.id === fineId);
  const deadline = date ? addDays(date, 30) : null;
  const left = deadline ? Math.ceil((deadline.getTime() - addDays(todayIso(), 0).getTime()) / 86400000) : null;

  return (
    <article>
      <h1>Tengo una multa</h1>
      <p className="lead">Tienes 30 días naturales desde la notificación para pagar con 50% de descuento. <em className="art">Art. 62</em></p>

      <div className="form">
        <label className="field"><span>Fecha de la boleta</span><input id="ticket-date" type="date" value={date} max={todayIso()} onChange={e => setDate(e.target.value)} /></label>
        <label className="field"><span>Infracción</span>
          <select id="ticket-fine" value={fineId} onChange={e => setFineId(e.target.value)}>
            <option value="">Elige una</option>
            {FINES.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
      </div>

      {deadline && left !== null && (
        <div className={'stat' + (left < 0 ? ' danger' : '')}>
          <div><b>{left < 0 ? 'Vencido' : left}</b><span>{left < 0 ? 'ya pasó el plazo del descuento' : left === 1 ? 'día para el descuento' : 'días para el descuento'}</span></div>
          <div><b>{deadline.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</b><span>último día con 50%</span></div>
        </div>
      )}
      {fine && <FineCard f={fine} />}
      <p className="muted">Montos calculados con la UMA 2026 ({pesos(1)}). El monto exacto lo define el sistema según si eres reincidente (<em className="art">Art. 59 II d y 64</em>). Hay excepciones al descuento en el Art. 30 fr. XXI y Art. 33 fr. II.</p>

      <h2>Puntos</h2>
      <p>Tu licencia se cancela al juntar 12 puntos y no podrás tramitar otra en 3 años. Cada punto dura un año desde la boleta. <em className="art">Art. 66</em></p>

      <h2>Si no estás de acuerdo</h2>
      <ul>
        <li>Recurso de inconformidad ante la autoridad que te multó.</li>
        <li>Demanda ante el Tribunal de Justicia Administrativa de la CDMX.</li>
        <li>Amparo.</li>
        <li>Multas captadas por cámara: recurso de revisión en línea ante la Consejería Jurídica.</li>
      </ul>
      <p className="muted"><em className="art">Art. 69</em> Un abogado puede decirte cuál conviene en tu caso.</p>
    </article>
  );
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function Search() {
  const [q, setQ] = useStored('rules-q', '');
  const hits = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return RULES.filter(r => words.every(w => norm(`${r.title} ${r.text} ${r.tags} ${r.art}`).includes(w)));
  }, [q]);
  return (
    <article>
      <h1>Buscar en el reglamento</h1>
      <label className="field">
        <span>¿Qué quieres saber?</span>
        <input id="rules-q" type="search" placeholder="Ej. placas, grúa, descuento, celular" value={q} onChange={e => setQ(e.target.value)} />
      </label>
      <p className="muted">{hits.length} {hits.length === 1 ? 'resultado' : 'resultados'}</p>
      <div className="rules">
        {hits.map(r => (
          <section key={r.title} className="rule">
            <h2>{r.title}</h2>
            <p>{r.text}</p>
            <em className="art">{r.art}</em>
          </section>
        ))}
      </div>
      <p className="muted">UMA 2026 = {UMA.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })}.</p>
    </article>
  );
}
