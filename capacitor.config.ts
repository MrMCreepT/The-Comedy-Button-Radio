import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.comedybutton.radio',
  appName: 'The Comedy Button',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // Keep global fetch unpatched so local static assets and streaming responses work natively;
    // RSS feeds and offline downloads call CapacitorHttp explicitly on native platforms.
    CapacitorHttp: {
      enabled: false,
    },
  },
};

export default config;
