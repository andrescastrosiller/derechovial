// Construye training/derechovial_colab.ipynb: un solo notebook para Google Colab que
//   1) genera datos sintéticos con Gemini (igual que scripts/sintetico.ts),
//   2) entrena un modelo abierto con LoRA (Unsloth),
//   3) lo evalúa contra el modelo base (preguntas nuevas + las 5 preguntas de la app),
//   4) deja probarlo con la misma búsqueda de artículos que usa la app, y
//   5) lo guarda en Google Drive (LoRA y GGUF para Ollama).
//
// El Reglamento, las instrucciones del chat, los sinónimos y las preguntas de evaluación se copian
// del código de la app, así que el notebook no se desfasa: vuelve a correr esto si cambian.
//   npx tsx training/hacer-notebook.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { SITUACIONES } from '../scripts/situaciones.js';
import { FUENTE, UMA_2026 } from '../src/kb.js';
import { NOTA_BUSQUEDA, SIEMPRE, SINONIMOS, SISTEMA } from '../src/prompt.js';
import { PREGUNTAS } from '../scripts/preguntas-eval.js';

const SALIDA = new URL('./derechovial_colab.ipynb', import.meta.url);
// Gist secreto donde se publica el notebook (npm run notebook:publicar) y enlace para abrirlo en Colab.
export const GIST = 'andrescastrosiller/65e8b3fe978bf368c0563d168e41710f';
export const COLAB_URL = `https://colab.research.google.com/gist/${GIST}/derechovial_colab.ipynb`;
// Datos sintéticos ya generados (npm run datos:publicar): el notebook los descarga solo.
export const DATOS_URL = `https://gist.githubusercontent.com/${GIST}/raw/datos_derechovial.jsonl`;
const BOTON = `[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](${COLAB_URL})`;
const datos = JSON.parse(readFileSync(new URL('../data/articulos.json', import.meta.url), 'utf8'));
const frecuencia = JSON.parse(readFileSync(new URL('../data/frecuencia-infracciones.json', import.meta.url), 'utf8'));

const py = (s: string) => JSON.stringify(s); // literal de texto válido en Python
const regexPy = (r: RegExp) => `re.compile(${py(r.source)}${r.flags.includes('i') ? ', re.I' : ''})`;

type Celda = { cell_type: 'markdown' | 'code'; source: string; oculta?: boolean };
const celdas: Celda[] = [];
const md = (s: string) => celdas.push({ cell_type: 'markdown', source: s.trim() });
const code = (s: string, oculta = false) => celdas.push({ cell_type: 'code', source: s.trim(), oculta });

// ======================================================================
md(`
# DerechoVial: entrena tu propio modelo en Colab

${BOTON}

Este notebook hace todo en orden:

1. **Genera datos sintéticos.** Gemini inventa preguntas de conductores a partir del Reglamento de Tránsito de la CDMX y las responde igual que el chat de la app. Cada respuesta se revisa automáticamente.
2. **Entrena** un modelo abierto pequeño (Qwen3 4B) con LoRA sobre esas respuestas.
3. **Evalúa** el modelo base contra el entrenado, con preguntas que no vio y con las 5 preguntas de prueba de la app.
4. **Lo prueba** con tus propias preguntas, usando la misma búsqueda de artículos que la app.
5. **Lo guarda** en tu Google Drive, como adaptador LoRA y como GGUF para Ollama.

El modelo aprende **cómo responder**: pasos cortos, citas, cálculo de multas y jerga. **Los artículos le llegan en cada pregunta**, igual que en la app, así que no tiene que memorizar el Reglamento.

## Antes de correrlo

1. **Clave de Gemini:** en el panel izquierdo, 🔑 *Secretos* → agrega \`GEMINI_API_KEY\` con tu clave de [Google AI Studio](https://aistudio.google.com/apikey) y activa el acceso del notebook. No la pegues en una celda.
2. **GPU:** *Entorno de ejecución → Cambiar tipo de entorno de ejecución → T4 GPU*.
3. *Entorno de ejecución → Ejecutar todas*. Todo se guarda en Google Drive, en la carpeta \`derechovial\`. Si Colab se desconecta, vuelve a ejecutar todo: continúa donde se quedó.

**Tiempos con el plan gratuito:** generar 100 ejemplos nuevos tarda ~20–30 min, entrenar ~20–40 min y evaluar ~30 min.
**Varias corridas:** los ejemplos se acumulan en Drive y nunca se repiten. Al entrenar de nuevo, el modelo anterior se mueve solo a \`versiones/\` y al final se compara con el nuevo.
**Tip:** la generación no usa la GPU. Puedes generar primero con un entorno sin GPU y después cambiar a T4 para entrenar: los datos quedan en Drive.
`);

code(String.raw`
# @title ⚙️ Configuración
USAR_DATOS_PUBLICADOS = True      # @param {type:"boolean"}
GENERAR_DATOS = True              # @param {type:"boolean"}
N_EJEMPLOS = 300                  # @param {type:"integer"}
MODELO_GENERADOR = "gemini-3.1-flash-lite"  # @param ["gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.1-pro-preview"] {allow-input: true}
FRAGMENTOS_CONTEXTO = 8           # @param {type:"integer"}
PAUSA_SEGUNDOS = 4.5              # @param {type:"number"}
ENTRENAR = True                   # @param {type:"boolean"}
MODELO_BASE = "unsloth/Qwen3-4B-Instruct-2507"  # @param ["unsloth/Qwen3-4B-Instruct-2507", "unsloth/Qwen3-1.7B", "unsloth/gemma-3-4b-it", "unsloth/Llama-3.2-3B-Instruct"] {allow-input: true}
MAX_LEN = 12288                   # @param {type:"integer"}
EPOCAS = 2                        # @param {type:"integer"}
N_PRUEBA = 10                     # @param {type:"integer"}
CARPETA = "/content/drive/MyDrive/derechovial"  # @param {type:"string"}

# USAR_DATOS_PUBLICADOS: descarga los ejemplos que ya se generaron en la PC (no gasta cuota de Gemini).
# GENERAR_DATOS: genera con Gemini los que falten hasta N_EJEMPLOS. Desactívalo para no gastar cuota.
# N_EJEMPLOS: total de pares pregunta-respuesta (contando los que ya hay en Drive). Si ya tienes más, no genera nada nuevo:
#   súbelo para generar más. 300-1000 da mejores resultados. Las fracciones que más se multan y las situaciones reales van primero.
# MODELO_GENERADOR: el modelo que escribe las respuestas modelo. Uno más fuerte = mejores datos (el plan gratis limita las solicitudes por día).
# FRAGMENTOS_CONTEXTO: fracciones que elige la búsqueda por ejemplo (la app usa 12). Menos = ejemplos más cortos y entrenamiento más rápido.
# MAX_LEN: tokens máximos por ejemplo. Si la T4 se queda sin memoria, baja a 8192 o usa Qwen3-1.7B.
# N_PRUEBA: preguntas de prueba a evaluar (cada una tarda ~1-2 min por modelo).
`, true);

