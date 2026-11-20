import type { IndicadorGrafico } from "@app/nucleo";
import { type FormEvent, useId, useMemo, useState } from "react";
import { Boton } from "../componentes/Boton";
import { Candado, IconoCandado } from "../componentes/Candado";
import { Chip, Etiqueta } from "../componentes/Chip";
import { PanelDesplegable } from "../componentes/PanelDesplegable";
import { useModoOscuro, usePreferencias } from "../contexto/Preferencias";
import { useRegistro } from "../cuenta/registro-contexto";
import { T } from "../textos";
import { agruparIndicadores, claveIndicador, nombreIndicador, tonosIndicadores } from "./datos";
import { coloresGrafico } from "./temas";
import { GRUPOS, TIPOS_INDICADOR, type TipoIndicador, coincide, crearIndicador, valoresIndicador, valoresIniciales, valoresNumericos } from "./tipos";

/** Para ordenar los chips de una fila por sus valores (9, 20, 21, 50…). */
const porValores = (a: IndicadorGrafico, b: IndicadorGrafico) => {
  const [x, y] = [valoresNumericos(a), valoresNumericos(b)];
  for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] ?? 0) !== (y[k] ?? 0)) return (x[k] ?? 0) - (y[k] ?? 0);
  return 0;
};

/**
 * Una fila del menú: el indicador y sus chips (los períodos habituales y los puestos de otro período, pulsados), con
 * «Otro» para poner cualquiera. El invitado elige el de por defecto; los demás se ven con candado (son de la cuenta).
 */
function FilaIndicador({ tipo: t, activos, claves, invitado, desactivado, idSinVolumen, onQuitar, onAnadir }: {
  tipo: TipoIndicador; activos: IndicadorGrafico[]; claves: Set<string>; invitado: boolean; desactivado: boolean; idSinVolumen: string;
  onQuitar: (lista: IndicadorGrafico[]) => void; onAnadir: (i: IndicadorGrafico) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState(() => valoresIniciales(t));
  const [error, setError] = useState<string | null>(null);
  const opciones = useMemo(() => {
    const vistas = new Set<string>();
    return [...t.rapidos, ...activos.filter((a) => a.tipo === t.tipo)].filter((i) => {
      const clave = claveIndicador(i);
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    }).sort(porValores);
  }, [t, activos]);
  const porDefecto = claveIndicador(t.porDefecto);

  function anadir(e: FormEvent) {
    e.preventDefault();
    const nuevo = crearIndicador(t.tipo, valores);
    if ("error" in nuevo) return setError(nuevo.error);
    if (claves.has(claveIndicador(nuevo))) return setError(T.graficos.yaPuesto);
    onAnadir(nuevo);
    setEditando(false);
    setError(null);
    setValores(valoresIniciales(t));
  }

  const otro = (
    <button type="button" aria-label={T.graficos.otroDe(t.nombre)} aria-expanded={editando} onClick={() => { setEditando(!editando); setError(null); }}
      className="flex items-center gap-1 rounded-full border border-dashed border-linea-fuerte px-3 py-1.5 text-sm text-tinta-2 hover:border-tinta hover:text-tinta">
      {T.graficos.otro}{invitado && <IconoCandado />}
    </button>
  );
  return (
    <div role="group" aria-label={t.nombre} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <p aria-hidden="true" className="text-xs font-bold text-tinta-2">{t.nombre}</p>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((i) => {
          const clave = claveIndicador(i);
          const activo = claves.has(clave);
          const bloqueado = invitado && !activo && clave !== porDefecto;   // el puesto siempre se puede quitar
          const chip = (
            <Chip key={clave} activo={activo} aria-label={nombreIndicador(i)} disabled={desactivado}
              aria-describedby={desactivado ? idSinVolumen : undefined} onClick={() => (activo ? onQuitar([i]) : onAnadir(i))}>
              <span className="flex items-center gap-1">{t.campos.length === 0 ? T.graficos.mostrar : valoresIndicador(i)}{bloqueado && <IconoCandado />}</span>
            </Chip>
          );
          return bloqueado ? <Candado key={clave} motivo={T.candados.periodo}>{chip}</Candado> : chip;
        })}
        {t.campos.length > 0 && (invitado ? <Candado motivo={T.candados.periodo}>{otro}</Candado> : otro)}
      </div>
      {editando && (
        <form onSubmit={anadir} className="flex flex-wrap items-end gap-2">
          {t.campos.map((c) => (
            <label key={c.clave} className="flex flex-col gap-1 text-xs text-gris">
              {c.etiqueta}
              <input inputMode={c.decimales ? "decimal" : "numeric"} value={valores[c.clave]} autoComplete="off"
                onChange={(e) => setValores({ ...valores, [c.clave]: e.target.value })}
                className="cifras w-20 rounded-xl border border-linea-fuerte bg-papel px-2 py-1.5 text-sm text-tinta" />
            </label>
          ))}
          <Boton type="submit" variante="tinta" className="px-4 py-1.5">{T.graficos.anadir}</Boton>
          {error && <p role="alert" className="w-full text-xs text-baja">{error}</p>}
        </form>
      )}
    </div>
  );
}

