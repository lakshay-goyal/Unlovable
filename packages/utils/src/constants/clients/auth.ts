/**
 * Authentication and CORS-related constants
 */

// Default development origins for web
export const DEFAULT_WEB_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
] as const;

// Default development origins for Expo/React Native
export const DEFAULT_EXPO_DEV_ORIGINS = [
  'exp://',
  'exp://**',
  'exp://192.168.*.*:*/**',
  'exp://10.*.*.*:*/**',
  'exp://172.16.*.*:*/**',
] as const;

// Default fallback secrets for development
// Development only. assertRequiredSecretsArePresent rejects these values in production (spec 14).
export const DEFAULT_STREAM_TOKEN_SECRET = 'unlovable-dev-stream-secret';
export const DEFAULT_CODEGEN_STREAM_SECRET = 'unlovable-dev-codegen-stream-secret';
