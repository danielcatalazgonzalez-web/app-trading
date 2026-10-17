/** Ayudas de las pruebas de avisos: base64url, una suscripción de prueba y el descifrado del navegador (RFC 8291 al revés). */
export const aB64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const unir = (...partes: Uint8Array[]) => {
  const total = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
};
const texto = (s: string) => new TextEncoder().encode(s);

async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, largo: number): Promise<Uint8Array> {
  const clave = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, clave, largo * 8));
}

/** Las claves de una suscripción como las da el navegador (p256dh, auth) y la privada, para descifrar. */
export async function suscripcionDePrueba(): Promise<{ p256dh: string; auth: string; privada: CryptoKey }> {
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey) as ArrayBuffer);
  return { p256dh: aB64u(publica), auth: aB64u(crypto.getRandomValues(new Uint8Array(16))), privada: par.privateKey };
}

/** Lo que hace el navegador al recibir el aviso: un solo registro aes128gcm. */
export async function descifrar(cuerpo: Uint8Array, s: { p256dh: string; auth: string; privada: CryptoKey }): Promise<string> {
  const sal = cuerpo.slice(0, 16);
  const idlen = cuerpo[20];
  const asPublica = cuerpo.slice(21, 21 + idlen);
  const cifrado = cuerpo.slice(21 + idlen);
  const uaPublica = deB64u(s.p256dh);
  const clavePublica = await crypto.subtle.importKey("raw", asPublica, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: clavePublica }, s.privada, 256));
  const ikm = await hkdf(deB64u(s.auth), ecdh, unir(texto("WebPush: info\0"), uaPublica, asPublica), 32);
  const cek = await hkdf(sal, ikm, texto("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, texto("Content-Encoding: nonce\0"), 12);
  const clave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, clave, cifrado));
  let fin = claro.length - 1;
  while (fin > 0 && claro[fin] === 0) fin--;   // relleno
  if (claro[fin] !== 2) throw new Error("falta el delimitador del último registro");
  return new TextDecoder().decode(claro.slice(0, fin));
}