/**
 * El menú «+ Indicador»: con cuenta, cualquier período y varias copias (EMA 9, 50 y 200 a la vez). `invitado`: ve un
 * indicador en cada setup, el de su estrategia o el que elija para ese setup (quien lo usa sustituye lo que hubiera al
 * elegir otro), con el período por defecto; el menú lo explica y ofrece crear la cuenta. `conjunto`: los de la
 * estrategia, que van en un chip («EMA 21 · 50 · 200») y se quitan juntos. Cada chip lleva un punto del color de cada
 * línea que dibuja.
 */
export function MenuIndicadores({ activos, conjunto = [], tonos, onQuitar, onAnadir, invitado = false, sinVolumen = false }: {
  activos: IndicadorGrafico[]; conjunto?: readonly IndicadorGrafico[];
  tonos?: Record<string, number[]>;   // los mismos que los gráficos; si no, por el orden de `activos`
  onQuitar: (lista: IndicadorGrafico[]) => void; onAnadir: (i: IndicadorGrafico) => void; invitado?: boolean;
  sinVolumen?: boolean;   // el activo no trae datos de volumen: «Volumen» no se puede elegir
}) {
  const idSinVolumen = useId();
  const idGrupo = useId();
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const grupos = GRUPOS.map((grupo) => ({ grupo, tipos: TIPOS_INDICADOR.filter((t) => t.grupo === grupo && coincide(t, busqueda)) }))
    .filter((g) => g.tipos.length > 0);
  const { abrir } = useRegistro();
  const { preferencias } = usePreferencias();
  const oscuro = useModoOscuro();
  const paleta = useMemo(() => coloresGrafico(preferencias.aMano, oscuro).lineas, [preferencias.aMano, oscuro]);
  const porColor = tonos ?? tonosIndicadores(activos);
  const claves = new Set(activos.map(claveIndicador));
  return (
    // «+ Indicador» primero: en el móvil la fila no se parte (se desliza) y así nunca queda fuera de la vista
    <div role="group" aria-label={T.graficos.indicadores}
      className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&>*]:shrink-0">
      <PanelDesplegable titulo={T.graficos.indicadores} abierto={abierto} onCambiar={(a) => { setAbierto(a); if (!a) setBusqueda(""); }}
        disparador={<button type="button" className="rounded-full border border-dashed border-linea-fuerte px-3 py-1 text-xs font-bold text-tinta-2 hover:border-tinta hover:text-tinta">{T.graficos.anadirIndicador}</button>}>
        {invitado && (
          <div className="mb-3 flex flex-col items-start gap-2 rounded-lg bg-hundido p-3 text-sm text-tinta-2">
            <p>{T.graficos.unoInvitado}</p>
            <button type="button" className="font-bold text-acento-texto underline" onClick={() => {
              setAbierto(false);
              abrir("crear", T.candados.anadirIndicador);
            }}>
              {T.invitado.crearCuenta}
            </button>
          </div>
        )}
        {/* fijo arriba al desplazar la lista, pegado al borde del panel (sobre su relleno: si no, la lista asoma por
            encima); sin foco al abrir: en el móvil sacaría el teclado y taparía la lista */}
        <div className="sticky -top-4 z-10 -mx-4 -mt-3 mb-1 bg-papel px-4 pt-3 pb-2">
          <input type="search" aria-label={T.graficos.buscar} placeholder={T.graficos.buscar} value={busqueda} autoComplete="off"
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full rounded-xl border border-linea-fuerte bg-papel px-3 py-2 text-sm text-tinta placeholder:text-gris" />
        </div>
        {grupos.length === 0 && <p className="text-sm text-gris">{T.graficos.sinResultados}</p>}
        <div className="flex flex-col gap-4">
          {grupos.map(({ grupo, tipos }) => (
            <section key={grupo} aria-labelledby={`${idGrupo}-${grupo}`}>
              <h3 id={`${idGrupo}-${grupo}`} className="etiqueta mb-2">{T.graficos.grupos[grupo]}</h3>
              <div className="flex flex-col divide-y divide-linea">
                {tipos.map((t) => (
                  <FilaIndicador key={t.tipo} tipo={t} activos={activos} claves={claves} invitado={invitado}
                    desactivado={sinVolumen && t.tipo === "volumen"} idSinVolumen={idSinVolumen} onQuitar={onQuitar} onAnadir={onAnadir} />
                ))}
              </div>
              {grupo === "volumen" && sinVolumen && <p id={idSinVolumen} className="mt-2 text-xs text-gris">{T.graficos.sinVolumen}</p>}
              {grupo === "niveles" && <p className="mt-2 text-xs text-gris">{T.graficos.noEnD1}</p>}
            </section>
          ))}
        </div>
      </PanelDesplegable>
      {agruparIndicadores(activos, conjunto).map((g) => (
        <Etiqueta key={g.clave} suave onQuitar={() => onQuitar(g.indicadores)} textoQuitar={T.graficos.quitar(g.nombre)}
          colores={g.indicadores.flatMap((i) => (porColor[claveIndicador(i)] ?? []).map((t) => paleta[t % paleta.length]))}>
          {g.nombre}
        </Etiqueta>
      ))}
    </div>
  );
}