code(String.raw`
# @title 📦 Instalar Unsloth (entrenamiento rápido en 4 bits) — tarda ~2 min
!pip install -q unsloth
`, true);

code(String.raw`
# @title 🔑 Google Drive y clave de Gemini
import os
from google.colab import drive, userdata
drive.mount("/content/drive")
os.makedirs(CARPETA, exist_ok=True)
try:
    GEMINI_API_KEY = userdata.get("GEMINI_API_KEY")
except Exception:
    GEMINI_API_KEY = None
if not GEMINI_API_KEY:
    print("⚠️ Falta GEMINI_API_KEY en 🔑 Secretos. Sin ella no se pueden generar datos y la búsqueda será solo por palabras.")
else:
    print("Clave de Gemini lista. Archivos en", CARPETA)
`, true);

// ---------- datos copiados de la app ----------
code(`# @title 📜 Reglamento de Tránsito y prompt de la app (copiados del código de la app; no edites esta celda)
import json, re
DATOS = json.loads(${py(JSON.stringify(datos))})
ARTICULOS = DATOS["articulos"]
FUENTE = {"nombre": ${py(FUENTE.nombre)}, "version": ${py(FUENTE.version)}, "url": ${py(FUENTE.url)}}
UMA = ${UMA_2026}
INSTRUCCIONES = ${py(SISTEMA.instrucciones)}
NOTA_BUSQUEDA = ${py(NOTA_BUSQUEDA)}
SIEMPRE = ${JSON.stringify(SIEMPRE)}
SINONIMOS = [
${SINONIMOS.map(([r, s]) => `    (${regexPy(r)}, ${py(s)}),`).join('\n')}
]
# Preguntas de prueba de la app con los hechos que una buena respuesta debe incluir (UMA 2026).
PREGUNTAS_APP = [
${PREGUNTAS.map(p => `    {"id": ${py(p.id)}, "texto": ${py(p.texto)}, "hechos": [\n${p.hechos.map(h => `        (${py(h.desc)}, ${regexPy(h.re)}),`).join('\n')}\n    ]},`).join('\n')}
]
print(f"{len(ARTICULOS)} artículos · {DATOS['version']}")
`, true);

// ---------- búsqueda: traducción a Python de src/kb.ts y src/prompt.ts ----------
const NUCLEO = String.raw`
# @title 🔎 Búsqueda de artículos (la misma que usa la app: palabras + significado)
import math, unicodedata

# --- Búsqueda por palabras (BM25), igual que server/src/kb.ts ---
STOP = set("a al ante con de del el en la las lo los o para por que se si sin su sus un una y e u me mi te tu le les es son como cuando donde cual".split())
def norm(s):
    return re.sub(r"[\u0300-\u036f]", "", unicodedata.normalize("NFD", s.lower()))
def tokens(s):
    return [t for t in re.split(r"[^a-z0-9ñ]+", norm(s)) if len(t) > 1 and t not in STOP]
def stem(t):
    return re.sub(r"(mente|ciones|cion|arse|erse|irse|ando|endo|ados|idas|idos|adas|ado|ida|ido|ada|es|s)$", "", t, count=1) or t

SEGS = []  # cada fracción (I., II., ...) es un fragmento
for art in ARTICULOS:
    partes = re.split(r"\n(?=[IVXL]+\.\s)", art["texto"])
    intro = partes[0]
    for i, p in enumerate(partes):
        m = re.match(r"([IVXL]+)\.", p)
        frac = "" if i == 0 else (m.group(1) if m else "")
        ctx = p if i == 0 else intro.split("\n")[0] + "\n" + p
        terms = {}
        for t in tokens(ctx + " " + art["capitulo"]):
            st = stem(t)
            terms[st] = terms.get(st, 0) + 1
        SEGS.append({"art": art, "ref": f"Artículo {art['numero']}" + (f", fracción {frac}" if frac else ""),
                     "texto": ctx, "terms": terms, "len": sum(terms.values())})
DF = {}
for s in SEGS:
    for t in s["terms"]:
        DF[t] = DF.get(t, 0) + 1
AVG = sum(s["len"] for s in SEGS) / len(SEGS)

def ubicacion(a):
    return " / ".join(x for x in (a["titulo"], a["capitulo"]) if x)
FRAGMENTOS = [{"id": i, "referencia": s["ref"], "articulo": s["art"]["numero"], "ubicacion": ubicacion(s["art"]),
               "texto_literal": s["texto"]} for i, s in enumerate(SEGS)]

def buscar(consulta, maximo=5):
    q = list(dict.fromkeys(stem(t) for t in tokens(consulta)))
    N, k1, b = len(SEGS), 1.4, 0.75
    res = []
    for idx, s in enumerate(SEGS):
        score = 0.0
        for t in q:
            f = s["terms"].get(t)
            if not f:
                continue
            d = DF.get(t, 0)
            idf = math.log(1 + (N - d + 0.5) / (d + 0.5))
            score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * s["len"] / AVG))
        if score > 0:
            res.append((idx, score))
    res.sort(key=lambda x: -x[1])
    return [i for i, _ in res[:maximo]]

# --- Búsqueda por significado (embeddings). Se activa en la celda siguiente si hay clave de Gemini ---
INDICE = None
def buscar_semantico(consulta, maximo=10):
    return []

# --- Prompt de sistema con solo lo relevante, igual que sistemaPara() en server/src/prompt.ts ---
def bloque(a):
    return f'<articulo numero="{a["numero"]}" ubicacion="{ubicacion(a)}">\n{a["texto"]}\n</articulo>'

def sistema_para(mensajes_usuario, max_fragmentos=12, semantica=True):
    ultimo = mensajes_usuario[-1] if mensajes_usuario else ""
    extra = " ".join(s for rx, s in SINONIMOS if rx.search(ultimo))
    consulta = f"{ultimo} {extra}"
    palabras = list(dict.fromkeys(w for w in re.split(r"[^\w.]+", consulta) if len(w) > 3))
    por_palabras = list(dict.fromkeys(
        buscar(consulta, 6) + [i for w in palabras for i in buscar(w, 1)] + buscar("\n".join(mensajes_usuario), 6)))
    por_significado = buscar_semantico("\n".join(mensajes_usuario[-3:]), 10) if semantica else []
    puntaje = {}
    for lista in (por_palabras, por_significado):
        for i, id_ in enumerate(lista):
            puntaje[id_] = puntaje.get(id_, 0) + 1 / (5 + i)
    orden = [FRAGMENTOS[i] for i, _ in sorted(puntaje.items(), key=lambda kv: -kv[1])]
    fijos, vistos, fragmentos = set(SIEMPRE), [], []
    for h in orden:
        if h["articulo"] in fijos or h["referencia"] in vistos or len(fragmentos) >= max_fragmentos:
            continue
        vistos.append(h["referencia"])
        fragmentos.append(f'<fragmento articulo="{h["articulo"]}" referencia="{h["referencia"]}" ubicacion="{h["ubicacion"]}">\n{h["texto_literal"]}\n</fragmento>')
    base = "\n".join(bloque(a) for a in ARTICULOS if a["numero"] in fijos)
    nl = "\n"
    return {
        "instrucciones": f"{INSTRUCCIONES}\n\n{NOTA_BUSQUEDA}",
        "reglamento": f'<reglamento fuente="{FUENTE["url"]}" contenido="parcial">\n{nl.join(fragmentos)}\n{base}\n</reglamento>',
        "referencias": vistos,
    }

def system_para(mensajes_usuario, max_fragmentos=12, semantica=True):
    """Texto completo del prompt de sistema (instrucciones + artículos), como lo recibe el modelo."""
    s = sistema_para(mensajes_usuario, max_fragmentos, semantica)
    return s["instrucciones"] + "\n\n" + s["reglamento"]

print(f"{len(FRAGMENTOS)} fracciones indexadas")
`;
code(NUCLEO, true);

