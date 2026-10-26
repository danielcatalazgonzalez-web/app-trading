/**
 * Apodos públicos (spec del hito 8, §6): el formato, la forma normalizada con la que se compara para que nadie
 * suplante a otro y las palabras que no puede contener. La unicidad, el plazo de cambio y la retención los aplica la API.
 */

export const APODO_MIN = 4, APODO_MAX = 20, DIAS_CAMBIO_APODO = 30, DIAS_RETENCION_APODO = 30;

/** Los números con forma de letra, y la «l», que se confunde con la «i». */
const PARECIDAS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", l: "i" };

/** Minúsculas, sin «_», 0→o 1→i 3→e 4→a 5→s 7→t 8→b y l→i: «Pepe_Trader» y «pepetr4der» son el mismo apodo. */
export function normalizarApodo(apodo: string): string {
  return apodo.toLowerCase().replace(/_/g, "").replace(/[0134578l]/g, (c) => PARECIDAS[c]);
}

/**
 * Lo que la forma normalizada de un apodo no puede contener (se compara «contiene», así que se aceptan algunos
 * falsos positivos: «Scunthorpe», «Computadora»…). Cada palabra se normaliza igual al cargar.
 *
 * Las palabrotas salen de las listas abiertas LDNOOBW de español e inglés, sin tildes ni ñ (los apodos no las admiten)
 * y solo de 4 letras o más, para no bloquear apodos corrientes; una raíz cubre sus derivadas («puta» cubre «hijoputa»).
 * Se han dejado fuera las que son trozo de palabras o nombres corrientes («culo» en «cálculo» y «vehículo», «verga» en
 * «Vergara», «marica» en «Maricarmen», «pene» en «Penélope», «anal» en «analista», «rape» en «therapist»…).
 */
const BLOQUEADAS: readonly string[] = [
  // Términos reservados (§6.2).
  "admin", "administrador", "root", "staff", "soporte", "support", "oficial", "official",
  "moderador", "moderator", "equipo", "team", "ayuda", "help", "sistema", "system",
  // El nombre de la app.
  "leganasalazar", "ganasalazar",
  // Palabrotas en español.
  "mierda", "puta", "puto", "joder", "follar", "cabron", "capullo", "carajo", "cojon", "culero", "polla", "chinga", "chingon",
  "pendejo", "pendeja", "boludo", "pelotudo", "huevon", "malparido", "maricon", "zorra", "guarra", "ramera", "furcia",
  "cagar", "cagada", "chocho", "tetas", "vagina", "imbecil", "cretino", "subnormal",
  // Comunes a los dos idiomas: «idiot» cubre «idiota» y «stupid» cubre «estupido».
  "penis", "idiot", "stupid",
  // Palabrotas en inglés.
  "fuck", "shit", "bitch", "bastard", "asshole", "arsehole", "cunt", "twat", "whore", "slut", "pussy", "dildo", "bollocks",
  "wanker", "cocksucker", "dickhead", "faggot", "nigger", "nigga", "porn", "jizz", "tits", "piss",
].map(normalizarApodo);

const FORMATO = new RegExp(`^[A-Za-z0-9_]{${APODO_MIN},${APODO_MAX}}$`);

export type MotivoApodo = "formato" | "no_permitido";

/**
 * Por qué no sirve el apodo, o null si sirve: `formato` si no son 4–20 letras, números o «_» o si tiene menos de 4 letras o
 * números (los «_» no cuentan: «____» y «ab__» no valen, «a_b_c_d» sí); `no_permitido` si contiene una palabra bloqueada.
 */
export function validarApodo(apodo: string): MotivoApodo | null {
  if (!FORMATO.test(apodo) || apodo.replace(/_/g, "").length < APODO_MIN) return "formato";
  const forma = normalizarApodo(apodo);
  return BLOQUEADAS.some((palabra) => forma.includes(palabra)) ? "no_permitido" : null;
}
