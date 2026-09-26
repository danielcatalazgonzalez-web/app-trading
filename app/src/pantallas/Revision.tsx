import type { CategoriaVentaja } from "@app/nucleo";
import { Check, CircleHelp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { RevisionConPosicion } from "../api/tipos";
import { useResumenCatalogo } from "../catalogo/useResumenCatalogo";
import { Boton } from "../componentes/Boton";
import { Descargo } from "../componentes/Descargo";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { Veredicto } from "../componentes/Veredicto";
import { usePreferencias } from "../contexto/Preferencias";
import { useCliente } from "../cuenta/Cuenta";
import { etiquetaCategoria, filtrosParaPracticar } from "../examen/practicar";
import { formatearR } from "../graficos/formato";
import { PREFERENCIAS_INICIALES } from "../preferencias";
import { T } from "../textos";
import { cn } from "../utilidades/cn";

const titulo = "etiqueta";

/** Revisión de un examen (spec del hito 5, §6): veredicto, números, posición, puntos fuertes y repaso. */
export function Revision() {
  const { id = "" } = useParams();
  const cliente = useCliente();
  const catalogo = useResumenCatalogo();
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();
  const [estado, setEstado] = useState<{ fase: "cargando" } | { fase: "error" } | { fase: "lista"; rev: RevisionConPosicion }>({ fase: "cargando" });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setEstado({ fase: "cargando" });
    cliente.revision(id).then((rev) => vivo && setEstado({ fase: "lista", rev })).catch(() => vivo && setEstado({ fase: "error" }));
    return () => {
      vivo = false;
    };
  }, [cliente, id, intento]);

  if (estado.fase === "cargando") return <Cargando etiqueta={T.revision.cargando} />;
  if (estado.fase === "error") return <ErrorVista mensaje={T.revision.error} onReintentar={() => setIntento((i) => i + 1)} />;
  const { rev } = estado;
  const nombres = catalogo.estado === "listo" ? Object.fromEntries(catalogo.resumen.activos.map((a) => [a.id, a.nombre])) : {};

  function practicar(c: CategoriaVentaja) {
    cambiar({ modoSesion: "entrenamiento", filtros: { ...PREFERENCIAS_INICIALES.filtros, ...filtrosParaPracticar(c) } });
    navegar("/entrenar");
  }

  const categoria = (c: CategoriaVentaja | null, nombre: string) => c && (
    <div className="flex flex-col gap-2 rounded-xl bg-hundido p-4">
      <p className="text-xs text-gris">{nombre}</p>
      <p className="font-bold">{etiquetaCategoria(c.dimension, c.valor, nombres)}</p>
      <p className="cifras text-sm text-tinta-2">{formatearR(c.ventaja)} · {T.revision.decisiones(c.decisiones)}</p>
      <Boton variante="secundario" className="self-start" onClick={() => practicar(c)}>{T.revision.practicar}</Boton>
    </div>
  );

  return (
    <section className="flex max-w-2xl flex-col gap-6 py-6">
      <h1 className="font-titular text-4xl">{T.revision.titulo}</h1>
      <Veredicto veredicto={rev.veredicto} />
      {!rev.completa && <p className="text-sm text-gris">{T.revision.incompleto(rev.respondidas, rev.tamano)}</p>}

      <section aria-labelledby="numeros" className="flex flex-col gap-2">
        <h2 id="numeros" className={titulo}>{T.revision.numeros}</h2>
        <p className="cifras text-sm text-tinta-2">
          {T.revision.decisiones(rev.veredicto.n)} · {T.revision.operaciones(rev.veredicto.operaciones)}
          {rev.rMedia !== null && <> · {T.revision.rMedia(formatearR(rev.rMedia))}</>}
        </p>
        {rev.dudas && rev.dudas.total > 0 && <p className="text-sm text-tinta-2">{T.revision.dudas(rev.dudas.total, rev.dudas.ganaron, rev.dudas.perdieron)}</p>}
      </section>

      <section aria-labelledby="posicion" className="flex flex-col gap-2">
        <h2 id="posicion" className={titulo}>{T.revision.posicionTitulo}</h2>
        <p className="text-sm">{rev.posicion.percentil === null ? T.revision.sinPosicion : T.revision.posicion(rev.posicion.percentil, rev.tamano, rev.nivel)}</p>
      </section>

      <section aria-labelledby="fuertes" className="flex flex-col gap-3">
        <h2 id="fuertes" className={titulo}>{T.revision.fuertesTitulo}</h2>
        {rev.fuerte || rev.debil ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {categoria(rev.fuerte, T.revision.fuerte)}
              {categoria(rev.debil, T.revision.debil)}
            </div>
            <p className="text-xs text-gris">{T.revision.indicios}</p>
          </>
        ) : <p className="text-sm text-gris">{T.revision.sinFuertes}</p>}
      </section>

      <section aria-labelledby="repaso" className="flex flex-col gap-2">
        <h2 id="repaso" className={titulo}>{T.revision.repaso}</h2>
        <ul aria-label={T.revision.repaso} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {rev.setups.map((s, i) => {
            const Icono = s.acierto === null ? CircleHelp : s.acierto ? Check : X;
            return (
              <li key={s.setup}>
                <Link to={`/examenes/${rev.id}/${s.setup}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-hundido">
                  <span className="flex items-center gap-2">
                    <Icono size={16} aria-label={s.acierto === null ? T.revision.duda : s.acierto ? T.revision.acierto : T.revision.fallo}
                      className={cn(s.acierto === null ? "text-gris" : s.acierto ? "text-sube" : "text-baja")} />
                    {T.revision.setup(i + 1)} · {T.decisiones[s.decision] ?? s.decision}
                  </span>
                  <span className={cn("cifras", (s.r ?? 0) > 0 ? "text-sube" : (s.r ?? 0) < 0 ? "text-baja" : "text-gris")}>{s.r === null ? "—" : formatearR(s.r)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <Descargo />
    </section>
  );
}