code(String.raw`
# @title 🌐 Gemini: llamadas e índice de búsqueda por significado (se guarda en Drive)
import time, hashlib, requests
import numpy as np

class SinCuota(Exception):
    pass

def gemini(modelo, body, intentos=6):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"
    for i in range(intentos):
        try:
            r = requests.post(url, headers={"x-goog-api-key": GEMINI_API_KEY}, json=body, timeout=300)
        except requests.RequestException as e:
            print("  red:", e); time.sleep(15 * (i + 1)); continue
        if r.ok:
            cand = (r.json().get("candidates") or [{}])[0]
            fin = cand.get("finishReason")
            if fin and fin != "STOP":
                raise RuntimeError(f"finishReason {fin}")
            return "".join(p["text"] for p in cand.get("content", {}).get("parts", []) if p.get("text") and not p.get("thought"))
        if r.status_code == 429 and re.search(r"PerDay|per day|daily", r.text, re.I):
            raise SinCuota(f"Se acabó la cuota diaria de {modelo}")
        if r.status_code == 429 or r.status_code >= 500:
            print(f"  Gemini {r.status_code}, reintento en {15 * (i + 1)} s"); time.sleep(15 * (i + 1)); continue
        raise RuntimeError(f"Gemini {r.status_code}: {r.text[:300]}")
    raise RuntimeError("Gemini no respondió después de varios intentos")

MODELO_EMB = "gemini-embedding-001"
def embeber(textos, tarea):
    r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{MODELO_EMB}:batchEmbedContents",
        headers={"x-goog-api-key": GEMINI_API_KEY}, timeout=60,
        json={"requests": [{"model": f"models/{MODELO_EMB}", "content": {"parts": [{"text": t}]},
                            "taskType": tarea, "outputDimensionality": 768} for t in textos]})
    r.raise_for_status()
    v = np.array([e["values"] for e in r.json()["embeddings"]], dtype=np.float32)
    return v / np.linalg.norm(v, axis=1, keepdims=True)

def cargar_indice():
    huella = hashlib.sha256(json.dumps(ARTICULOS, ensure_ascii=False).encode()).hexdigest()[:16]
    ruta = f"{CARPETA}/embeddings_{huella}.npy"
    if os.path.exists(ruta):
        return np.load(ruta)
    textos = [f"{f['referencia']} ({f['ubicacion']})\n{f['texto_literal']}" for f in FRAGMENTOS]
    partes = []
    for i in range(0, len(textos), 100):
        for intento in range(5):
            try:
                partes.append(embeber(textos[i:i + 100], "RETRIEVAL_DOCUMENT")); break
            except requests.HTTPError as e:
                if intento == 4: raise
                time.sleep(20 * (intento + 1))
    indice = np.vstack(partes)
    np.save(ruta, indice)
    return indice

def buscar_semantico(consulta, maximo=10):
    if INDICE is None or not consulta.strip():
        return []
    try:
        q = embeber([consulta], "RETRIEVAL_QUERY")[0]
        return [int(i) for i in np.argsort(-(INDICE @ q))[:maximo]]
    except Exception as e:
        print("  búsqueda por significado no disponible:", str(e)[:120])
        return []

if GEMINI_API_KEY:
    try:
        INDICE = cargar_indice()
        print(f"Índice por significado listo: {INDICE.shape[0]} fracciones")
    except Exception as e:
        print("No se pudo crear el índice por significado; se usa solo la búsqueda por palabras:", str(e)[:200])

s = sistema_para(["Me agarró el torito, me tomé unas chelas y soplé 0.5"])
print("Ejemplo de búsqueda → fracciones elegidas:", ", ".join(s["referencias"][:8]), "…")
`, true);

// ---------- 1. datos ----------
md(`
## Paso 1 · Datos sintéticos

Para cada fracción del Reglamento, Gemini escribe 4 preguntas en estilos distintos: nervioso, con jerga chilanga, formal, con un dato que cambia la respuesta, o después del hecho. Luego responde cada una **con el mismo prompt y los mismos artículos que usaría la app**.

Antes de guardarla, cada respuesta pasa una revisión automática. Se descartan las que:
- citan artículos que no se le dieron,
- citan textualmente algo que no está en el Reglamento,
- calculan mal una multa en pesos.

Se guarda en Drive después de cada ejemplo. Si se acaba la cuota diaria, vuelve a ejecutar mañana y continúa.
**¿Ya generaste datos en tu PC con \`npm run sintetico\`?** Copia \`server/scripts/out/sintetico/crudo.jsonl\` a la carpeta \`derechovial\` de Drive y este paso los reutiliza.
`);

