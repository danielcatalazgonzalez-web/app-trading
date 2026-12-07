import { Dialog } from "radix-ui";
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useAvisar } from "../componentes/Avisos";
import { Boton } from "../componentes/Boton";
import { T } from "../textos";
import { marcarBienvenidaVista } from "./bienvenida";
import { CasillaEdad } from "./CasillaEdad";
import { type FinRegistro, esSinConexion, useCuenta } from "./Cuenta";
import { ContextoRegistro, type ValorRegistro } from "./registro-contexto";

type Modo = "crear" | "entrar";

/** Da `useRegistro().abrir` a toda la app y dibuja el panel de registro. Va dentro del router (Marco). */
export function ProveedorRegistro({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<{ modo: Modo; motivo?: string } | null>(null);
  const abrir = useCallback((modo: Modo, motivo?: string) => setPanel({ modo, motivo }), []);
  const valor = useMemo<ValorRegistro>(() => ({ abrir }), [abrir]);
  return (
    <ContextoRegistro.Provider value={valor}>
      {children}
      {panel && <PanelRegistro modo={panel.modo} motivo={panel.motivo} onCerrar={() => setPanel(null)} />}
    </ContextoRegistro.Provider>
  );
}

/** Casilla de edad obligatoria y, después, Google o un enlace al email. Sin contraseñas. */
function PanelRegistro({ modo, motivo, onCerrar }: { modo: Modo; motivo?: string; onCerrar: () => void }) {
  const { registrar, preparada, prepararCuenta } = useCuenta();
  const avisar = useAvisar();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [mayor, setMayor] = useState(false);
  const [email, setEmail] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);

  // Registrarse vincula Google o el email a la cuenta del dispositivo, y la ventana de Google tiene que abrirse en el mismo
  // toque (los botones esperan a `preparada`): en un dispositivo nuevo, la cuenta se prepara mientras se marca la edad.
  useEffect(() => {
    prepararCuenta();
  }, [prepararCuenta]);

  async function continuar(como: "google" | { email: string }) {
    setOcupado(true);
    setError(null);
    let fin: FinRegistro;
    try {
      fin = await registrar(como);
    } catch (e) {
      setError(esSinConexion(e) ? T.cuenta.sinConexion : T.registro.error);
      setOcupado(false);
      return;
    }
    setOcupado(false);
    if (fin === "cancelado") return;
    if (fin === "enlace_enviado") {
      setEnviado(typeof como === "string" ? "" : como.email);
      return;
    }
    marcarBienvenidaVista();
    avisar(fin === "entrada" ? T.registro.entrada : T.registro.creada, "exito");
    onCerrar();
    if (pathname === "/bienvenida") navegar("/", { replace: true });
  }

  function conEmail(e: FormEvent) {
    e.preventDefault();
    if (email.includes("@")) void continuar({ email: email.trim() });
  }

  const titulo = modo === "crear" ? T.registro.tituloCrear : T.registro.tituloEntrar;
  return (
    <Dialog.Root open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-velo" />
        <Dialog.Content aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-2xl border-t border-linea bg-papel p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-tinta md:inset-x-auto md:top-1/2 md:left-1/2 md:bottom-auto md:w-[26rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border">
          <div className="mb-4 flex items-start justify-between gap-3">
            <Dialog.Title className="font-titular text-3xl leading-none">{titulo}</Dialog.Title>
            <Dialog.Close className="text-sm font-bold text-gris hover:text-tinta">{T.registro.cerrar}</Dialog.Close>
          </div>
          {motivo && <p className="mb-3 text-sm text-tinta-2">{motivo}</p>}
          {enviado !== null ? (
            <p role="status" className="rounded-xl bg-hundido p-4 text-sm">{T.registro.enlaceEnviado(enviado)}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-gris">{T.registro.sinContrasena}</p>
              <CasillaEdad marcada={mayor} onCambiar={setMayor} />
              {/* un texto, no otra casilla (spec del hito 11, §8.4): la casilla de edad ya está; pulsar un enlace cierra el panel */}
              <p className="-mt-2 text-xs text-gris">
                {T.legal.registro.antes}
                <Link to="/legal/condiciones" onClick={onCerrar} className="underline underline-offset-2 hover:text-tinta">{T.legal.registro.condiciones}</Link>
                {T.legal.registro.medio}
                <Link to="/legal/privacidad" onClick={onCerrar} className="underline underline-offset-2 hover:text-tinta">{T.legal.registro.privacidad}</Link>
                {T.legal.registro.despues}
              </p>
              <Boton variante="principal" disabled={!mayor || ocupado || !preparada} aria-busy={!preparada} onClick={() => void continuar("google")}>{T.registro.google}</Boton>
              <form onSubmit={conEmail} className="flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  {T.registro.email}
                  <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    className="rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-tinta" />
                </label>
                <Boton type="submit" variante="secundario" disabled={!mayor || ocupado || !preparada || !email.includes("@")}>{T.registro.conEmail}</Boton>
              </form>
              {error && <p role="alert" className="rounded-xl bg-baja-suave p-3 text-sm text-baja">{error}</p>}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
