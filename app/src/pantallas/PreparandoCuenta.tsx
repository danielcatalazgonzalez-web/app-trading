import type { RefObject } from "react";
import { Boton } from "../componentes/Boton";
import { TextoBrillo } from "../componentes/TextoBrillo";
import { T } from "../textos";

/** Primera apertura: cuenta anónima + Turnstile + alta. Aquí se dibuja la casilla de Turnstile si Cloudflare la pide. */
export function PreparandoCuenta({ error, onReintentar, refTurnstile }: {
  error: string | null; onReintentar: () => void; refTurnstile: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-suelo px-6 text-center text-tinta">
      <p className="font-titular text-2xl font-bold">
        {T.marca.antes}<span className="text-oro">{T.marca.azar}</span>{T.marca.despues}
      </p>
      {error ? (
        <div role="alert" className="flex flex-col items-center gap-3">
          <p className="max-w-sm text-sm text-tinta-2">{error}</p>
          <Boton variante="tinta" onClick={onReintentar}>{T.comun.reintentar}</Boton>
        </div>
      ) : (
        <TextoBrillo texto={T.cuenta.preparando} />
      )}
      <div ref={refTurnstile} />
    </div>
  );
}
