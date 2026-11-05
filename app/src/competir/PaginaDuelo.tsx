import { Swords } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { JugadorDuelo, VistaDuelo } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { Boton } from "../componentes/Boton";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { useRegistro } from "../cuenta/registro-contexto";
import { rDe } from "@app/nucleo";
import { activarAvisos, avisosActivos, soporteAvisos } from "../diario/avisos";
import { formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { type FilaConAzar, TablaConAzar } from "./TablaConAzar";
import { compartirEnlace } from "./compartirEnlace";
import { formatearHoras, formatearRCompeticion } from "./formato";

const SETUPS = 10;

/** El nombre de alguien en un duelo: su apodo, «Invitado» o «Jugador»; sin nadie (cuenta borrada), «Cuenta borrada». */
export const nombreJugador = (j: JugadorDuelo | null): string => (j ? j.apodo ?? (j.invitado ? T.duelo.invitado : T.duelo.jugador) : T.rankings.cuentaBorrada);
const enlaceDe = (codigo: string) => `${location.origin}/duelo/${codigo}`;

/**
 * La página de un duelo (spec del hito 9, §8 y §11), la que abre el enlace: la invitación con «Jugar» (también para un
 * invitado, sin pasar por la bienvenida); lo que llevas y «Seguir»; la espera con lo que queda; y, al cerrar, el
 * resultado con la tabla, la revisión y «Revancha». Al invitado, al acabar, se le invita a registrarse.
 */
export function PaginaDuelo() {
  const { codigo = "" } = useParams();
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const avisar = useAvisar();
  const navegar = useNavigate();
  const [v, setV] = useState<VistaDuelo | "cargando" | "no" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setV("cargando");
    cliente.duelo(codigo).then((d) => vivo && setV(d))
      .catch((e) => vivo && setV(e instanceof ErrorApi && e.estado === 404 ? "no" : "error"));
    return () => {
      vivo = false;
    };
  }, [cliente, codigo, intento]);

  const accion = useCallback(async (hacer: () => Promise<void>) => {
    setOcupado(true);
    try {
      await hacer();
    } catch (e) {
      avisar(e instanceof ErrorApi && e.estado !== 0 ? e.message : T.fondeo.falloRed, "aviso");
    } finally {
      setOcupado(false);
    }
  }, [avisar]);

  if (v === "cargando") return <Cargando etiqueta={T.duelo.cargando} />;
  if (v === "no") return <Vacio icono={Swords} titulo={T.duelo.tituloUno} texto={T.duelo.noExiste} />;
  if (v === "error") return <ErrorVista mensaje={T.duelo.error} onReintentar={() => setIntento((i) => i + 1)} />;

  const jugar = () => accion(async () => {
    if (!v.tuSesion) await cliente.aceptarDuelo(codigo);
    navegar(`/duelo/${codigo}/jugar`);
  });
  const compartir = () => accion(async () => void await compartirEnlace(enlaceDe(codigo), T.duelo.textoCompartir, avisar));
  const revancha = () => accion(async () => {
    const nueva = await cliente.revancha(codigo);
    await compartirEnlace(enlaceDe(nueva.codigo), T.duelo.textoCompartir, avisar);
    navegar(`/duelo/${nueva.codigo}`);
  });
  const registro = cuenta.anonimo && v.rol !== null && (v.resultado !== null || (v.tuSesion?.respondidos.length ?? 0) >= SETUPS) && (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-linea bg-papel p-5">
      <p className="text-sm text-tinta-2">{T.duelo.registro}</p>
      <Boton variante="principal" onClick={() => abrir("crear", T.duelo.registro)}>{T.invitado.crearCuenta}</Boton>
    </div>
  );

  if (v.resultado) {
    return (
      <section className="pagina flex flex-col gap-6 py-6">
        <ResultadoDuelo v={v} codigo={codigo} />
        {!cuenta.anonimo && (v.rol === "retador" ? v.rival : v.retador) && (
          <Boton variante="principal" className="self-start" disabled={ocupado} onClick={() => void revancha()}>{T.duelo.revancha}</Boton>
        )}
        {registro}
      </section>
    );
  }
  const otro = v.rol === "retador" ? v.rival : v.retador;
  const hechas = v.tuSesion?.respondidos.length ?? 0;
  return (
    <section className="pagina flex flex-col gap-4 py-6">
      {v.rol === null ? (
        v.puedesAceptar ? (
          <>
            <p className="etiqueta">{T.duelo.tituloUno}</p>
            <h1 className="font-titular text-4xl leading-tight">{T.duelo.reto(nombreJugador(v.retador))}</h1>
            <p className="text-sm text-tinta-2">{T.duelo.reglas}</p>
            <Boton variante="principal" className="self-start" disabled={ocupado} onClick={() => void jugar()}>{T.duelo.jugar}</Boton>
          </>
        ) : <Vacio icono={Swords} titulo={T.duelo.tituloUno} texto={T.duelo.ocupado} />
      ) : (
        <>
          <p className="etiqueta">{T.duelo.tituloUno}</p>
          {hechas < SETUPS ? (
            <>
              <h1 className="font-titular text-4xl leading-tight">{otro ? T.duelo.contra(nombreJugador(otro)) : T.duelo.tuDuelo}</h1>
              <p className="text-sm text-tinta-2">{T.duelo.llevas(hechas, SETUPS)} · {T.duelo.quedan(formatearHoras(v.caduca))}</p>
              <Boton variante="principal" className="self-start" disabled={ocupado} onClick={() => void jugar()}>
                {hechas > 0 ? T.duelo.seguir : T.duelo.jugar}
              </Boton>
            </>
          ) : (
            <>
              <p className="font-titular text-3xl leading-tight">
                {otro ? T.duelo.esperando(nombreJugador(otro), formatearHoras(v.caduca)) : T.duelo.esperandoAlguien(formatearHoras(v.caduca))}
              </p>
              {cuenta.anonimo && <EsperaInvitado codigo={codigo} />}
            </>
          )}
          {v.rol === "retador" && !v.rival && (
            <Boton variante="secundario" className="self-start" disabled={ocupado} onClick={() => void compartir()}>{T.duelo.compartir}</Boton>
          )}
        </>
      )}
      {registro}
    </section>
  );
}

