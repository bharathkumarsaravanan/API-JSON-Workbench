/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY?: string;
  readonly VITE_LICENSE_ENDPOINT?: string;
  readonly VITE_LICENSE_PROVIDER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  chrome?: typeof chrome;
}
