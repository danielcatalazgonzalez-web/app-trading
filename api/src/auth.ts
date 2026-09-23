import { createRemoteJWKSet } from "jose";

/** Claves públicas con las que Google firma los tokens de Firebase Auth. */
export const URL_CLAVES = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
export const clavesGoogle = createRemoteJWKSet(new URL(URL_CLAVES));