code(String.raw`
# @title 🧪 Generador y revisión automática
import random

ESTILOS = [
    "nervioso, en el momento, frases cortas y con errores de dedo",
    "coloquial chilango con jerga (el poli, la mordida, el torito, chelas, el corralón, me levantó la grúa)",
    "formal y detallado, como alguien que quiere saber exactamente sus derechos",
    "con un dato que cambia la respuesta (placas de otro estado, moto, taxi, transporte de carga, menor de edad, etc.)",
    "pregunta corta de una línea",
    "después del hecho: ya le pusieron la multa o se llevaron el auto y quiere saber qué sigue",
]
POR_FRAGMENTO = 4
CRUDO = f"{CARPETA}/crudo.jsonl"

def sin_espacios(s):
    return re.sub(r"\s+", " ", s).strip().lower()

MONTO = re.compile(r"\$\s?(\d[\d,]*(?:\.\d{1,2})?)")
def calculos_mal(respuesta):
    """Aritmética de multas: cada monto cerca de una mención de UMA debe ser múltiplo de la UMA o de media UMA
    (descuento del 50%). Los montos redondos ($500, $2,000) no vienen de UMA y no se revisan."""
    mal = []
    for m in MONTO.finditer(respuesta):
        antes = respuesta[max(0, m.start() - 300):m.start()]
        if not re.search(r"UMA|unidades de medida", antes, re.I):
            continue
        pesos = float(m.group(1).replace(",", ""))
        if not pesos or pesos % 50 == 0:
            continue
        mitades = round(pesos / (UMA / 2))
        if mitades > 0 and abs(mitades * UMA / 2 - pesos) <= 1:
            continue
        mal.append(re.sub(r"\s+", " ", respuesta[max(0, m.start() - 40):m.end()]))
    return mal

def revisar(system, respuesta, objetivo):
    en_contexto = {a or b for a, b in re.findall(r'numero="(\d+)"|Artículo (\d+)', system)}
    citas = set()
    # Se ignoran los artículos de otras leyes ("Art. 230 del Código Fiscal").
    otra_ley = re.compile(r"^\s*(?:,?\s*fr(?:acción|\.)?\s*[IVXL]+\s*,?\s*)?(?:del?|de la)\s+(?:C[oó]digo|Ley|Constituci[oó]n)", re.I)
    for m in re.finditer(r"\bArt(?:s?\.|ículos?)\s*((?:\d+(?:\s*(?:,|y|e)\s*)?)+)", respuesta, re.I):
        if otra_ley.match(respuesta[m.end():m.end() + 40]):
            continue
        citas.update(re.findall(r"\d+", m.group(1)))
    inventadas = sorted(citas - en_contexto, key=int)
    ctx = sin_espacios(system)
    comillas = re.findall(r'[“"«]([^”"»\n]{30,})[”"»]', respuesta)
    # Una cita con huecos ("texto [...] texto") se revisa por partes.
    # Las frases en primera persona ("prefiero que me haga la boleta") son lo que la persona puede decir, no citas.
    partes = lambda c: [re.sub(r"^[\s,;:.]+|[\s,;:.]+$", "", sin_espacios(re.sub(r"[*_]", "", p))) for p in re.split(r"\[\s*(?:\.\.\.|…)\s*\]|\.\.\.|…", c)]
    falsas = [c for c in comillas if not re.search(r"\b(me|yo|mi|estoy|prefiero|quiero|usted|por favor)\b", c, re.I)
              and any(len(p) >= 15 and p[:120] not in ctx for p in partes(c))]
    mal = calculos_mal(respuesta)
    problemas = [p for p in [
        len(respuesta.strip()) < 200 and "respuesta muy corta",
        not citas and "no cita artículos",
        inventadas and f"cita artículos que no estaban en el contexto: {', '.join(inventadas)}",
        falsas and f"{len(falsas)} cita(s) textual(es) que no están en el Reglamento",
        mal and f"cálculo en pesos incorrecto: {' | '.join(mal)}",
    ] if p]
    return {"ok": not problemas, "problemas": problemas, "cita_objetivo": objetivo in citas,
            "objetivo_en_contexto": objetivo in en_contexto, "citas": sorted(citas, key=int), "inventadas": inventadas}

ESQUEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["pregunta", "estilo", "puntos_clave"], "properties": {
    "pregunta": {"type": "STRING"}, "estilo": {"type": "STRING"}, "puntos_clave": {"type": "ARRAY", "items": {"type": "STRING"}}}}}

def preguntas_para(f, estilos):
    lista = "\n".join(f"{i + 1}. {e}" for i, e in enumerate(estilos))
    prompt = f"""Este es un fragmento del Reglamento de Tránsito de la Ciudad de México:

<fragmento referencia="{f['referencia']}" ubicacion="{f['ubicacion']}">
{f['texto_literal']}
</fragmento>

Escribe {len(estilos)} preguntas realistas que haría un conductor, ciclista, motociclista o peatón en la CDMX y que se respondan con este fragmento. Una por cada estilo, en este orden:
{lista}

Reglas:
- Escribe como habla la gente, en primera persona, describiendo su situación. No menciones el número de artículo ni copies el texto del reglamento.
- Si el fragmento es puramente administrativo o no le sirve a un ciudadano, haz preguntas sobre a quién aplica o qué significa en la práctica.
- En "puntos_clave" pon de 1 a 3 hechos concretos del fragmento que una buena respuesta debe mencionar."""
    texto = gemini(MODELO_GENERADOR, {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": ESQUEMA}})
    return [p for p in json.loads(texto) if p.get("pregunta", "").strip()]

def preguntas_para_situacion(s, estilos):
    lista = "\n".join(f"{i + 1}. {e}" for i, e in enumerate(estilos))
    prompt = f"""Esta es una situación real que viven conductores en la Ciudad de México:

{s['texto']}

Escribe {len(estilos)} preguntas realistas que haría la persona en esa situación. Una por cada estilo, en este orden:
{lista}

Reglas:
- Escribe como habla la gente, en primera persona, con detalles concretos de su caso (dónde, qué le dijeron, qué trae).
- No menciones números de artículo ni leyes.
- En "puntos_clave" pon de 1 a 3 cosas que la persona necesita saber para resolver su caso."""
    texto = gemini(MODELO_GENERADOR, {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": ESQUEMA}})
    return [p for p in json.loads(texto) if p.get("pregunta", "").strip()]

# Infracciones reales (Datos Abiertos CDMX, SSC, CC BY 4.0): las fracciones que más se multan reciben más preguntas.
FRECUENCIA = ${JSON.stringify(frecuencia.por_fragmento)}
TOTAL_INFRACCIONES = sum(FRECUENCIA.values())

def peso_fragmento(f):
    return 1 + 200 * FRECUENCIA.get(f["referencia"], 0) / TOTAL_INFRACCIONES

def rondas(f):
    return 1 + min(4, int((peso_fragmento(f) - 1) // 8))

def orden_ponderado(xs, peso, semilla=42):
    """Orden aleatorio ponderado con semilla (igual que en sintetico.ts): los de más peso tienden a salir antes."""
    s, llaves = semilla, []
    for x in xs:
        s = (s * 48271) % 2147483647
        llaves.append(-math.log(s / 2147483647) / peso(x))
    orden = sorted(range(len(xs)), key=lambda i: llaves[i])
    return [xs[i] for i in orden]

# Situaciones reales (protocolo de la SSC y dudas frecuentes en la prensa), escritas con palabras propias.
SITUACIONES = ${JSON.stringify(SITUACIONES.map(({ id, fuente, texto }) => ({ id, fuente, texto })))}

def tareas():
    """Fracciones del Reglamento (más rondas para las más multadas) intercaladas con situaciones: una cada dos fracciones."""
    pares = [(f, r) for f in FRAGMENTOS if len(f["texto_literal"]) >= 120 for r in range(rondas(f))]
    fracciones = [{"clave": f"{f['id']}r{r}" if r else str(f["id"]), "fragmento": f["id"], "referencia": f["referencia"],
                   "articulo": f["articulo"], "preguntar": (lambda e, f=f: preguntas_para(f, e))}
                  for f, r in orden_ponderado(pares, lambda p: peso_fragmento(p[0]))]
    situaciones = [{"clave": f"sit-{s['id']}", "fragmento": -2, "referencia": f"Situación ({s['fuente']}): {s['id']}",
                    "articulo": "", "preguntar": (lambda e, s=s: preguntas_para_situacion(s, e))} for s in SITUACIONES]
    salida = []
    while fracciones or situaciones:
        salida += fracciones[:2]
        del fracciones[:2]
        if situaciones:
            salida.append(situaciones.pop(0))
    return salida

def responder(pregunta):
    system = system_para([pregunta], max_fragmentos=FRAGMENTOS_CONTEXTO)
    respuesta = gemini(MODELO_GENERADOR, {"systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": pregunta}]}], "generationConfig": {"maxOutputTokens": 8192}})
    return system, respuesta

DATOS_URL = ${py(DATOS_URL)}

def traer_datos_publicados():
    """Agrega a Drive los ejemplos publicados que todavía no estén (no gasta cuota de Gemini)."""
    try:
        r = requests.get(DATOS_URL, timeout=180)
        r.raise_for_status()
    except Exception as e:
        print("No se pudieron descargar los datos publicados:", str(e)[:200])
        return
    actuales = {h["id"] for h in leer_crudo()}
    nuevos = [l for l in r.text.splitlines() if l.strip() and json.loads(l)["id"] not in actuales]
    with open(CRUDO, "a", encoding="utf-8") as fh:
        fh.write("".join(l + "\n" for l in nuevos))
    print(f"Datos publicados: {len(nuevos)} ejemplos nuevos → {CRUDO}")

def leer_crudo():
    if not os.path.exists(CRUDO):
        return []
    with open(CRUDO, encoding="utf-8") as fh:
        return [json.loads(l) for l in fh if l.strip()]

def generar():
    hechos = leer_crudo()
    listos = {h["id"] for h in hechos}
    print(f"Generador: {MODELO_GENERADOR}. Ya hay {len(hechos)} ejemplos; meta {N_EJEMPLOS}.")
    try:
        for k, t in enumerate(tareas()):
            if len(hechos) >= N_EJEMPLOS:
                break
            if f"{t['clave']}-0" in listos:
                continue
            estilos = [ESTILOS[(k + i) % len(ESTILOS)] for i in range(POR_FRAGMENTO)]
            time.sleep(PAUSA_SEGUNDOS)
            try:
                preguntas = t["preguntar"](estilos)
            except SinCuota:
                raise
            except Exception as e:
                print(f"  {t['referencia']}: no se generaron preguntas ({str(e)[:120]})"); continue
            for i, p in enumerate(preguntas[:POR_FRAGMENTO]):
                if len(hechos) >= N_EJEMPLOS:
                    break
                time.sleep(PAUSA_SEGUNDOS)
                try:
                    system, respuesta = responder(p["pregunta"])
                except SinCuota:
                    raise
                except Exception as e:
                    print(f"  respuesta fallida ({str(e)[:120]})"); continue
                reg = {"id": f"{t['clave']}-{i}", "fragmento": t["fragmento"], "referencia": t["referencia"], "articulo": t["articulo"],
                       "estilo": estilos[i], "puntos_clave": p.get("puntos_clave", []), "pregunta": p["pregunta"],
                       "system": system, "respuesta": respuesta, "revision": revisar(system, respuesta, t["articulo"])}
                with open(CRUDO, "a", encoding="utf-8") as fh:
                    fh.write(json.dumps(reg, ensure_ascii=False) + "\n")
                hechos.append(reg)
                estado = "OK   " if reg["revision"]["ok"] else "RECH."
                print(f"{len(hechos):4}/{N_EJEMPLOS} {estado} {t['referencia']} · {p['pregunta'][:60]!r}")
    except SinCuota as e:
        print(f"\n⏸️ {e}. Lo generado está en Drive; vuelve a ejecutar mañana para continuar, o entrena con lo que hay.")
    return hechos

def exportar(hechos):
    for h in hechos:  # vuelve a revisar con la versión actual de revisar()
        h["revision"] = revisar(h["system"], h["respuesta"], h["articulo"])
    buenos = [h for h in hechos if h["revision"]["ok"]]
    # fragmento -1 = respuestas de Claude y Gemini a las preguntas de la app: siempre para entrenar.
    frags = sorted({h["fragmento"] for h in buenos if h["fragmento"] >= 0})
    random.Random(7).shuffle(frags)
    # ~10% de las fracciones solo para probar, pero siempre deja algo para entrenar (con 1 fracción, nada de prueba).
    prueba = set(frags[:min(len(frags) - 1, max(1, round(len(frags) * 0.1)))])
    def linea(h):
        return json.dumps({"messages": [{"role": "system", "content": h["system"]}, {"role": "user", "content": h["pregunta"]},
                                        {"role": "assistant", "content": h["respuesta"]}],
                           "meta": {"id": h["id"], "referencia": h["referencia"], "articulo": h["articulo"], "estilo": h["estilo"]}},
                          ensure_ascii=False)
    train = [h for h in buenos if h["fragmento"] not in prueba]
    test = [h for h in buenos if h["fragmento"] in prueba]
    if len(buenos) < 20:
        print(f"⚠️ Solo hay {len(buenos)} ejemplos aprobados. Para entrenar en serio hacen falta al menos ~100: vuelve a ejecutar mañana para generar más.")
    for nombre, filas in (("train.jsonl", train), ("test.jsonl", test)):
        with open(f"{CARPETA}/{nombre}", "w", encoding="utf-8") as fh:
            fh.write("".join(linea(h) + "\n" for h in filas))
    n = len(hechos) or 1
    print(f"\n{len(hechos)} generados · {len(buenos)} aprobados ({100 * len(buenos) // n}%) → entrenar {len(train)}, probar {len(test)}")
    de_fraccion = [h for h in hechos if h["fragmento"] >= 0]  # situaciones y comparación no tienen artículo de origen
    nf = len(de_fraccion) or 1
    print(f"Citan el artículo de origen: {100 * sum(h['revision']['cita_objetivo'] for h in de_fraccion) // nf}% · "
          f"la búsqueda lo encontró: {100 * sum(h['revision']['objetivo_en_contexto'] for h in de_fraccion) // nf}%")
    for h in hechos:
        if not h["revision"]["ok"]:
            print(f"  ❌ {h['id']} ({h['referencia']}): {'; '.join(h['revision']['problemas'])}")
    return train, test
`, true);