/**
 * Lo que necesita el invitado mientras espera al otro (auditoría del 2026-11-04, §6.6.3): no tiene lista de duelos, así que
 * este enlace es su camino de vuelta; y puede pedir el aviso al móvil, que también llega a los invitados.
 */
function EsperaInvitado({ codigo }: { codigo: string }) {
  const cliente = useCliente();
  const avisar = useAvisar();
  const [activos, setActivos] = useState<boolean | null>(null);
  useEffect(() => {
    let vivo = true;
    void avisosActivos().then((a) => vivo && setActivos(a));
    return () => {
      vivo = false;
    };
  }, []);
  async function activar() {
    const r = soporteAvisos() === "si" ? await activarAvisos(cliente, { horaAviso: "09:00", recordatorio: false }) : "no_soportado";
    if (r === "activados") setActivos(true);
    else avisar(T.duelo.avisosNo, "aviso");
  }
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-linea bg-papel p-5">
      <p className="text-sm">{T.duelo.guardaEnlace}</p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="secundario" onClick={() => void compartirEnlace(enlaceDe(codigo), T.duelo.textoCompartir, avisar)}>{T.duelo.copiarEnlace}</Boton>
        {activos === false && <Boton variante="secundario" onClick={() => void activar()}>{T.duelo.avisame}</Boton>}
      </div>
      {activos === false && <p className="text-xs text-gris">{T.duelo.avisameNota}</p>}
      {activos && <p className="text-sm text-tinta-2">{T.duelo.avisosActivados}</p>}
    </div>
  );
}

