import { validarApodo } from "@app/nucleo";
import { useEffect, useId, useState } from "react";
import { ErrorApi } from "../api/cliente";
import type { Privacidad } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { avisarApodoGuardado } from "./apodoGuardado";

const ESPERA = 400;
const formato = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
const fecha = (iso: string) => formato.format(new Date(iso)).replace(".", "");

type Comprobacion = "vacio" | "comprobando" | "libre" | "formato" | "no_permitido" | "cogido" | "error";
const MENSAJE: Partial<Record<Comprobacion, string>> = {
  comprobando: T.apodo.comprobando, libre: T.apodo.libre, formato: T.apodo.formato, no_permitido: T.apodo.noPermitido, cogido: T.apodo.cogido,
};

/**
 * El apodo (spec del hito 8, §6): comprueba si está libre al dejar de escribir (400 ms), avisa del plazo de 30 días
 * antes de guardar el primero y, con el plazo en marcha, dice cuándo se podrá cambiar.
 */
export function CampoApodo({ privacidad, onGuardado }: { privacidad: Privacidad; onGuardado: (p: Privacidad) => void }) {
  const cliente = useCliente();
  const id = useId();
  const [texto, setTexto] = useState(privacidad.apodo ?? "");
  const [estado, setEstado] = useState<Comprobacion>("vacio");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enPlazo = privacidad.proximoCambio !== null && Date.parse(privacidad.proximoCambio) > Date.now();
  const igual = texto.toLowerCase() === (privacidad.apodo ?? "").toLowerCase();

  useEffect(() => {
    setError(null);
    if (texto === "" || igual) return setEstado("vacio");
    const local = validarApodo(texto);
    if (local) return setEstado(local);
    setEstado("comprobando");
    let vivo = true;
    const reloj = setTimeout(() => {
      cliente.apodoLibre(texto).then((r) => vivo && setEstado(r.libre ? "libre" : (r.motivo as Comprobacion) ?? "cogido"))
        .catch(() => vivo && setEstado("error"));
    }, ESPERA);
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
  }, [cliente, texto, igual]);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const r = await cliente.cambiarApodo(texto);
      onGuardado({ ...privacidad, apodo: r.apodo, proximoCambio: r.proximoCambio });
      avisarApodoGuardado();   // y las demás tarjetas de la pantalla que lo pedían se ponen al día
      setEstado("vacio");
    } catch (e) {
      const codigo = e instanceof ErrorApi ? e.codigo : "";
      setError(codigo === "apodo_cogido" ? T.apodo.cogido : codigo === "apodo_no_permitido" ? T.apodo.noPermitido
        : codigo === "apodo_formato" ? T.apodo.formato : T.apodo.error);
    } finally {
      setGuardando(false);
    }
  }

  const bloqueado = enPlazo && !igual;
  const puedeGuardar = !guardando && !bloqueado && (estado === "libre" || (igual && texto !== privacidad.apodo && texto !== ""));
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-bold">{T.apodo.etiqueta}</label>
      <input id={id} value={texto} onChange={(e) => setTexto(e.target.value.trim())} maxLength={20} autoComplete="off" spellCheck={false}
        aria-describedby={`${id}-ayuda`} className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-tinta" />
      <p id={`${id}-ayuda`} aria-live="polite" className={estado === "libre" ? "text-sm text-sube" : MENSAJE[estado] && estado !== "comprobando" ? "text-sm text-baja" : "text-sm text-gris"}>
        {MENSAJE[estado] ?? T.apodo.ayuda}
      </p>
      {enPlazo && <p className="text-sm text-gris">{T.apodo.plazo(fecha(privacidad.proximoCambio!))}</p>}
      {!privacidad.apodo && <p className="text-xs text-gris">{T.apodo.primero}</p>}
      {error && <p role="alert" className="text-sm text-baja">{error}</p>}
      <Boton variante="principal" className="self-start" disabled={!puedeGuardar} onClick={() => void guardar()}>{T.apodo.guardar}</Boton>
    </div>
  );
}
