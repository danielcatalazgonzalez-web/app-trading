import { expect, it } from "vitest";
import { formatearDolares, formatearPct } from "./formato";

it("dólares desde céntimos, redondeados, con o sin signo", () => {
  expect(formatearDolares(1_042_000)).toBe("10.420 $");
  expect(formatearDolares(20_000, true)).toBe("+200 $");
  expect(formatearDolares(-100_000, true)).toBe("−1000 $");
  expect(formatearDolares(0, true)).toBe("0 $");
});

it("% con dos decimales y signo", () => {
  expect(formatearPct(4.2)).toBe("+4,20 %");
  expect(formatearPct(-10)).toBe("−10,00 %");
});
