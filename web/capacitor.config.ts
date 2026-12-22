import type { CapacitorConfig } from '@capacitor/cli';

// Apps Android (web/android) e iPhone (web/ios): empaquetan web/dist dentro de la app
// (las guías funcionan sin internet). El chat llama al servidor que diga VITE_API_URL
// en .env.android o .env.ios. Para probar contra tu servidor local: npm run android:local
// o npm run ios:local (el simulador de iPhone ve tu Mac como localhost; no necesita CAP_LOCAL).
const local = process.env.CAP_LOCAL === '1';

const config: CapacitorConfig = {
  appId: 'mx.derechovial.app',
  appName: 'DerechoVial',
  webDir: 'dist',
  backgroundColor: '#0f2a4a',
  // Solo en pruebas locales: permite llamar a http://10.0.2.2:3000 (tu PC vista desde el emulador).
  server: local ? { androidScheme: 'http', cleartext: true } : undefined,
  android: { allowMixedContent: local },
  // La app pinta su barra azul marino detrás de la barra de estado; el CSS usa env(safe-area-inset-*).
  // Su origen es capacitor://localhost, que el servidor ya permite (server/src/http.ts).
  ios: { contentInset: 'never' },
};

export default config;
