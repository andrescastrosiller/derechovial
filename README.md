# DerechoVial

[![CI](https://github.com/andrescastrosiller/derechovial/actions/workflows/ci.yml/badge.svg)](https://github.com/andrescastrosiller/derechovial/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/gist/andrescastrosiller/65e8b3fe978bf368c0563d168e41710f/derechovial_colab.ipynb)

**Tus derechos frente a un agente de tránsito en la Ciudad de México, en el celular y con el artículo exacto del Reglamento.**

DerechoVial es una app web (PWA), Android y iPhone para conductores en la CDMX:

- **Guías paso a paso** para cuando te detiene un agente, el alcoholímetro, la grúa y el corralón, y las multas. Funcionan sin internet.
- **Multas en UMA y en pesos** (mínima, media y máxima), con el descuento del 50% por pronto pago y cuenta regresiva del plazo.
- **Buscador del Reglamento** con respuestas cortas y su artículo.
- **Registro de detenciones** en tu dispositivo, con ubicación opcional y un contacto de emergencia.
- **Chat con IA** (Gemini o Claude): le cuentas tu situación y responde con los artículos del Reglamento de Tránsito que aplican, citados.
- **Conector MCP** para que Claude, ChatGPT u otra IA consulte el texto literal del Reglamento.
- **Entrenamiento de un modelo propio** con datos sintéticos, en Google Colab.

> **Aviso:** DerechoVial da información legal general basada en el Reglamento de Tránsito de la Ciudad de México (última reforma publicada en la Gaceta Oficial el 10 de octubre de 2025). No es asesoría legal. Si hay detenidos, lesionados o daños, consulta a un abogado. En una emergencia llama al 911.

```
web/      App (React + TypeScript + Vite, PWA). Pantallas y textos legales en web/src/content.ts
server/   Servidor Node: sirve la app, el chat (/api/chat, Gemini o Claude) y el conector MCP (/mcp)
Dockerfile  Una sola imagen para Google Cloud Run
```

## Correrlo en tu computadora

Necesitas Node.js 22 o más nuevo (https://nodejs.org).

1. Clona el repositorio y abre la carpeta en tu editor (VS Code, Cursor, etc.).
2. En una terminal ejecuta:

```
cd web
npm install
npm run dev
```

Eso abre la app en http://localhost:5173 y se recarga sola cuando editas.

### Probar el chat con IA en local

El chat usa Gemini 3.8 Flash por defecto y necesita `GEMINI_API_KEY`. Para usar Claude, pon `AI_PROVIDER=claude` y `ANTHROPIC_API_KEY`. Las claves pueden ir en `server/.env` (copia `server/.env.example`; `.env` no se sube a git) o en la terminal. En una segunda terminal:

```
cd server
npm install
$env:GEMINI_API_KEY="tu-clave"        # PowerShell, o en server/.env
npm run dev
```

Con los dos corriendo, el chat de http://localhost:5173 ya habla con el servidor (Vite reenvía `/api` al puerto 3000).

Para probarlo todo junto como en producción: `npm run build` en `web`, luego en `server` ejecuta `$env:STATIC_DIR="..\web\dist"; npm run dev` y abre http://localhost:3000.

### Pruebas

```
cd server
npm test            # conector MCP (15 pruebas)
npm run test:chat   # chat con Claude y Gemini simulados, sin claves (20 pruebas; compila antes web/)
```

## Dónde cambiar cosas

- Textos legales, multas, pasos: `web/src/content.ts` (actualiza `UMA` cada febrero).
- Instrucciones del chat (cómo responde la IA): `server/src/prompt.ts`.
- Texto del Reglamento: `server/data/articulos.json`, se regenera con `npm run build-kb` (ver server/README.md). Después corre `npm run build-embeddings` para actualizar el índice de búsqueda por significado (`server/data/embeddings.json`).
- Cómo elige el chat qué artículos mandar a la IA: `server/src/prompt.ts` (`sistemaPara`). Junta la búsqueda por palabras con la búsqueda por significado y agrega siempre los artículos de procedimiento. Con `CONTEXTO=completo` manda el Reglamento entero. Para medir la búsqueda: `npx tsx --env-file=.env scripts/eval-busqueda.ts`.

## Publicar en Google Cloud Run

Con la CLI de Google Cloud instalada y un proyecto creado:

```
gcloud run deploy derechovial --source . --region us-central1 --allow-unauthenticated --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```

Antes, guarda la clave en Secret Manager con el nombre `gemini-api-key`. Para usar Claude en producción, agrega `--set-env-vars AI_PROVIDER=claude` y el secreto `ANTHROPIC_API_KEY=anthropic-api-key:latest`.

## App Android

La app Android está en `web/android` (Capacitor). Lleva la web app dentro del APK, así que las guías, multas y registros funcionan sin internet. El chat llama al servidor publicado.

**Una sola vez:**

1. Instala [Android Studio](https://developer.android.com/studio). Trae el SDK de Android y el JDK que necesita Gradle.
2. Publica el servidor (sección anterior) y pon su URL en `web/.env.android`, por ejemplo `VITE_API_URL=https://derechovial-xxxx.a.run.app/api/chat`. Este archivo queda dentro del APK, así que no pongas claves ahí.

**Cada vez que cambies la web:**

```
cd web
npm run android:sync    # compila la web en modo android y la copia a web/android
npm run android:open    # abre el proyecto en Android Studio: ▶ Run al emulador o a tu celular
npm run android:apk     # o genera el APK de prueba sin abrir Android Studio
```

El APK queda en `web/android/app/build/outputs/apk/debug/app-debug.apk`. Para Play Store usa *Build → Generate Signed App Bundle* en Android Studio.

**Probar contra tu servidor local** (con `cd server; npm run dev` corriendo): `npm run android:local`, y después ▶ Run en el emulador. El emulador ve tu PC como `10.0.2.2`. Antes de publicar vuelve a correr `npm run android:sync`: el modo local permite conexiones sin cifrar.

- Íconos y pantalla de inicio: edita `web/assets/*.svg` y corre `npx @capacitor/assets generate --android`.
- Nombre e identificador (`mx.derechovial.app`): `web/capacitor.config.ts` y `web/android/app/src/main/res/values/strings.xml`.
- El servidor permite que la app llame al chat (CORS para `https://localhost`). Para permitir otros orígenes usa `ORIGENES_EXTRA`.

## App de iPhone

La app de iPhone está en `web/ios` (Capacitor, igual que la de Android): lleva la web app dentro, funciona sin internet y el chat llama al servidor publicado.

**Necesitas una Mac.** Xcode solo existe para macOS, así que desde Windows no se puede compilar ni probar en el simulador. Lo que sí se puede hacer desde Windows: editar la web (`web/src`) y empujar a GitHub; el CI compila la app de iPhone en una Mac de GitHub y avisa si algo falla.

**Una sola vez (en la Mac):**

1. Instala [Xcode](https://apps.apple.com/app/xcode/id497799835) desde la App Store y ábrelo una vez para que instale sus componentes.
2. Pon la URL del servidor en `web/.env.ios` (la misma que en `web/.env.android`). Este archivo queda dentro de la app, así que no pongas claves ahí.

**Cada vez que cambies la web:**

```
cd web
npm install
npm run ios:sync    # compila la web en modo ios y la copia a web/ios
npm run ios:open    # abre el proyecto en Xcode: elige un iPhone del simulador y ▶ Run
```

**Probar en tu propio iPhone:** conéctalo por cable, en Xcode ve a *App → Signing & Capabilities*, elige tu Apple ID en *Team* y ▶ Run. Con un Apple ID gratis la app dura 7 días en el teléfono; para TestFlight o la App Store necesitas el Apple Developer Program (99 USD al año) y *Product → Archive*.

**Probar contra tu servidor local** (con `cd server; npm run dev` corriendo en la Mac): `npm run ios:local` y ▶ Run en el simulador. Antes de publicar vuelve a correr `npm run ios:sync`.

- Íconos y pantalla de inicio: edita `web/assets/ios/*.svg` y corre `npm run ios:assets`. El ícono de iPhone va cuadrado y sin transparencia (iOS redondea las esquinas solo), por eso tiene su propia copia.
- Permiso de ubicación, barra de estado y otros ajustes de iOS: `web/ios/App/App/Info.plist`. Versión e identificador: en Xcode, *App → General*.
- El servidor ya permite que la app de iPhone llame al chat (origen `capacitor://localhost`).

## Entrenar un modelo propio (datos sintéticos + Colab)

[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/gist/andrescastrosiller/65e8b3fe978bf368c0563d168e41710f/derechovial_colab.ipynb)

Todo está en un solo notebook: `server/training/derechovial_colab.ipynb`. Ábrelo en [Google Colab](https://colab.research.google.com) con *Archivo → Subir notebook*.

1. En 🔑 *Secretos*, agrega `GEMINI_API_KEY` y activa el acceso del notebook.
2. Elige *Entorno de ejecución → T4 GPU*.
3. Usa *Ejecutar todas*.

El notebook:
- genera preguntas y respuestas sintéticas con Gemini, con la misma búsqueda de artículos y el mismo prompt que la app, y las revisa automáticamente;
- entrena Qwen3 4B con LoRA;
- compara el modelo base contra el entrenado (preguntas nuevas + las 5 preguntas de la app con 27 hechos clave);
- te deja chatear con el modelo;
- lo guarda en Google Drive (carpeta `derechovial`), como LoRA y como GGUF para Ollama.

Si Colab se desconecta, vuelve a ejecutar todo: continúa donde se quedó.

El notebook trae copiados el Reglamento, las instrucciones del chat, los sinónimos y las preguntas de evaluación. Si cambias cualquiera de ellos, regenéralo y actualiza el enlace con `npm run notebook:publicar` en `server/`. El notebook está en un gist secreto: no aparece en búsquedas, pero cualquiera con el enlace puede verlo.

Las respuestas de la comparación de modelos (Claude y Gemini, `scripts/out/respuestas*.json`) también se usan para entrenar: `npm run importar-comparacion` las agrega con el contexto que manda la app y la misma revisión automática. Como son las 5 preguntas de prueba de la app, después de eso la prueba justa del notebook es la de preguntas nuevas.

También puedes generar los datos en tu PC con `npm run sintetico` (`N=1000 npm run sintetico` para más). Para que el notebook los reutilice, súbelos con `npm run datos:publicar`: el notebook los descarga solo.

### Qué preguntas genera

El generador no reparte las preguntas al azar entre las fracciones del Reglamento:

- **Según las multas reales.** `data/frecuencia-infracciones.json` cuenta las 249,251 infracciones que levantaron los agentes de la SSC con equipo electrónico de enero a septiembre de 2025 (Datos Abiertos CDMX). Las fracciones que más se multan salen antes y reciben hasta 5 rondas de preguntas. La más común es el Art. 30, fr. V (estacionarse donde hay señal o guarnición amarilla): 24% de todas las multas. Actualízalo con `npm run frecuencia-infracciones` en `server/`.
- **Situaciones reales.** `server/scripts/situaciones.ts` tiene 29 situaciones que no salen de una sola fracción: cómo debe identificarse el agente, la grúa con alguien adentro, qué piden en el depósito, la fotocívica, el carril del Metrobús. Vienen del Protocolo de Actuación Policial de la SSC en materia de circulación (Acuerdo 56/2015) y de dudas que la prensa trata seguido. El protocolo es de 2015 y nombra al Reglamento anterior, así que solo inspira las preguntas: las respuestas se basan únicamente en el Reglamento vigente.

El modelo entrenado aprende el estilo y la jerga. Los artículos le siguen llegando en el prompt, así que no inventa el Reglamento de memoria.

## Contribuir

Los cambios son bienvenidos: abre un issue o un pull request. Antes de enviarlo, corre las pruebas (`npm run lint` y `npm run build` en `web/`; `npm test` y `npm run test:chat` en `server/`). GitHub Actions las corre en cada pull request.

Si encuentras un error en lo que dice la app sobre el Reglamento, abre un issue con el artículo y la fracción.

Nunca subas claves: van en `server/.env`, que git ignora.

## Licencia

El código está bajo la [licencia MIT](LICENSE). El texto del Reglamento de Tránsito de la Ciudad de México es una publicación oficial del Gobierno de la Ciudad de México ([fuente](https://paot.org.mx/centro/reglamentos/df/pdf/2025/RGTO_TRANSITO_CDMX_10_10_2025.pdf)).

`server/data/frecuencia-infracciones.json` se calcula con [Infracciones al Reglamento de Tránsito de la Ciudad de México, Equipos Electrónicos](https://datos.cdmx.gob.mx/dataset/infracciones-al-reglamento-de-transito-de-la-ciudad-de-mexico-equipos-electronicos), de la Secretaría de Seguridad Ciudadana, publicado en Datos Abiertos CDMX bajo la licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es). Solo se guardan conteos por fracción, sin ubicaciones ni folios.
