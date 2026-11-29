import { describe, expect, it, vi } from "vitest";
import { trasPintar } from "./trasPintar";

describe("trasPintar", () => {
  it("lo hace después del siguiente fotograma, no antes", async () => {
    const hacer = vi.fn();
    trasPintar(hacer);
    expect(hacer).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(hacer).toHaveBeenCalledTimes(1));
  });

  it("cancelado, no lo hace", async () => {
    const hacer = vi.fn();
    trasPintar(hacer)();
    await new Promise((r) => setTimeout(r, 60));
    expect(hacer).not.toHaveBeenCalled();
  });
});
