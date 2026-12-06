import { storageEnv } from './storage-fixtures';
export const authEnv = {
  ...storageEnv,
  GEMINI_API_KEY: 'synthetic-gemini-key',
  R2_VAULT_ROOT: '',
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'synthetic-google-secret',
  GOOGLE_CALLBACK_URL: 'https://nexus.example.test/auth/google/callback',
  ALLOWED_EMAILS: 'owner@example.test,other@example.test',
  JWT_SECRET: 'synthetic-jwt-secret-with-more-than-32-characters',
};
export function installAuthEnv(): void {
  Object.assign(process.env, authEnv);
}

export const googleProfile = (email = 'owner@example.test', googleId = 'google-owner') => ({
  googleId,
  email,
  name: 'Owner',
  avatarUrl: null,
});
