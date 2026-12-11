/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The web build's version (the web Dockerfile's VERSION build arg); unset in dev. */
  readonly VITE_APP_VERSION?: string;
}
