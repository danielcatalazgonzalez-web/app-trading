import { ClipboardList } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { FilaExamen } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { Cargando, ErrorVista, Vacio } from "../componentes/Estados";
import { usePreferencias } from "../contexto/Preferencias";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { BloqueoInvitado } from "../fondeo/BloqueoInvitado";
import { T } from "../textos";

const PAGINA = 20;
const fecha = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historial de exámenes (spec del hito 5, §7), de 20 en 20; cada fila abre su revisión. El invitado ve el candado. */
export function Historial() {
  const { estado: cuenta } = useCuenta();
  if (cuenta.anonimo) {
    return (
      <section className="flex max-w-2xl flex-col gap-4 py-6">
        <h1 className="font-titular text-4xl">{T.historial.titulo}</h1>
        <BloqueoInvitado texto={T.inicio.examenTexto} motivo={T.candados.examen} />
      </section>
    );
  }
  return <HistorialRegistrado />;
}

function HistorialRegistrado() {
  const cliente = useCliente();
  const { cambiar } = usePreferencias();
  const navegar = useNavigate();
  const [filas, setFilas] = useState<FilaExamen[] | "cargando" | "error">("cargando");
  const [hayMas, setHayMas] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setFilas("cargando");
    cliente.examenes().then((f) => {
      if (!vivo) return;
      setFilas(f);
      setHayMas(f.length === PAGINA);
    }).catch(() => vivo && setFilas("error"));
    return () => {
      vivo = false;
    };
  }, [cliente, intento]);

  if (filas === "cargando") return <Cargando etiqueta={T.historial.cargando} />;
  if (filas === "error") return <ErrorVista mensaje={T.historial.error} onReintentar={() => setIntento((i) => i + 1)} />;
  if (filas.length === 0) {
    return (
      <section className="flex max-w-2xl flex-col gap-4 py-6">
        <h1 className="font-titular text-4xl">{T.historial.titulo}</h1>
        <Vacio icono={ClipboardList} titulo={T.historial.vacioTitulo} texto={T.historial.vacioTexto}
          accion={<Boton variante="principal" onClick={() => { cambiar({ modoSesion: "examen" }); navegar("/entrenar"); }}>{T.historial.hacer}</Boton>} />
      </section>
    );
  }

  async function verMas(actuales: FilaExamen[]) {
    const mas = await cliente.examenes(actuales[actuales.length - 1].creada);
    setFilas([...actuales, ...mas]);
    setHayMas(mas.length === PAGINA);
  }

  return (
    <section className="flex max-w-2xl flex-col gap-4 py-6">
      <h1 className="font-titular text-4xl">{T.historial.titulo}</h1>
      <ul className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
        {filas.map((f) => (
          <li key={f.id}>
            <Link to={f.estado === "terminada" ? `/examenes/${f.id}` : "/"} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-hundido">
              <span className="flex flex-col">
                <span className="font-bold">{T.historial.fila(f.tamano, f.nivel)}</span>
                <span className="cifras text-xs text-gris">{fecha.format(new Date(f.creada))}</span>
              </span>
              <span className="text-sm text-tinta-2">
                {f.estado !== "terminada" ? T.historial.enCurso
                  : !f.completa ? T.historial.incompleto
                  : f.veredicto ? T.veredicto.estados[f.veredicto.estado] : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {hayMas && <Boton variante="secundario" className="self-center" onClick={() => void verMas(filas)}>{T.historial.verMas}</Boton>}
    </section>
  );
}
