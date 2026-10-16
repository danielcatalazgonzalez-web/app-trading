import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CifraAnimada } from "./CifraAnimada";

const euros = (v: number) => `${Math.round(v)} €`;
afterEach(() => vi.useRealTimers());

describe("cifra que cuenta", () => {
  it("cuenta desde 0 hasta su valor y, al acabar, queda una sola cifra", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "Date", "setTimeout"] });
    const { container } = render(<p><CifraAnimada valor={423} formatear={euros} animar /></p>);
    act(() => vi.advanceTimersByTime(100));
    const aMitad = Number(container.querySelector("[aria-hidden]")?.textContent?.replace(" €", ""));
    expect(aMitad).toBeGreaterThan(0);
    expect(aMitad).toBeLessThan(423);
    expect(screen.getByText("423 €")).toHaveClass("sr-only");   // los lectores de pantalla leen solo el valor final
    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector("p")).toHaveTextContent(/^423 €$/);
  });

  it("sin animación, el valor directamente", () => {
    const { container } = render(<p><CifraAnimada valor={-155} formatear={euros} animar={false} /></p>);
    expect(container.querySelector("p")).toHaveTextContent(/^-155 €$/);
  });
});
