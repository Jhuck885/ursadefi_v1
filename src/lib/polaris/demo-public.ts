/** Values the public demo page may know. No signing seed and no production key. */

export const DEMO_POLICY_ID = 'pol_demo_7f3a9c2e';
export const DEMO_TENANT_ID = 'ten_demo';
/** Public sandbox credential. It only authorizes the demo tenant. */
export const DEMO_SANDBOX_KEY = 'polaris_demo_sandbox';
export const VERIFY_PATH = '/api/v1/polaris/verify';
export const RULES_VERSION = 'polaris-rules-v1.0.0';
export const TTL_SECONDS = 600;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Public demo uploads are capped at the workbench UI limit. */
export const MAX_DEMO_DOCUMENT_BYTES = 3 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;
export const VELOCITY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const REQUIRED_AFFIRMATIONS = 3;
export const SIGNING_KEY_ID = 'ed25519_polaris_demo_v1';
