import type { IndicadorGrafico, Temporalidad } from "@app/nucleo";
import { Switch } from "radix-ui";
import { useMemo } from "react";
import { Link } from "react-router";
import { Boton } from "../componentes/Boton";
import { useCookies } from "../cookies/ProveedorCookies";
import { ControlSegmentado } from "../componentes/ControlSegmentado";
import { useEsMovil, useModoOscuro, usePreferencias } from "../contexto/Preferencias";
import { AvisosDiario } from "../diario/AvisosDiario";
import { PrivacidadRankings } from "../rangos/PrivacidadRankings";
import { setupDeEjemplo } from "../graficos/ejemplo";
import { Grafico } from "../graficos/Grafico";
import { coloresGrafico } from "../graficos/temas";
import type { ColoresAMano, ModoAnimacion, ModoTema, TresGraficos } from "../preferencias";
import { T } from "../textos";

const TEMPORALIDADES: Temporalidad[] = ["M1", "M5", "M15", "M30", "H1", "H4", "D1"];
const INDICADORES_EJEMPLO: IndicadorGrafico[] = [{ tipo: "ema", periodo: 9 }, { tipo: "ema", periodo: 21 }];
const CAMPOS: (keyof ColoresAMano)[] = ["sube", "baja", "fondo", "cuadricula"];
const titulo = "etiqueta";

/** ICU (Chrome, Node) aún da algunos nombres antiguos de zona: se muestran los actuales si el navegador los acepta. */
const NOMBRES_ACTUALES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Europe/Kiev": "Europe/Kyiv", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Atlantic/Faeroe": "Atlantic/Faroe", "America/Godthab": "America/Nuuk",
};
function nombreActual(zona: string): string {
  const actual = NOMBRES_ACTUALES[zona];
  if (!actual) return zona;
  try {
    new Intl.DateTimeFormat("es", { timeZone: actual });
    return actual;
  } catch {
    return zona;
  }
}