code(String.raw`
# @title ▶️ Generar (o continuar) los datos
if USAR_DATOS_PUBLICADOS:
    traer_datos_publicados()
if GENERAR_DATOS and GEMINI_API_KEY:
    HECHOS = generar()
else:
    HECHOS = leer_crudo()
    print(f"Sin generar: se usan {len(HECHOS)} ejemplos de {CRUDO}")
TRAIN, TEST = exportar(HECHOS)
`);

code(String.raw`
# @title 👀 Lee algunos ejemplos (revisa la calidad antes de entrenar)
from IPython.display import Markdown, display
for h in random.Random(1).sample(HECHOS, min(3, len(HECHOS))):
    marca = "✅" if h["revision"]["ok"] else "❌ " + "; ".join(h["revision"]["problemas"])
    display(Markdown(f"### {marca} {h['referencia']}\n**Estilo:** {h['estilo']}\n\n> {h['pregunta']}\n\n{h['respuesta']}\n\n---"))
`);

// ---------- 2. entrenar ----------
md(`
## Paso 2 · Entrenar

Usa LoRA en 4 bits: solo se entrena un adaptador pequeño encima del modelo base, lo que cabe en la T4 gratuita.
Se entrena **solo sobre las respuestas**. Las instrucciones y los artículos son contexto: el modelo no gasta esfuerzo en aprender a repetirlos.
`);

