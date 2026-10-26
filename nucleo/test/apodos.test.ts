import { describe, expect, it } from "vitest";
import { APODO_MAX, APODO_MIN, DIAS_CAMBIO_APODO, DIAS_RETENCION_APODO, normalizarApodo, validarApodo } from "../src/apodos";

describe("constantes", () => {
  it("de 4 a 20 caracteres, un cambio cada 30 días y 30 días de retención", () => {
    expect([APODO_MIN, APODO_MAX, DIAS_CAMBIO_APODO, DIAS_RETENCION_APODO]).toEqual([4, 20, 30, 30]);
  });
});

describe("validarApodo: formato", () => {
  it.each([
    ["abc", "demasiado corto"],
    ["", "vacío"],
    ["a".repeat(21), "demasiado largo"],
    ["Pepe Trader", "con espacio"],
    ["Peña", "con ñ"],
    ["José_FX", "con tilde"],
    ["Pepe-Trader", "con guion"],
    ["Pepe.Trader", "con punto"],
    ["Pepe\n", "con salto de línea"],
  ])("«%s» (%s) es de formato", (apodo) => {
    expect(validarApodo(apodo)).toBe("formato");
  });

  it("los límites de longitud valen: 4 y 20 caracteres", () => {
    expect(validarApodo("Pepe")).toBeNull();
    expect(validarApodo("a".repeat(20))).toBeNull();
  });

  it("acepta letras, números y guion bajo", () => {
    expect(validarApodo("Pepe_Trader")).toBeNull();
    expect(validarApodo("ABCdef_0123")).toBeNull();
  });

  it.each([
    ["____", "solo guiones bajos"],
    ["_a__", "una sola letra"],
    ["ab__", "dos letras y relleno"],
    ["a_b_", "dos letras separadas"],
    ["__1_____1__", "dos números y relleno"],
  ])("«%s» (%s) no llega a 4 letras o números: es de formato", (apodo) => {
    expect(validarApodo(apodo)).toBe("formato");
  });

  it("los guiones bajos no cuentan para el mínimo, pero «abcd» y «a_b_c_d» sirven", () => {
    expect(validarApodo("abcd")).toBeNull();
    expect(validarApodo("a_b_c_d")).toBeNull();
    expect(validarApodo("_abcd_")).toBeNull();
    expect(validarApodo("a_b_c_")).toBe("formato");   // solo 3 letras: «a», «b» y «c»
  });

  it("el formato manda sobre las palabras bloqueadas", () => {
    expect(validarApodo("adm")).toBe("formato");
    expect(validarApodo("admin istrador")).toBe("formato");
  });
});

describe("normalizarApodo", () => {
  it("«Pepe_Trader» y «pepetr4der» tienen la misma forma", () => {
    expect(normalizarApodo("Pepe_Trader")).toBe(normalizarApodo("pepetr4der"));
  });

  it("minúsculas, sin guion bajo, números con forma de letra y l como i", () => {
    expect(normalizarApodo("L0L1")).toBe("ioii");
    expect(normalizarApodo("A_B_C")).toBe("abc");
    expect(normalizarApodo("0134578")).toBe("oieastb");
  });

  it("deja tal cual lo que no tiene equivalente", () => {
    expect(normalizarApodo("x2_9z")).toBe("x29z");
  });

  it("la «l» y la «i» se confunden: «Pablo» y «Pabio» son lo mismo", () => {
    expect(normalizarApodo("Pablo")).toBe(normalizarApodo("Pabio"));
  });
});

describe("validarApodo: palabras bloqueadas", () => {
  it.each([
    ["Adm1n", "reservado con un 1 por la i"],
    ["xX_admin_Xx", "reservado entre adornos"],
    ["s0p0rte_", "soporte con ceros"],
    ["Support99", "support con números detrás"],
    ["0fficial", "official con un cero"],
    ["Moderador", "moderador"],
    ["el_equipo", "equipo con guion bajo"],
    ["LeGanasAlAzar", "el nombre de la app"],
    ["ganas_al_azar", "el nombre de la app, partido"],
    ["Sistema_Ayuda", "dos reservados"],
    ["ROOT", "root en mayúsculas"],
  ])("«%s» (%s) no está permitido", (apodo) => {
    expect(validarApodo(apodo)).toBe("no_permitido");
  });

  it.each([
    ["M13RD4", "español, con números"],
    ["PUT4", "español, con números"],
    ["xX_C4BR0N_Xx", "español, entre adornos"],
    ["H1J0_PUT4", "dos palabras"],
    ["FUCK_you", "inglés"],
    ["5H1T", "inglés, con números"],
    ["B1TCH", "inglés, con números"],
    ["B0LUD0", "con ceros y la l como i"],
  ])("la palabrota «%s» (%s) no está permitida", (apodo) => {
    expect(validarApodo(apodo)).toBe("no_permitido");
  });
});

describe("validarApodo: sin falsos positivos en apodos corrientes", () => {
  it.each([
    "Daniel_Trader", "oro2026", "Lucia_FX", "Mariposa", "Pepe_Trader", "Carlos99", "Ana_Lisa",
    "Maricarmen", "Mari_Cruz", "Vergara", "Penelope", "Concha_88", "Kike_FX", "Calculador", "Musculo", "Vehiculo",
    "Grape", "Therapist", "Uranus", "Arsenal", "Analista", "Analytics", "Pijama", "Closer", "Retardo",
    "Dickens", "Dickson", "Spicy", "Peacock", "Cockpit", "Mississippi", "Assistant", "Classic", "Hancock",
    "Trader_Sereno", "Swing_Trader", "Scalper99", "EURUSD_fan", "Nasdaq100", "Velas_Japonesas", "Tendencia", "Bitcoin_Maxi",
    "Rojo_Nueve", "Luna_2027", "Zorro_FX", "Sergio_B", "Nacho_Trading", "El_Maestro", "Paciencia", "Gestion_Riesgo",
  ])("«%s» se acepta", (apodo) => {
    expect(validarApodo(apodo)).toBeNull();
  });
});