export function Ajustes() {
  const { preferencias: p, cambiar } = usePreferencias();
  const oscuro = useModoOscuro();
  const movil = useEsMovil();
  const colores = useMemo(() => coloresGrafico(p.aMano, oscuro), [p.aMano, oscuro]);
  const ejemplo = useMemo(setupDeEjemplo, []);
  const zonas = useMemo(() => [...new Set(Intl.supportedValuesOf("timeZone").map(nombreActual))].sort(), []);
  const zonaDispositivo = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function cambiarGrafico(estilo: "intradia" | "swing", i: number, tf: Temporalidad) {
    const nuevas = [...p.graficos[estilo]] as TresGraficos;
    nuevas[i] = tf;
    cambiar({ graficos: { ...p.graficos, [estilo]: nuevas } });
  }

  return (
    <section className="pagina flex flex-col gap-8 py-6">
      <h1 className="font-titular text-4xl">{T.ajustes.titulo}</h1>

      <section aria-labelledby="apariencia" className="flex flex-col gap-4">
        <h2 id="apariencia" className={titulo}>{T.ajustes.apariencia}</h2>
        <ControlSegmentado<ModoTema> etiqueta={T.ajustes.tema} id="modo" valor={p.modo} onCambiar={(modo) => cambiar({ modo })}
          opciones={[{ valor: "claro", etiqueta: T.ajustes.claro }, { valor: "oscuro", etiqueta: T.ajustes.oscuro }, { valor: "sistema", etiqueta: T.ajustes.sistema }]} />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-bold">{T.ajustes.animacion}</p>
          <ControlSegmentado<ModoAnimacion> etiqueta={T.ajustes.animacion} id="animacion" valor={p.animacion} onCambiar={(animacion) => cambiar({ animacion })}
            opciones={[{ valor: "sistema", etiqueta: T.ajustes.animacionSistema }, { valor: "siempre", etiqueta: T.ajustes.animacionSiempre }]} />
          <p className="text-xs text-gris">{T.ajustes.animacionNota}</p>
        </div>
      </section>

      <section aria-labelledby="colores" className="flex flex-col gap-4">
        <h2 id="colores" className={titulo}>{T.ajustes.elegirColores}</h2>
        <div className="flex flex-col gap-3 rounded-xl border border-linea bg-papel p-4">
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="cuadricula">{T.ajustes.mostrarCuadricula}</label>
            <Switch.Root id="cuadricula" checked={p.cuadricula} onCheckedChange={(cuadricula) => cambiar({ cuadricula })}
              className="relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-linea bg-hundido transition-colors data-[state=checked]:bg-tinta">
              <Switch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-papel shadow transition-transform data-[state=checked]:translate-x-[1.3rem]" />
            </Switch.Root>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS.filter((campo) => campo !== "cuadricula" || p.cuadricula).map((campo) => (
              <label key={campo} className="flex items-center justify-between gap-2 text-sm">
                {T.ajustes[campo]}
                <input type="color" value={colores[campo]} onChange={(e) => cambiar({ aMano: { ...p.aMano, [campo]: e.target.value } })}
                  className="h-8 w-12 cursor-pointer rounded border border-linea bg-papel" />
              </label>
            ))}
          </div>
          <Boton variante="fantasma" className="-ml-3 self-start px-3" onClick={() => cambiar({ aMano: {} })}>{T.ajustes.restablecer}</Boton>
        </div>
        <Grafico antes={ejemplo} temporalidad="M5" despues={null} animar={false} saltar={0} toque={null} nivel={1}
          colores={colores} cuadricula={p.cuadricula} indicadores={INDICADORES_EJEMPLO} desfase={0} alto={220} etiqueta={T.ajustes.vistaPrevia}
          titulos={!movil} />
      </section>

      <section aria-labelledby="graficos-defecto" className="flex flex-col gap-3">
        <h2 id="graficos-defecto" className={titulo}>{T.ajustes.graficosDefecto}</h2>
        {(["intradia", "swing"] as const).map((estilo) => (
          <div key={estilo} className="grid grid-cols-3 gap-2">
            {p.graficos[estilo].map((tf, i) => (
              <label key={i} className="flex flex-col gap-1 text-xs text-gris">
                {T.ajustes.grafico(T.filtros.estilos[estilo], i + 1)}
                <select value={tf} onChange={(e) => cambiarGrafico(estilo, i, e.target.value as Temporalidad)}
                  className="cifras rounded-lg border border-linea bg-papel px-2 py-2 text-sm text-tinta">
                  {TEMPORALIDADES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            ))}
          </div>
        ))}
      </section>

      {/* Sin aria-labelledby: el nombre «Zona horaria» ya lo lleva el desplegable (dos elementos con el mismo nombre confunden). */}
      <section className="flex flex-col gap-2">
        <h2 className={titulo}>{T.ajustes.zona}</h2>
        <select aria-label={T.ajustes.zona} value={p.zonaHoraria} onChange={(e) => cambiar({ zonaHoraria: e.target.value })}
          className="rounded-lg border border-linea bg-papel px-3 py-2 text-sm text-tinta">
          <option value="dispositivo">{T.ajustes.zonaDispositivo(zonaDispositivo)}</option>
          {zonas.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
        <p className="text-xs text-gris">{T.ajustes.zonaNota}</p>
      </section>

      <PrivacidadRankings />
      <AvisosDiario />
      <SeccionCookies />
    </section>
  );
}

/** La elección de cookies, para cambiarla cuando se quiera (spec del hito 11, §6.1), y el enlace a los textos legales. */
function SeccionCookies() {
  const { hayPixeles, decision, quien, varios, abrirAviso } = useCookies();
  return (
    <section aria-labelledby="cookies" className="flex flex-col gap-2">
      <h2 id="cookies" className={titulo}>{T.cookies.titulo}</h2>
      {hayPixeles ? (
        <>
          <p className="text-sm">{T.cookies.eleccion(decision)}</p>
          <p className="text-xs text-gris">{varios ? T.cookies.nota(quien) : T.cookies.notaUno(quien)}</p>
          <Boton variante="secundario" className="self-start" onClick={abrirAviso}>{T.cookies.cambiar}</Boton>
        </>
      ) : (
        <p className="text-sm">
          {T.cookies.sinPixeles}{" "}
          <Link to="/legal/cookies" className="font-bold underline underline-offset-2">{T.cookies.masInfo}</Link>
        </p>
      )}
      <Link to="/legal" className="self-start text-sm font-bold underline underline-offset-2">{T.cookies.legal}</Link>
    </section>
  );
}
