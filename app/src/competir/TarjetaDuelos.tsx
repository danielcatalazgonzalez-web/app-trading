import { Swords } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { FilaDuelo } from "../api/tipos";
import { Boton } from "../componentes/Boton";
import { useAvisar } from "../componentes/Avisos";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { alGuardarApodo } from "../rangos/apodoGuardado";
import { DialogoApodo } from "../rangos/DialogoApodo";
import { T } from "../textos";
import { compartirEnlace } from "./compartirEnlace";
import { formatearHoras, nombreJugador } from "./formato";

/** Lo que impide crear un duelo y la API explica (sin apodo, con 10 abiertos, sin setups): se enseña tal cual. */
const MOTIVOS_CREAR = ["sin_apodo", "demasiados_duelos", "sin_setups"];

/** Te toca a ti: abierto y aún sin acabar tus 10 (también una revancha por aceptar). */
const teToca = (d: FilaDuelo) => d.estado === "abierto" && !d.tuTerminado;

/**
 * Los duelos (spec del hito 9, §11): los abiertos («Te toca: ana_fx», «Esperando a ana_fx» o «Esperando rival»), tu
 * balance y «Retar a alguien», que crea el duelo, comparte su enlace y lleva a su página. En Inicio, `soloPendientes`:
 * solo sale si te toca alguno. Solo registrados; mientras carga o si falla, no ocupa sitio.
 */
export function TarjetaDuelos({ soloPendientes = false }: { soloPendientes?: boolean }) {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const avisar = useAvisar();
  const navegar = useNavigate();
  const [datos, setDatos] = useState<{ duelos: FilaDuelo[]; balance: { ganados: number; empatados: number; perdidos: number } } | null>(null);
  const [creando, setCreando] = useState(false);
  const [sinApodo, setSinApodo] = useState(false);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.misDuelos().then((d) => vivo && setDatos(d)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo]);

  // el apodo guardado en otra tarjeta de la pantalla (el torneo, en Competir): el aviso se va, como al guardarlo aquí
  useEffect(() => alGuardarApodo(() => setSinApodo(false)), []);

  async function retar() {
    setCreando(true);
    try {
      const v = await cliente.crearDuelo();
      await compartirEnlace(`${location.origin}/duelo/${v.codigo}`, T.duelo.textoCompartir, avisar);
      navegar(`/duelo/${v.codigo}`);
    } catch (e) {
      // sin apodo, el botón para elegirlo, como la tarjeta del torneo (auditoría del 2026-11-04, §3.4.3); con 10 abiertos
      // o sin setups, la API dice por qué
      if (e instanceof ErrorApi && e.codigo === "sin_apodo") setSinApodo(true);
      else avisar(e instanceof ErrorApi && MOTIVOS_CREAR.includes(e.codigo) ? e.message : T.duelo.errorCrear, "aviso");
      // sin respuesta del servidor el duelo pudo guardarse (no se repite solo): se pide la lista otra vez para que salga
      if (e instanceof ErrorApi && (e.codigo === "red" || e.codigo === "tiempo")) cliente.misDuelos().then(setDatos).catch(() => {});
    } finally {
      setCreando(false);
    }
  }

  if (cuenta.anonimo || !datos) return null;
  const abiertos = datos.duelos.filter((d) => d.estado === "abierto");
  if (soloPendientes && !abiertos.some(teToca)) return null;
  const { ganados, empatados, perdidos } = datos.balance;
  return (
    <section aria-labelledby="tarjeta-duelos" className="flex gap-4 rounded-2xl border border-linea bg-papel p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hundido">
        <Swords aria-hidden className="size-5 text-tinta" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <h2 id="tarjeta-duelos" className="font-titular text-2xl leading-none">{T.duelo.titulo}</h2>
        {abiertos.length > 0 && (
          <ul className="flex w-full flex-col gap-1">
            {(soloPendientes ? abiertos.filter(teToca) : abiertos).map((d) => (
              <li key={d.codigo}>
                {/* en el móvil, el plazo debajo: al lado, «(aún sin rival)» se partía en dos líneas */}
                <Link to={`/duelo/${d.codigo}`} className="flex flex-col rounded-lg py-1 text-sm hover:underline sm:flex-row sm:justify-between sm:gap-3">
                  <span className={teToca(d) ? "font-bold" : "text-tinta-2"}>
                    {teToca(d) ? (d.otro ? T.duelo.teToca(nombreJugador(d.otro)) : T.duelo.teTocaSinRival)
                      : d.otro ? T.duelo.esperandoA(nombreJugador(d.otro)) : T.duelo.esperandoRival}
                  </span>
                  <span className="shrink-0 text-gris">{T.duelo.quedan(formatearHoras(d.caduca))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {!soloPendientes && ganados + empatados + perdidos > 0 && <p className="text-sm text-tinta-2">{T.duelo.balance(ganados, empatados, perdidos)}</p>}
        {!soloPendientes && <Boton variante="principal" disabled={creando} onClick={() => void retar()}>{creando ? T.duelo.creando : T.duelo.retar}</Boton>}
        {/* el apodo, aquí mismo (arreglo 7): al guardarlo, el aviso se va y ya se puede retar */}
        {sinApodo && (
          <DialogoApodo titulo={T.duelo.sinApodo} onGuardado={() => setSinApodo(false)}
            disparador={<button type="button" className="text-left text-sm underline">{T.duelo.sinApodo}</button>} />
        )}
      </div>
    </section>
  );
}
