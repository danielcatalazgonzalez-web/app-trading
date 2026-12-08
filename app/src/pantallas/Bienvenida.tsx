import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Boton } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { marcarBienvenidaVista } from "../cuenta/bienvenida";
import { AvisoFalta, CasillaEdad } from "../cuenta/CasillaEdad";
import { type FinRegistro, useCuenta } from "../cuenta/Cuenta";
import { CondicionesRegistro, errorAlRegistrarse, useAlRegistrarse, vueltaDe } from "../cuenta/registro-comun";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";

/** Los tres botones que piden la casilla de edad: sin ella, cada uno dice debajo qué falta. */
type Camino = "google" | "email" | "invitado";

/**
 * Primera pantalla: crear la cuenta gratis (con todo) o probar como invitado (20 setups). «Tengo 18 años o más» va una
 * sola vez, encima de los dos caminos, y marcarla prepara la cuenta: así «Continuar con Google» registra desde aquí, sin
 * abrir el panel (prueba en el navegador del 2026-12-07, punto 10). Si se llegó desde otra pantalla (la barrera del
 * Marco), se vuelve a ella.
 */
export function Bienvenida() {
  const { abrir } = useRegistro();
  const { estado, preparada, prepararCuenta, confirmarEdad, registrar } = useCuenta();
  const alRegistrarse = useAlRegistrarse();
  const navegar = useNavigate();
  const vuelta = vueltaDe(useLocation().state);
  const [mayor, setMayor] = useState(false);
  /** Lo que está en marcha (registrarse con Google o entrar como invitado): mientras, los botones esperan. */
  const [ocupado, setOcupado] = useState<"google" | "invitado" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Sin la casilla, los botones no se quedan grises (punto 9): el pulsado dice qué falta justo debajo (un solo aviso, el
  // del último) y lleva el foco a la casilla, resaltada. Nada más: no preparan la cuenta (la puerta del punto 8).
  const [falta, setFalta] = useState<Camino | null>(null);
  const casilla = useRef<HTMLInputElement>(null);
  const idAviso = useId();
  // con la casilla, Google espera a la cuenta diciendo «Preparando…»: su ventana tiene que salir del mismo toque
  const preparando = mayor && !preparada;

  function pedirEdad(camino: Camino) {
    setFalta(camino);
    setError(null);   // el error de un intento anterior ya no vale: no se queda al lado del aviso nuevo
    casilla.current?.focus();
  }

  function marcar(marcada: boolean) {
    setMayor(marcada);
    if (!marcada) return;   // desmarcarla no deshace nada
    setFalta(null);
    // es un toque, así que la puerta deja preparar ya la cuenta: cuando se pulse Google, estará lista (una visita que
    // solo mira sigue sin hacer nada)
    prepararCuenta();
  }

  function conGoogle() {
    if (!mayor) return pedirEdad("google");
    void entrarConGoogle();   // sin esperar nada antes: la ventana de Google sale de este mismo toque
  }

  async function entrarConGoogle() {
    setOcupado("google");
    setError(null);
    let fin: FinRegistro;
    try {
      fin = await registrar("google");
    } catch (e) {
      setError(errorAlRegistrarse(e));
      setOcupado(null);
      return;
    }
    setOcupado(null);
    if (fin === "creada" || fin === "entrada") alRegistrarse(fin);   // cancelado (cerró la ventana): nada
  }

  function conEmail() {
    if (!mayor) return pedirEdad("email");
    setError(null);
    abrir("crear", undefined, { edad: true });   // el email se escribe en el panel, que ya viene con la casilla marcada
  }

  function entrarEnCuenta() {
    setError(null);
    abrir("entrar", undefined, { edad: mayor });
  }

  function entrarSinCuenta() {
    if (!mayor) return pedirEdad("invitado");
    setError(null);
    void comoInvitado();
  }

  async function comoInvitado() {
    setOcupado("invitado");
    // antes de esperar a la API: si sale de aquí sin que conteste, ni la bienvenida ni la edad se pierden (queda pendiente)
    marcarBienvenidaVista();
    // en un dispositivo nuevo, la cuenta del invitado se crea ahora y no al abrir (prueba en el navegador, punto 8): la
    // confirmación espera también al alta, y mientras tanto el botón dice «Entrando…»
    await confirmarEdad();
    navegar(vuelta ?? "/", { replace: true });
  }

  // Llegó por la barrera del Marco, pero ya no falta la edad: vuelve. Desde el punto 8, un dispositivo sin nada guardado no
  // pregunta a la API hasta que se hace algo, así que esto salta tras un «Entrar sin cuenta» fallido y «Reintentar» (la
  // edad quedó pendiente); en un dispositivo con la bienvenida vista y sin cuenta preparada, cuando la API dice que ya la
  // confirmó o está registrada; o cuando preparar la cuenta (al marcar la casilla o al abrir el panel de registro)
  // descubre eso mismo de la sesión que se conservaba.
  if (vuelta && !estado.faltaEdad && !ocupado) return <Navigate to={vuelta} replace />;

  const aviso = (camino: Camino, className?: string) => falta === camino && (
    <AvisoFalta id={idAviso} className={className}>{T.registro.faltaEdad}</AvisoFalta>
  );

  return (
    <section className="mx-auto flex max-w-md flex-col gap-5 py-8">
      <h1 className="font-titular text-5xl leading-[0.95]">
        {T.marca.antes}<span className="italic text-gris">{T.marca.azar}</span>{T.marca.despues}
      </h1>
      <p className="text-tinta-2">{T.inicio.subtitulo}</p>
      {/* una sola vez, para los dos caminos; resaltada, su anillo sobresale 2 px y aquí tiene 20 px arriba y abajo */}
      <CasillaEdad ref={casilla} marcada={mayor} onCambiar={marcar} resaltada={falta !== null} idAviso={idAviso} />
      <section aria-labelledby="crear" className="flex flex-col gap-3 rounded-2xl border border-tinta bg-papel p-5">
        <h2 id="crear" className="font-titular text-2xl leading-none">{T.bienvenida.crearTitulo}</h2>
        <ul className="flex flex-col gap-1 text-sm text-tinta-2">
          {T.bienvenida.ventajas.map((v) => (
            <li key={v} className="flex items-center gap-2"><Check size={16} aria-hidden="true" />{v}</li>
          ))}
        </ul>
        <Boton variante="principal" disabled={ocupado !== null || preparando} aria-busy={preparando || ocupado === "google"} onClick={conGoogle}>
          {preparando ? T.registro.preparando : T.registro.google}
        </Boton>
        {/* el hueco de la tarjeta es de 12 px: los avisos van a 8 px de su botón, como en el panel */}
        {aviso("google", "-mt-1")}
        <Boton variante="secundario" disabled={ocupado !== null} onClick={conEmail}>{T.registro.conEmail}</Boton>
        {aviso("email", "-mt-1")}
        {error && <p role="alert" className="rounded-xl bg-baja-suave p-3 text-sm text-baja">{error}</p>}
        {/* Google entra desde aquí: lo que se acepta al crear la cuenta, a la vista (como en el panel) */}
        <CondicionesRegistro />
      </section>
      <section aria-labelledby="invitado" className="flex flex-col gap-2 rounded-2xl border border-linea bg-papel p-5">
        <h2 id="invitado" className="font-titular text-xl leading-none">{T.bienvenida.invitadoTitulo}</h2>
        <p className="text-sm text-gris">{T.bienvenida.invitadoTexto}</p>
        <Boton variante="enlace" className="self-start px-0" disabled={ocupado !== null} aria-busy={ocupado === "invitado"} onClick={entrarSinCuenta}>
          {ocupado === "invitado" ? T.bienvenida.entrando : T.bienvenida.entrarSinCuenta}
        </Boton>
        {aviso("invitado")}
      </section>
      <p className="text-center text-sm text-gris">
        {T.bienvenida.yaTienes}{" "}
        {/* también espera, como los demás: la hoja no se abre encima de la ventana de Google ni de «Entrando…» */}
        <button type="button" className="font-bold text-tinta underline disabled:opacity-50" disabled={ocupado !== null} onClick={entrarEnCuenta}>
          {T.bienvenida.entrar}
        </button>
      </p>
      <Descargo />
      <nav aria-label={T.legal.pie} className="flex justify-center gap-2 text-xs text-gris">
        <Link to="/legal/privacidad" className="underline underline-offset-2 hover:text-tinta">{T.legal.pieEnlaces.privacidad}</Link>
        <span aria-hidden="true">·</span>
        <Link to="/legal/cookies" className="underline underline-offset-2 hover:text-tinta">{T.legal.pieEnlaces.cookies}</Link>
        <span aria-hidden="true">·</span>
        <Link to="/legal" className="underline underline-offset-2 hover:text-tinta">{T.legal.pieEnlaces.legal}</Link>
      </nav>
    </section>
  );
}
