import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

type Turno = { role: 'user' | 'assistant'; content: string };

const EJEMPLOS = [
  'Me detuvo un agente por usar el celular y dice que me va a quitar las placas. Mis placas son del Estado de México.',
  'Estoy en un punto de alcoholímetro y me tomé dos cervezas hace una hora. ¿Qué me va a pasar?',
  'Me estacioné en una vía primaria, regresé y la grúa ya estaba enganchando mi auto.',
  'El agente me dice que si le doy 500 pesos no me multa. ¿Qué hago?',
];
const API = import.meta.env.VITE_API_URL ?? '/api/chat';
const CLAVE = 'chat-turnos';

function cargar(): Turno[] {
  try { return JSON.parse(localStorage.getItem(CLAVE) ?? '[]'); } catch { return []; }
}

// Markdown mínimo y seguro: el texto de la IA nunca se inserta como HTML.
function enLinea(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>);
}
function Markdown({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: { ordenada: boolean; items: string[] } | null = null;
  const cerrar = () => {
    if (!lista) return;
    const items = lista.items.map((it, i) => <li key={i}>{enLinea(it)}</li>);
    bloques.push(lista.ordenada ? <ol key={bloques.length}>{items}</ol> : <ul key={bloques.length}>{items}</ul>);
    lista = null;
  };
  for (const linea of texto.split('\n')) {
    const l = linea.trim();
    const h = /^#{1,4}\s+(.*)$/.exec(l);
    const ul = /^[-*•]\s+(.*)$/.exec(l);
    const ol = /^\d+[.)]\s+(.*)$/.exec(l);
    if (ul || ol) {
      const ordenada = !!ol;
      if (lista && lista.ordenada !== ordenada) cerrar();
      lista ??= { ordenada, items: [] };
      lista.items.push((ul ?? ol)![1]);
      continue;
    }
    cerrar();
    if (!l) continue;
    if (h) bloques.push(<h3 key={bloques.length}>{enLinea(h[1].replace(/\*\*/g, ''))}</h3>);
    else bloques.push(<p key={bloques.length}>{enLinea(l)}</p>);
  }
  cerrar();
  return <>{bloques}</>;
}

export function Chat() {
  const [turnos, setTurnos] = useState<Turno[]>(cargar);
  const [texto, setTexto] = useState(() => { try { return localStorage.getItem('chat-borrador') ?? ''; } catch { return ''; } });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(turnos)); } catch { /* sin almacenamiento */ } }, [turnos]);
  useEffect(() => { try { localStorage.setItem('chat-borrador', texto); } catch { /* sin almacenamiento */ } }, [texto]);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [turnos.length]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || enviando) return;
    const historial: Turno[] = [...turnos, { role: 'user', content: q }];
    setTurnos([...historial, { role: 'assistant', content: '' }]);
    setTexto(''); setError(''); setEnviando(true);
    let respuesta = '';
    const pintar = () => setTurnos([...historial, { role: 'assistant', content: respuesta }]);
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: historial.slice(-19) }) });
      if (!r.ok || !r.body) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error ?? 'No pude conectarme. Revisa tu conexión e intenta de nuevo.');
      }
      const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        buffer += value;
        const eventos = buffer.split('\n\n'); buffer = eventos.pop() ?? '';
        for (const ev of eventos) {
          if (!ev.startsWith('data: ')) continue;
          const d = JSON.parse(ev.slice(6));
          if (d.t) { respuesta += d.t; pintar(); }
          if (d.aviso) { respuesta += `\n\n${d.aviso}`; pintar(); }
          if (d.error) throw new Error(d.error);
        }
      }
      if (!respuesta) throw new Error('No llegó respuesta. Intenta de nuevo.');
    } catch (e) {
      setError(e instanceof Error && e.message !== 'Failed to fetch' ? e.message : 'No pude conectarme con el servidor. El chat necesita que la app esté en su propio sitio web.');
      setTurnos(respuesta ? [...historial, { role: 'assistant', content: respuesta }] : turnos);
      if (!respuesta) setTexto(q);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <article className="chat">
      <h1>Pregúntale a la IA</h1>
      <p className="lead">Cuéntale qué está pasando. Responde con todo lo que dice el Reglamento de Tránsito para tu caso: qué hacer ahora, qué debe hacer el agente, cuánto cuesta y cómo defenderte, con cada artículo citado.</p>

      {turnos.length === 0 && (
        <div className="ejemplos">
          <p className="muted">Ejemplos:</p>
          {EJEMPLOS.map(e => <button key={e} type="button" className="ejemplo" onClick={() => enviar(e)}>{e}</button>)}
        </div>
      )}

      <div className="turnos" aria-live="polite">
        {turnos.map((t, i) => (
          <div key={i} className={'turno ' + t.role}>
            {t.role === 'user' ? <p>{t.content}</p> : t.content ? <Markdown texto={t.content} /> : <p className="muted">Revisando el reglamento…</p>}
          </div>
        ))}
        <div ref={fin} />
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <form className="composer" onSubmit={e => { e.preventDefault(); enviar(texto); }}>
        <label className="field wide">
          <span>Tu situación</span>
          <textarea id="chat-texto" rows={3} value={texto} maxLength={4000} placeholder="Ej. Me detuvieron en Insurgentes por pasarme un alto…"
            onChange={e => setTexto(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(texto); } }} />
        </label>
        <div className="row">
          <button type="submit" disabled={enviando || !texto.trim()}>{enviando ? 'Respondiendo…' : 'Enviar'}</button>
          {turnos.length > 0 && !enviando && <button type="button" className="ghost" onClick={() => { setTurnos([]); setError(''); }}>Nueva conversación</button>}
        </div>
      </form>
      <p className="muted">Información legal general, no asesoría legal. En una emergencia llama al 911. Tus mensajes se envían a Claude (Anthropic) para generar la respuesta.</p>
    </article>
  );
}