/** El resultado de un duelo cerrado: quién ganó, la tabla con los dos y el azar, y la revisión de los 10. */
function ResultadoDuelo({ v, codigo }: { v: VistaDuelo; codigo: string }) {
  const r = v.resultado!;
  const yo = v.rol === "retador" ? v.retador : v.rival;
  const otro = v.rol === "retador" ? v.rival : v.retador;
  const miNombre = yo?.apodo ?? T.duelo.tu;
  const suNombre = nombreJugador(otro);
  // sin rival, solo jugó uno: tú (nadie aceptó, o tu rival no jugó) o el otro (no jugaste tú)
  const jugaste = r.setups.some((s) => s.tu !== null);
  const titulo = r.ganador === "tu" ? T.duelo.ganado : r.ganador === "otro" ? T.duelo.perdido : r.ganador === "empate" ? T.duelo.empate
    : !jugaste ? T.duelo.noJugaste : otro ? T.duelo.rivalNoJugo : T.duelo.sinRival;
  const filas: FilaConAzar[] = [
    ...(jugaste ? [{ puesto: null, nombre: miNombre, perfil: yo?.apodo ?? null, cifra: r.tu, tu: true }] : []),
    ...(r.otro !== null ? [{ puesto: null, nombre: suNombre, perfil: otro?.apodo ?? null, cifra: r.otro, apagado: !otro }] : []),
  ].sort((a, b) => b.cifra - a.cifra).map((f, i) => ({ ...f, puesto: i + 1 }));
  const leGanan = [r.tu > r.azar, r.otro !== null && r.otro > r.azar];
  const sobreAzar = r.otro === null ? (leGanan[0] ? T.duelo.azarTu : T.duelo.azarNoTu)
    : leGanan[0] && leGanan[1] ? T.duelo.azarLosDos : leGanan[0] ? T.duelo.azarTu : leGanan[1] ? T.duelo.azarOtro(suNombre) : T.duelo.azarNinguno;
  const anulados = new Set(r.anulados);
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="etiqueta">{T.duelo.tituloUno}</p>
        <h1 className="font-titular text-5xl leading-none">{titulo}</h1>
        {r.otro !== null && <p className="cifras text-lg">{T.duelo.marcador(formatearRCompeticion(r.tu), formatearRCompeticion(r.otro))}</p>}
        <p className="text-sm text-tinta-2">{sobreAzar}</p>
      </header>
      <TablaConAzar filas={filas} azar={r.azar} etiqueta={T.duelo.resultado} />
      <section aria-labelledby="revision-duelo" className="flex flex-col gap-2">
        <h2 id="revision-duelo" className="etiqueta">{T.duelo.revision}</h2>
        <ol aria-label={T.duelo.revision} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {r.setups.map((s, i) => {
            // sin R: lo tienes aún por jugar en otro sitio (auditoría del 2026-11-04, §3.2.2); ni la cifra ni el repaso
            const oculto = s.rCompra === null || s.rVenta === null;
            // la R de cada decisión, sin abrir el repaso de cada setup (auditoría del 2026-11-04, §6.6.2)
            const conR = (d: string | null) => (d && !oculto ? ` · ${formatearR(rDe(d, s.rCompra!, s.rVenta!))}` : "");
            const contenido = (
              <span className="flex flex-col gap-0.5">
                <span className="text-gris">{T.revision.setup(i + 1)}{anulados.has(s.setup) && <> · {T.duelo.anulado}</>}</span>
                <span className="cifras">{T.duelo.decision(T.duelo.tu, s.tu ? T.decisiones[s.tu] ?? s.tu : T.duelo.sinContestar)}{conR(s.tu)}</span>
                <span className="cifras text-tinta-2">{T.duelo.decision(suNombre, s.otro ? T.decisiones[s.otro] ?? s.otro : T.duelo.sinContestar)}{conR(s.otro)}</span>
                {oculto && <span className="text-gris">{T.duelo.oculto}</span>}
              </span>
            );
            const clase = cn("flex px-4 py-3 text-sm", anulados.has(s.setup) && "opacity-70");
            return (
              <li key={s.setup}>
                {s.tu && !oculto
                  ? <Link to={`/duelo/${codigo}/${s.setup}`} className={cn(clase, "hover:bg-hundido")}>{contenido}</Link>
                  : <div className={clase}>{contenido}</div>}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
