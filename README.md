# simusalama

## Firebase App Check (Web/PWA)

Set `VITE_FIREBASE_RECAPTCHA_V3_SITE_KEY` to the reCAPTCHA v3 site key registered for the Firebase project's App Check provider in the Vercel project environment, then redeploy. The key is a public site key, not a secret.

PWA device fingerprints and App Check tokens are not native device attestation. Phone registration continues if App Check is missing or unavailable; those registrations are recorded with weak PWA attestation. Do not enable App Check enforcement for Firestore until the provider is configured and the app has been verified, or requests without a token may be rejected before the app can apply its registration fallback.