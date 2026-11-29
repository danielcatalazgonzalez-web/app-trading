import { T } from "../textos";

/** «Tengo 18 años o más»: la misma casilla al crear la cuenta y al entrar como invitado. */
export function CasillaEdad({ marcada, onCambiar }: { marcada: boolean; onCambiar: (marcada: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <input type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)} className="size-5 accent-[var(--tinta)]" />
      {T.registro.edad}
    </label>
  );
}
