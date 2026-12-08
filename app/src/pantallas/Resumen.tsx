import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { compartirImagen } from "../compartir/compartirImagen";
import { datosTarjeta, dibujarTarjeta } from "../compartir/tarjetaSesion";
import { Boton } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { Cargando } from "../componentes/Estados";
import { usePreferencias } from "../contexto/Preferencias";
import { useCuenta } from "../cuenta/Cuenta";
import { quedanInvitado } from "../cuenta/invitado";
import { useRegistro } from "../cuenta/registro-contexto";
import { estadisticas } from "../estadisticas";
import { formatearEuros, formatearR } from "../graficos/formato";
import { useMotor } from "../sesion/ProveedorMotor";
import { T } from "../textos";

function Cifra({ titulo, valor, detalle }: { titulo: string; valor: string; detalle?: string }) {
  return (
    <div className="rounded-xl bg-hundido p-4">
      <p className="text-xs text-gris">{titulo}</p>
      <p className="cifra-grande mt-1 text-[clamp(1.375rem,6vw,2.25rem)]!">{valor}</p>   {/* dos columnas en el móvil: «+12.345 €» cabe */}
      {detalle && <p className="text-xs text-gris">{detalle}</p>}
    </div>
  );
}

export function Resumen() {
  const { motor, estado } = useMotor();
  const navegar = useNavigate();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const catalogo = useResumenCatalogo();   // los nombres de los activos, para la tarjeta
  const { preferencias } = usePreferencias();
  const [tarjeta, setTarjeta] = useState<"creando" | "descargada" | "error" | null>(null);
  const sesion = estado.sesion;
  // la misma cuenta que Ejercicio: el contador de la cabecera pone al día `respondidos` al abrir el resumen
  const sinPrueba = cuenta.anonimo && (estado.limiteInvitado || quedanInvitado(cuenta.respondidos) === 0);
  const resumenCatalogo = catalogo.estado === "listo" ? catalogo.resumen : null;
  const nombres = Object.fromEntries((resumenCatalogo?.activos ?? []).map((a) => [a.id, a.nombre]));
  // La tarjeta de la sesión (spec del 2026-10-29, §4.6) se dibuja al llegar y cada vez que cambia la sesión: al pulsar,
  // compartir no espera a dibujar y sale dentro del toque, que el móvil (iOS, sobre todo) exige para abrir su diálogo.
  const dibujo = useRef<{ promesa: Promise<Blob>; imagen?: Blob } | null>(null);
  useEffect(() => {
    if (!sesion || catalogo.estado === "cargando") return;
    const datos = datosTarjeta(sesion, new Date(), nombres);
    if (datos.decisiones === 0) return;
    const actual: { promesa: Promise<Blob>; imagen?: Blob } = { promesa: dibujarTarjeta(datos, preferencias.daltonico) };
    actual.promesa.then((imagen) => { actual.imagen = imagen; }, () => undefined);   // un fallo se cuenta al pulsar
    dibujo.current = actual;
  }, [sesion, catalogo.estado, resumenCatalogo, preferencias.daltonico]);   // `nombres` sale de `resumenCatalogo`
  if (!estado.cargado) return <Cargando etiqueta={T.resumen.cargando} />;
  const s = sesion;
  if (!s) return <Navigate to="/entrenar" replace />;
  const e = estadisticas(s);
  const decisiones = datosTarjeta(s, new Date(), nombres).decisiones;

  /** Comparte o descarga la tarjeta ya dibujada (si aún no lo está, la espera); nunca se sube. */
  async function compartirTarjeta() {
    let actual = dibujo.current;
    if (!actual) {
      // pulsado justo antes de que el efecto empezara a dibujarla (acababa de llegar el catálogo): se dibuja ahora, en vez
      // de no hacer nada (fallaba el e2e del móvil de vez en cuando)
      const datos = datosTarjeta(s!, new Date(), nombres);
      if (datos.decisiones === 0) return;
      actual = { promesa: dibujarTarjeta(datos, preferencias.daltonico) };
      dibujo.current = actual;
    }
    setTarjeta("creando");
    try {
      const resultado = await compartirImagen(actual.imagen ?? await actual.promesa, `tarjeta-entrenar-${new Date().toISOString().slice(0, 10)}.png`);
      setTarjeta(resultado === "descargada" ? "descargada" : null);
    } catch {
      setTarjeta("error");
    }
  }

  async function otra() {
    const ok = await motor.empezar({ nivel: s!.nivel, tamano: s!.tamano, filtros: s!.filtros });
    navegar(ok ? "/sesion" : "/entrenar");
  }
  async function salir(destino: string) {
    await motor.terminar();   // borra la sesión del dispositivo; las respuestas en cola se siguen enviando
    navegar(destino);
  }

  return (
    <section className="pagina flex flex-col gap-5 py-6">
      <h1 className="font-titular text-4xl">{T.resumen.titulo}</h1>
      <div className="grid grid-cols-2 gap-3">
        <Cifra titulo={T.resumen.decisiones} valor={String(e.decisiones)} />
        <Cifra titulo={s.nivel === 1 ? T.resumen.entraste : T.resumen.operaste} valor={String(e.operaciones)} />
        {/* la R es la cifra grande: con 1 lote cada activo arriesga euros distintos y una ganancia cara taparía varias pérdidas */}
        <Cifra titulo={T.resumen.rTotal} valor={formatearR(e.rTotal)}
          detalle={e.eurosTotal !== null && e.operaciones > 0 ? T.resumen.conLote(formatearEuros(e.eurosTotal)) : undefined} />
        <Cifra titulo={T.resumen.rMedia} valor={e.rMedia === null ? "—" : formatearR(e.rMedia)} />
      </div>
      {s.nivel === 1 && <p className="text-sm text-tinta-2">{T.resumen.descartadas(e.descartadasGanadoras, e.descartadasPerdedoras)}</p>}
      {e.pendientes > 0 && <p className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.resumen.pendientes(e.pendientes)}</p>}
      <p className="border-l-2 border-acento pl-3 text-sm text-tinta-2">{cuenta.anonimo ? T.resumen.veredictoInvitado : T.resumen.veredicto}</p>   {/* el invitado no tiene Examen (punto 11) */}
      <div className="flex flex-wrap gap-2">
        {/* sin setups de prueba, «Otra sesión» solo llevaría al muro: se ofrece la cuenta directamente (punto 11) */}
        {sinPrueba
          ? <Boton variante="principal" onClick={() => abrir("crear", T.candados.limiteTexto)}>{T.invitado.crearCuenta}</Boton>
          : <Boton variante="principal" onClick={otra} disabled={estado.fase === "creando"}>{T.resumen.otra}</Boton>}
        {/* sin catálogo aún no hay tarjeta empezada: el botón espera (antes, pulsarlo tan pronto no hacía nada) */}
        {decisiones > 0 && (
          <Boton onClick={() => void compartirTarjeta()} disabled={tarjeta === "creando" || catalogo.estado === "cargando"}
            aria-busy={tarjeta === "creando" || catalogo.estado === "cargando"}>
            {tarjeta === "creando" ? T.tarjetaSesion.creando : tarjeta === "descargada" ? T.tarjetaSesion.descargada : T.tarjetaSesion.compartir}
          </Boton>
        )}
        <Boton onClick={() => salir("/entrenar")}>{T.resumen.cambiarFiltros}</Boton>
        <Boton variante="fantasma" onClick={() => salir("/")}>{T.resumen.inicio}</Boton>
      </div>
      {tarjeta === "error" && <p role="alert" className="-mt-3 text-sm text-baja">{T.tarjetaSesion.error}</p>}
      <Descargo />
    </section>
  );
}
