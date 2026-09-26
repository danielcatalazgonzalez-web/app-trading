import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderizar } from "../test/renderizar";

describe("inicio", () => {
  it("enseña lo que llega pronto como tarjetas sin activar", async () => {
    renderizar("/");
    const seccion = (await screen.findByRole("heading", { name: "Próximamente" })).closest("section")!;
    const tarjetas = within(seccion).getAllByRole("listitem");
    expect(tarjetas.map((t) => within(t).getByRole("heading").textContent))
      .toEqual(["Reto diario", "Cuenta de fondeo", "Examen", "Rankings", "Competiciones"]);
    for (const t of tarjetas) expect(t).toHaveTextContent("Llega pronto");
    expect(within(seccion).queryAllByRole("link")).toHaveLength(0);     // nada que pulsar todavía
    expect(within(seccion).queryAllByRole("button")).toHaveLength(0);
  });
});
