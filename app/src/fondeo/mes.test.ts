import { expect, it } from "vitest";
import { textoMes } from "./mes";

it("el mes revelado: fechas en español y los activos con «y»", () => {
  expect(textoMes("2023-03-14", "2023-04-12", ["Oro", "EUR/USD"])).toBe("Del 14 de marzo al 12 de abril de 2023 · Oro y EUR/USD");
  expect(textoMes("2023-12-20", "2024-01-18", ["Oro"])).toBe("Del 20 de diciembre de 2023 al 18 de enero de 2024 · Oro");
  expect(textoMes("2023-03-14", "2023-04-12", ["Oro", "EUR/USD", "Brent"])).toBe("Del 14 de marzo al 12 de abril de 2023 · Oro, EUR/USD y Brent");
});
