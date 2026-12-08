import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { Boton } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { marcarBienvenidaVista } from "../cuenta/bienvenida";
import { AvisoFalta, CasillaEdad } from "../cuenta/CasillaEdad";
import { useCuenta } from "../cuenta/Cuenta";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";

/**
 * Primera pantalla: crear la cuenta gratis (con todo) o probar como invitado (20 setups), que antes confirma la edad
 * con la misma casilla que el registro. Si se llegó aquí desde otra pantalla (la barrera del Marco), se vuelve a ella.
 */
export function Bienvenida() {
  const { abrir } = useRegistro();
  const { estado, confirmarEdad } = useCuenta();
  const navegar = useNavigate();
  const desde = (useLocation().state as { desde?: unknown } | null)?.desde;
  const vuelta = typeof desde === "string" && desde.startsWith("/") && !desde.startsWith("//") ? desde : null;
  const [mayor, setMayor] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  // «Entrar sin cuenta» ya no se queda gris sin la casilla (prueba en el navegador del 2026-12-07, punto 9): pulsado, dice
  // qué falta debajo y lleva el foco a la casilla, resaltada. Nada más: no prepara la cuenta (la puerta del punto 8).
  const [faltaEdad, setFaltaEdad] = useState(false);
  const casilla = useRef<HTMLInputElement>(null);
  const idAviso = useId();

  function marcar(marcada: boolean) {
    setMayor(marcada);
    if (marcada) setFaltaEdad(false);
  }

  function entrarSinCuenta() {
    if (!mayor) {
      setFaltaEdad(true);
      casilla.current?.focus();
      return;
    }
    void comoInvitado();
  }

  async function comoInvitado() {
    setOcupado(true);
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
  // confirmó o está registrada; o cuando preparar la cuenta (al abrir el panel de registro) descubre eso mismo de la
  // sesión que se conservaba.
  if (vuelta && !estado.faltaEdad && !ocupado) return <Navigate to={vuelta} replace />;

  return (
    <section className="mx-auto flex max-w-md flex-col gap-5 py-8">
      <h1 className="font-titular text-5xl leading-[0.95]">
        {T.marca.antes}<span className="italic text-gris">{T.marca.azar}</span>{T.marca.despues}
      </h1>
      <p className="text-tinta-2">{T.inicio.subtitulo}</p>
      <section aria-labelledby="crear" className="flex flex-col gap-3 rounded-2xl border border-tinta bg-papel p-5">
        <h2 id="crear" className="font-titular text-2xl leading-none">{T.bienvenida.crearTitulo}</h2>
        <ul className="flex flex-col gap-1 text-sm text-tinta-2">
          {T.bienvenida.ventajas.map((v) => (
            <li key={v} className="flex items-center gap-2"><Check size={16} aria-hidden="true" />{v}</li>
          ))}
        </ul>
        <Boton variante="principal" onClick={() => abrir("crear")}>{T.registro.google}</Boton>
        <Boton variante="secundario" onClick={() => abrir("crear")}>{T.registro.conEmail}</Boton>
      </section>
      <section aria-labelledby="invitado" className="flex flex-col gap-2 rounded-2xl border border-linea bg-papel p-5">
        <h2 id="invitado" className="font-titular text-xl leading-none">{T.bienvenida.invitadoTitulo}</h2>
        <p className="text-sm text-gris">{T.bienvenida.invitadoTexto}</p>
        <CasillaEdad ref={casilla} marcada={mayor} onCambiar={marcar} resaltada={faltaEdad} idAviso={idAviso} />
        <Boton variante="enlace" className="self-start px-0" disabled={ocupado} aria-busy={ocupado} onClick={entrarSinCuenta}>
          {ocupado ? T.bienvenida.entrando : T.bienvenida.entrarSinCuenta}
        </Boton>
        {faltaEdad && <AvisoFalta id={idAviso}>{T.registro.faltaEdad}</AvisoFalta>}
      </section>
      <p className="text-center text-sm text-gris">
        {T.bienvenida.yaTienes}{" "}
        <button type="button" className="font-bold text-tinta underline" onClick={() => abrir("entrar")}>{T.bienvenida.entrar}</button>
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
