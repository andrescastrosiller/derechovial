import type { CapacitorConfig } from '@capacitor/cli';

// App Android: empaqueta web/dist dentro del APK (las guías funcionan sin internet).
// El chat llama al servidor que diga VITE_API_URL en .env.android.
// Para probar contra tu servidor local desde el emulador: CAP_LOCAL=1 npm run android:sync
const local = process.env.CAP_LOCAL === '1';

const config: CapacitorConfig = {
  appId: 'mx.derechovial.app',
  appName: 'DerechoVial',
  webDir: 'dist',
  backgroundColor: '#0f2a4a',
  // Solo en pruebas locales: permite llamar a http://10.0.2.2:3000 (tu PC vista desde el emulador).
  server: local ? { androidScheme: 'http', cleartext: true } : undefined,
  android: { allowMixedContent: local },
};

export default config;
