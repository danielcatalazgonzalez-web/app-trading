import { env } from "cloudflare:workers";
import { decodeProtectedHeader, importJWK, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { cabeceraVapid, cifrarAviso, endpointValido } from "../src/push";
import { aB64u, deB64u, descifrar, suscripcionDePrueba } from "./push-ayudas";

// RFC 8291, apéndice A (https://www.rfc-editor.org/rfc/rfc8291#appendix-A)
const RFC = {
  texto: "When I grow up, I want to be a watermelon",
  asPublica: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivada: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublica: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  sal: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  cabecera: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  cifrado: "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
};

/** El par de claves de un punto P-256 sin comprimir (0x04 ‖ x ‖ y) y su `d`. */
async function parDe(publica: string, privada: string, uso: "ECDH" | "ECDSA"): Promise<CryptoKeyPair> {
  const p = deB64u(publica);
  const jwk = { kty: "EC", crv: "P-256", x: aB64u(p.slice(1, 33)), y: aB64u(p.slice(33, 65)) };
  const algoritmo = { name: uso, namedCurve: "P-256" };
  return {
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: privada }, algoritmo, true, uso === "ECDH" ? ["deriveBits"] : ["sign"]),
    publicKey: await crypto.subtle.importKey("jwk", jwk, algoritmo, true, uso === "ECDH" ? [] : ["verify"]),
  };
}

describe("Web Push", () => {
  it("cifra como el ejemplo de la RFC 8291", async () => {
    const servidor = await parDe(RFC.asPublica, RFC.asPrivada, "ECDH");
    const cuerpo = await cifrarAviso(RFC.texto, { p256dh: RFC.uaPublica, auth: RFC.auth }, { sal: deB64u(RFC.sal), servidor });
    expect(aB64u(cuerpo.slice(0, 86))).toBe(RFC.cabecera);
    expect(aB64u(cuerpo.slice(86))).toBe(RFC.cifrado);
  });

  it("el navegador lo descifra", async () => {
    const s = await suscripcionDePrueba();
    const aviso = JSON.stringify({ titulo: "El reto #6 está listo", cuerpo: "5 setups nuevos. ¿Tú entrarías?", url: "/diario" });
    const cuerpo = await cifrarAviso(aviso, s);
    expect(cuerpo[20]).toBe(65);   // idlen: la clave pública efímera del servidor
    expect(await descifrar(cuerpo, s)).toBe(aviso);
    expect(aB64u((await cifrarAviso(aviso, s)).slice(0, 16))).not.toBe(aB64u(cuerpo.slice(0, 16)));   // sal nueva cada vez
  });

  it("la cabecera VAPID: un JWT ES256 firmado con la clave privada, para el origen del servicio push", async () => {
    const ahora = Date.parse("2026-10-20T07:00:00Z");
    const claves = { publica: env.VAPID_PUBLICA!, privada: env.VAPID_PRIVADA! };
    const cabecera = await cabeceraVapid("https://fcm.googleapis.com/fcm/send/abc", claves, "mailto:avisos@example.com", ahora);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(cabecera)!;
    expect(k).toBe(claves.publica);
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: "ES256" });
    const p = deB64u(claves.publica);
    const publica = await importJWK({ kty: "EC", crv: "P-256", x: aB64u(p.slice(1, 33)), y: aB64u(p.slice(33, 65)) }, "ES256");
    const { payload } = await jwtVerify(jwt, publica, { currentDate: new Date(ahora) });
    expect(payload).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "mailto:avisos@example.com" });
    expect(payload.exp! * 1000).toBeGreaterThan(ahora);
    expect(payload.exp! * 1000).toBeLessThanOrEqual(ahora + 24 * 3_600_000);
  });

  it("solo los servicios push conocidos, y por https", () => {
    for (const bueno of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/wpush/v2/x",
                         "https://api.push.apple.com/x", "https://wns2-db5p.notify.windows.com/w/?token=x"]) expect(endpointValido(bueno), bueno).toBe(true);
    for (const malo of ["http://fcm.googleapis.com/x", "https://ejemplo.com/x", "https://fcm.googleapis.com.ejemplo.com/x", "https://push.apple.com.mal/x",
                        "https://fcm.googleapis.com:8443/x", "no es una url", `https://fcm.googleapis.com/${"x".repeat(1100)}`]) {
      expect(endpointValido(malo), malo).toBe(false);
    }
  });
});