code(String.raw`
# @title 🧠 Cargar el modelo base en 4 bits y agregar LoRA
from unsloth import FastLanguageModel
import torch
assert torch.cuda.is_available(), "No hay GPU: Entorno de ejecución → Cambiar tipo → T4 GPU (los datos ya están en Drive)."

if ENTRENAR:
    model, tokenizer = FastLanguageModel.from_pretrained(model_name=MODELO_BASE, max_seq_length=MAX_LEN, load_in_4bit=True)
    model = FastLanguageModel.get_peft_model(
        model, r=16, lora_alpha=16, lora_dropout=0,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        use_gradient_checkpointing="unsloth",  # necesario para ejemplos de ~10K tokens
        random_state=42,
    )
else:  # ya entrenado: carga base + adaptador desde Drive
    model, tokenizer = FastLanguageModel.from_pretrained(model_name=f"{CARPETA}/lora", max_seq_length=MAX_LEN, load_in_4bit=True)
    print("Adaptador cargado de", f"{CARPETA}/lora")
`);

code(String.raw`
# @title 📚 Preparar los ejemplos
from datasets import load_dataset

def contar(ruta):
    if not os.path.exists(ruta):
        return 0
    with open(ruta, encoding="utf-8") as fh:
        return sum(1 for l in fh if l.strip())

n_train, n_test = contar(f"{CARPETA}/train.jsonl"), contar(f"{CARPETA}/test.jsonl")
print(f"En Drive: {n_train} ejemplos para entrenar, {n_test} para probar")
if n_train == 0:
    raise RuntimeError(
        "No hay ejemplos para entrenar (train.jsonl está vacío o no existe). Revisa la salida del Paso 1: "
        "si se acabó la cuota de Gemini, vuelve a ejecutar mañana, o copia crudo.jsonl a la carpeta de Drive "
        f"({CARPETA}) y vuelve a ejecutar el Paso 1.")
archivos = {"train": f"{CARPETA}/train.jsonl"}
if n_test:
    archivos["test"] = f"{CARPETA}/test.jsonl"
datos = load_dataset("json", data_files=archivos)
def a_texto(ej):
    return {"text": tokenizer.apply_chat_template(ej["messages"], tokenize=False)}
train_ds = datos["train"].map(a_texto, remove_columns=datos["train"].column_names)
largos = [len(tokenizer(t, add_special_tokens=False)["input_ids"]) for t in train_ds["text"]]
print(f"{len(train_ds)} ejemplos para entrenar · tokens: máx {max(largos)}, promedio {sum(largos) // len(largos)}")
if max(largos) > MAX_LEN:
    print("⚠️ Hay ejemplos más largos que MAX_LEN y se recortarían. Sube MAX_LEN o baja FRAGMENTOS_CONTEXTO.")

# Marcas de turno del formato de chat del modelo (para entrenar solo sobre la respuesta).
plantilla = tokenizer.chat_template or ""
if "<|im_start|>" in plantilla:          # Qwen
    MARCAS = ("<|im_start|>user\n", "<|im_start|>assistant\n")
elif "<start_of_turn>" in plantilla:     # Gemma
    MARCAS = ("<start_of_turn>user\n", "<start_of_turn>model\n")
elif "<|start_header_id|>" in plantilla: # Llama 3
    MARCAS = ("<|start_header_id|>user<|end_header_id|>\n\n", "<|start_header_id|>assistant<|end_header_id|>\n\n")
else:
    raise ValueError("No reconozco el formato de chat de este modelo: define MARCAS a mano.")
`);

code(String.raw`
# @title 🏋️ Entrenar
import shutil, datetime

def archivar_version_anterior():
    """Mueve el modelo anterior (lora, info, evaluación, gguf) a versiones/vN_fecha para compararlo después."""
    if not os.path.exists(f"{CARPETA}/lora"):
        return
    os.makedirs(f"{CARPETA}/versiones", exist_ok=True)
    n = 1 + sum(1 for d in os.listdir(f"{CARPETA}/versiones") if re.match(r"v\d+_", d))
    fecha = datetime.datetime.fromtimestamp(os.path.getmtime(f"{CARPETA}/lora")).strftime("%Y-%m-%d_%H%M")
    destino = f"{CARPETA}/versiones/v{n}_{fecha}"
    os.makedirs(destino)
    for nombre in ("lora", "info.json", "evaluacion.json", "gguf"):
        if os.path.exists(f"{CARPETA}/{nombre}"):
            shutil.move(f"{CARPETA}/{nombre}", f"{destino}/{nombre}")
    print(f"📦 El modelo anterior quedó en {destino}")
    if os.path.exists(f"{destino}/gguf"):
        print("   (incluye su GGUF de ~2.5 GB: bórralo de Drive si necesitas espacio)")

if ENTRENAR:
    import inspect
    from trl import SFTTrainer, SFTConfig
    from unsloth.chat_templates import train_on_responses_only

    # TRL cambió nombres entre versiones: usa los de la instalada (si no, recortaría a 1024 tokens).
    largo = "max_length" if "max_length" in inspect.signature(SFTConfig).parameters else "max_seq_length"
    tok = "processing_class" if "processing_class" in inspect.signature(SFTTrainer.__init__).parameters else "tokenizer"

    trainer = SFTTrainer(
        model=model, **{tok: tokenizer}, train_dataset=train_ds,
        args=SFTConfig(
            dataset_text_field="text", **{largo: MAX_LEN},
            per_device_train_batch_size=1, gradient_accumulation_steps=8,
            num_train_epochs=EPOCAS, learning_rate=2e-4, warmup_ratio=0.05, lr_scheduler_type="cosine",
            logging_steps=5, optim="adamw_8bit", seed=42, output_dir="salida", report_to="none",
        ),
    )
    trainer = train_on_responses_only(trainer, instruction_part=MARCAS[0], response_part=MARCAS[1])
    stats = trainer.train()
    print(f"Entrenado en {stats.metrics['train_runtime'] / 60:.0f} min · pérdida final {stats.metrics['train_loss']:.3f}")
    archivar_version_anterior()                    # no pierde el modelo de la corrida anterior
    model.save_pretrained(f"{CARPETA}/lora")       # guarda ya, por si Colab se desconecta
    tokenizer.save_pretrained(f"{CARPETA}/lora")
    with open(f"{CARPETA}/info.json", "w", encoding="utf-8") as fh:
        json.dump({"fecha": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"), "modelo_base": MODELO_BASE, "epocas": EPOCAS,
                   "ejemplos_entrenar": len(train_ds), "ejemplos_probar": n_test, "max_len": MAX_LEN,
                   "perdida_final": round(stats.metrics["train_loss"], 4)}, fh, ensure_ascii=False, indent=1)
else:
    print("ENTRENAR=False: se usa el adaptador guardado en Drive")
`);

// ---------- 3. evaluar ----------
md(`
## Paso 3 · ¿Mejoró? Base contra entrenado

Dos pruebas, con el mismo modelo con y sin el adaptador LoRA:
- **Preguntas nuevas**, de fracciones del Reglamento que no se usaron al entrenar: ¿inventa artículos?, ¿cita el correcto?, ¿calcula bien las multas?
- **Las 5 preguntas de prueba de la app**, con 27 hechos clave verificados a mano (celular y placas foráneas, cinturón, grúa, alcoholímetro y mordida). Ojo: los datos publicados incluyen respuestas de Claude y Gemini a estas mismas preguntas, así que esta prueba mide si el modelo aprendió esas respuestas. La prueba justa es la primera.
`);

code(String.raw`
# @title 📊 Evaluar
FastLanguageModel.for_inference(model)

def generar_respuesta(messages, max_new_tokens=1500):
    texto = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    ids = tokenizer(texto, return_tensors="pt", add_special_tokens=False).input_ids.to("cuda")
    out = model.generate(input_ids=ids, max_new_tokens=max_new_tokens, temperature=0.3, do_sample=True)
    return tokenizer.decode(out[0][ids.shape[1]:], skip_special_tokens=True).strip()

def evaluar_nuevas(n):
    filas = []
    if "test" not in datos:
        print("(sin preguntas de prueba: se omite esta parte)")
        return []
    for ej in list(datos["test"])[:n]:
        resp = generar_respuesta(ej["messages"][:2])
        r = revisar(ej["messages"][0]["content"], resp, ej["meta"]["articulo"])
        filas.append({"id": ej["meta"]["id"], "pregunta": ej["messages"][1]["content"], "respuesta": resp, **r})
    return filas

def evaluar_app():
    filas = []
    for p in PREGUNTAS_APP:
        system = system_para([p["texto"]])
        resp = generar_respuesta([{"role": "system", "content": system}, {"role": "user", "content": p["texto"]}])
        logrados = [d for d, rx in p["hechos"] if rx.search(resp)]
        filas.append({"id": p["id"], "pregunta": p["texto"], "respuesta": resp, "hechos": len(logrados),
                      "total": len(p["hechos"]), "faltan": [d for d, _ in p["hechos"] if d not in logrados]})
    return filas

def resumen(nombre, nuevas, app):
    n = len(nuevas) or 1
    print(f"{nombre}")
    print(f"  Preguntas nuevas ({len(nuevas)}): sin artículos inventados {sum(not f['inventadas'] for f in nuevas)}/{len(nuevas)} · "
          f"cita el artículo correcto {sum(f['cita_objetivo'] for f in nuevas)}/{len(nuevas)} · pasa toda la revisión {sum(f['ok'] for f in nuevas)}/{len(nuevas)}")
    vistas = any(str(h.get("id", "")).startswith("cmp-") for h in HECHOS)
    nota = " (⚠️ se entrenó con respuestas a estas preguntas: mide memoria, no si generaliza)" if vistas else ""
    print(f"  Preguntas de la app: {sum(f['hechos'] for f in app)}/{sum(f['total'] for f in app)} hechos clave{nota}")
    for f in app:
        print(f"    {f['id']:15} {f['hechos']}/{f['total']}" + (f"  falta: {'; '.join(f['faltan'])}" if f["faltan"] else ""))

RES = {}
RES["entrenado"] = (evaluar_nuevas(N_PRUEBA), evaluar_app())
with model.disable_adapter():
    RES["base"] = (evaluar_nuevas(N_PRUEBA), evaluar_app())
resumen("MODELO BASE (sin entrenar)", *RES["base"])
resumen("MODELO ENTRENADO", *RES["entrenado"])
with open(f"{CARPETA}/evaluacion.json", "w", encoding="utf-8") as fh:
    json.dump({k: {"nuevas": v[0], "app": v[1]} for k, v in RES.items()}, fh, ensure_ascii=False, indent=1)
`);

code(String.raw`
# @title 🔍 Lado a lado: preguntas de la app
for b, e in zip(RES["base"][1], RES["entrenado"][1]):
    display(Markdown(f"### {e['id']}\n> {e['pregunta']}\n\n#### Base ({b['hechos']}/{b['total']})\n\n{b['respuesta']}\n\n"
                     f"#### Entrenado ({e['hechos']}/{e['total']})\n\n{e['respuesta']}\n\n---"))
`);

code(String.raw`
# @title 📈 Comparar con las versiones anteriores
def leer_json(ruta):
    try:
        with open(ruta, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None

def numero_version(d):
    m = re.match(r"v(\d+)_", d)
    return int(m.group(1)) if m else None

dir_v = f"{CARPETA}/versiones"
anteriores = sorted((d for d in (os.listdir(dir_v) if os.path.isdir(dir_v) else []) if numero_version(d)), key=numero_version)
filas = []
for nombre, ruta in [(d, f"{dir_v}/{d}") for d in anteriores] + [("actual", CARPETA)]:
    ev, info = leer_json(f"{ruta}/evaluacion.json"), leer_json(f"{ruta}/info.json") or {}
    if not ev or "entrenado" not in ev:
        print(f"{nombre}: sin evaluación guardada, se omite")
        continue
    app, nuevas = ev["entrenado"]["app"], ev["entrenado"]["nuevas"]
    filas.append({"version": nombre, "ejemplos": info.get("ejemplos_entrenar", "?"), "perdida": info.get("perdida_final", "?"),
                  "app": sum(f["hechos"] for f in app), "app_total": sum(f["total"] for f in app),
                  "por_pregunta": {f["id"]: f["hechos"] for f in app},
                  "nuevas": f"{sum(f['ok'] for f in nuevas)}/{len(nuevas)}" if nuevas else "-"})

if len(filas) < 2:
    print("Todavía no hay versiones anteriores con evaluación: la comparación aparece desde la segunda vez que entrenes.")
else:
    base = RES["base"][1]
    tabla = ["| Versión | Ejemplos | Pérdida final | Hechos clave (app) | Preguntas nuevas: pasan revisión |", "|---|---|---|---|---|",
             f"| base (sin entrenar) | 0 | - | {sum(f['hechos'] for f in base)}/{sum(f['total'] for f in base)} | - |"]
    tabla += [f"| {f['version']} | {f['ejemplos']} | {f['perdida']} | {f['app']}/{f['app_total']} | {f['nuevas']} |" for f in filas]
    ids = list(filas[-1]["por_pregunta"])
    detalle = ["| Pregunta de la app | " + " | ".join(f["version"] for f in filas) + " |", "|---" * (len(filas) + 1) + "|"]
    detalle += [f"| {i} | " + " | ".join(str(f["por_pregunta"].get(i, "-")) for f in filas) + " |" for i in ids]
    display(Markdown("\n".join(tabla) + "\n\n" + "\n".join(detalle) +
        "\n\n*Los hechos clave de las 5 preguntas de la app son la comparación justa: son las mismas en todas las versiones. "
        "Las preguntas nuevas cambian en cada corrida (la división entrenar/probar depende de los datos), úsalas solo como referencia.*"))
`);

// ---------- 4. probar ----------
md(`
## Paso 4 · Pruébalo

La búsqueda elige los artículos (por palabras y por significado) y el modelo entrenado responde, igual que en la app.
`);

code(String.raw`
# @title 💬 Pregúntale algo
pregunta = "Me agarró el torito, me tomé unas chelas y soplé 0.5. ¿Me van a encerrar?"  # @param {type:"string"}
s = sistema_para([pregunta])
print("Artículos que eligió la búsqueda:", ", ".join(s["referencias"]), "+ procedimiento\n")
display(Markdown(generar_respuesta([{"role": "system", "content": s["instrucciones"] + "\n\n" + s["reglamento"]},
                                    {"role": "user", "content": pregunta}])))
`);

code(String.raw`
# @title 🗨️ (Opcional) Chat con enlace público temporal (Gradio)
import gradio as gr

def responder_chat(mensaje, historial):
    turnos = []
    for h in historial:
        if isinstance(h, dict):
            turnos.append({"role": h["role"], "content": h["content"] if isinstance(h["content"], str) else str(h["content"])})
        else:
            turnos += [{"role": "user", "content": h[0]}, {"role": "assistant", "content": h[1]}]
    turnos.append({"role": "user", "content": mensaje})
    system = system_para([t["content"] for t in turnos if t["role"] == "user"])
    return generar_respuesta([{"role": "system", "content": system}] + turnos[-19:])

gr.ChatInterface(responder_chat, title="DerechoVial (modelo entrenado)").launch(share=True)
`);

// ---------- 5. guardar ----------
md(`
## Paso 5 · Guardar

- \`lora/\`: el adaptador, pocos MB. Se guardó en Drive al terminar de entrenar.
- \`gguf/\`: el modelo completo en 4 bits (~2.5 GB), para [Ollama](https://ollama.com). Tarda ~10 min.
`);

code(String.raw`
# @title 💾 Exportar GGUF para Ollama
model.save_pretrained_gguf(f"{CARPETA}/gguf", tokenizer, quantization_method="q4_k_m")
!ls -la "{CARPETA}/gguf"
`);

md(`
## Siguiente paso: usarlo en la app

1. Descarga de Drive el archivo \`.gguf\`.
2. Crea un archivo \`Modelfile\` con una línea: \`FROM ./nombre-del-archivo.gguf\`.
3. Corre \`ollama create derechovial -f Modelfile\`.

Ollama ofrece una API compatible con OpenAI en \`http://localhost:11434/v1\`. El servidor del chat necesita el conector "OpenAI-compatible" para usarla, y la búsqueda de artículos sigue en el servidor, igual que aquí.
`);

// ======================================================================
const nb = {
  cells: celdas.map(c => ({
    cell_type: c.cell_type,
    metadata: c.oculta ? { cellView: 'form' } : {},
    source: c.source.split('\n').map((l, i, a) => (i < a.length - 1 ? l + '\n' : l)),
    ...(c.cell_type === 'code' ? { execution_count: null, outputs: [] } : {}),
  })),
  metadata: {
    accelerator: 'GPU',
    colab: { gpuType: 'T4', provenance: [], toc_visible: true },
    kernelspec: { display_name: 'Python 3', name: 'python3' },
    language_info: { name: 'python' },
  },
  nbformat: 4,
  nbformat_minor: 0,
};
writeFileSync(SALIDA, JSON.stringify(nb, null, 1));
console.log(`Escrito ${SALIDA.pathname} (${celdas.length} celdas)`);
