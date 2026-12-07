import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ErrorApi } from "../api/cliente";
import type { Casilla, ResultadoDiario as Resultado } from "../api/tipos";
import { Boton, BotonEnlace } from "../componentes/Boton";
import { Cargando, ErrorVista } from "../componentes/Estados";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { useRegistro } from "../cuenta/registro-contexto";
import { formatearR } from "../graficos/formato";
import { T } from "../textos";
import { cn } from "../utilidades/cn";
import { avisosActivos, soporteAvisos } from "./avisos";
import { compartir, descargarImagen } from "./compartir";

const COLOR: Record<Casilla, string> = { acierto: "bg-sube", fallo: "bg-baja", duda: "border border-linea bg-hundido" };
const tono = (r: number) => (r > 0 ? "text-sube" : r < 0 ? "text-baja" : "text-tinta");

/**
 * El resultado del reto diario (spec del hito 6, §9), solo con el reto completado: las 5 casillas, la R total, la
 * racha y la máxima, «Compartir» (texto e imagen, o copiar el texto) y «Activar avisos» si el dispositivo puede y no
 * están activos; y cada setup con su decisión, su R y lo que hicieron los demás, que lleva a su repaso. Sin completar
 * (404), vuelve a jugarlo.
 */
export function ResultadoDiario() {
  const { fecha = "" } = useParams();
  const cliente = useCliente();
  const { estado: cuenta } = useCuenta();
  const { abrir } = useRegistro();
  const navegar = useNavigate();
  const [datos, setDatos] = useState<Resultado | "cargando" | "error">("cargando");
  const [intento, setIntento] = useState(0);
  const [compartido, setCompartido] = useState<"copiado" | "fallo" | null>(null);
  const [ofrecerAvisos, setOfrecerAvisos] = useState(false);

  useEffect(() => {
    let vivo = true;
    setDatos("cargando");
    cliente.resultadoDiario(fecha).then((r) => vivo && setDatos(r)).catch((e) => {
      if (!vivo) return;
      if (e instanceof ErrorApi && e.estado === 404) navegar("/diario", { replace: true });
      else setDatos("error");
    });
    return () => {
      vivo = false;
    };
  }, [cliente, fecha, intento]);

  useEffect(() => {
    if (soporteAvisos() !== "si") return;
    let vivo = true;
    avisosActivos().then((activos) => vivo && setOfrecerAvisos(!activos)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  if (datos === "cargando") return <Cargando etiqueta={T.diario.cargando} />;
  if (datos === "error") return <ErrorVista mensaje={T.diario.errorResultado} onReintentar={() => setIntento((i) => i + 1)} />;
  const r = datos;
  const enlace = window.location.origin;

  async function alCompartir() {
    const resultado = await compartir(r, enlace);
    setCompartido(resultado === "copiado" || resultado === "fallo" ? resultado : null);
  }

  return (
    <section className="pagina flex flex-col gap-6 py-6">
      <header className="flex flex-col gap-3">
        <p className="etiqueta">{T.diario.titulo}</p>
        <h1 className="font-titular text-5xl leading-none">{`Reto #${r.numero}`}</h1>
        <div role="img" aria-label={T.diario.casillas(r.casillas.map((c) => T.diario.nombreCasilla[c]))} className="flex gap-2">
          {r.casillas.map((c, i) => <span key={i} className={cn("size-11 rounded-lg", COLOR[c])} />)}
        </div>
      </header>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-linea bg-papel p-4">
          <dt className="etiqueta">{T.diario.rTotal}</dt>
          <dd className={cn("cifra-grande mt-1", tono(r.rTotal))}>{formatearR(r.rTotal)}</dd>
        </div>
        <div className="rounded-xl border border-linea bg-papel p-4">
          <dt className="etiqueta">{T.diario.tuRacha}</dt>
          <dd className="mt-1 flex flex-col gap-1">
            <span className="cifra-grande">{T.diario.racha(r.racha)}</span>
            <span className="text-xs text-gris">{T.diario.rachaMaxima(r.rachaMaxima)}</span>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Boton variante="principal" onClick={() => void alCompartir()}>{compartido === "copiado" ? T.diario.copiado : T.diario.compartir}</Boton>
        <Boton variante="secundario" onClick={() => void descargarImagen(r, enlace)}>{T.diario.descargar}</Boton>
        {ofrecerAvisos && <BotonEnlace to="/ajustes" variante="secundario">{T.diario.activarAvisos}</BotonEnlace>}
      </div>
      {compartido === "fallo" && <p role="alert" className="-mt-3 text-sm text-baja">{T.diario.errorCompartir}</p>}
      {cuenta.anonimo && (
        <div className="flex flex-col gap-3 rounded-xl bg-hundido p-4 text-sm">
          <p className="font-bold">{T.diario.registrateRacha}</p>
          <Boton variante="tinta" className="self-start" onClick={() => abrir("crear")}>{T.invitado.crearCuenta}</Boton>
        </div>
      )}
      <section aria-labelledby="los-setups" className="flex flex-col gap-3">
        <h2 id="los-setups" className="etiqueta">{T.diario.listaSetups}</h2>
        <ul aria-label={T.diario.listaSetups} className="divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-papel">
          {r.setups.map((s, i) => {
            const pct = s.jugadores > 0 ? Math.round((s.entraron / s.jugadores) * 100) : 0;
            const entro = s.decision === "entraria";
            const frase = entro || s.r === 0 ? null : s.r > 0 ? T.resultado.perdido(formatearR(s.r)) : T.resultado.librado(formatearR(s.r));
            return (
              <li key={s.setup}>
                <Link to={`/diario/${r.fecha}/${s.setup}`} title={T.diario.verRepaso(i + 1)}
                  className="flex flex-col gap-2 px-4 py-3 hover:bg-hundido">
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className={cn("size-4 shrink-0 rounded", COLOR[s.casilla])} />
                    <span className="flex flex-1 flex-col">
                      <span className="font-bold">{T.diario.setup(i + 1)}</span>
                      <span className="text-sm text-tinta-2">{T.decisiones[s.decision] ?? s.decision}</span>
                    </span>
                    {/* lo que no jugaste no es tuyo: 0,00 R sin color, y la R del setup, aparte, como en Entrenar */}
                    <span className="flex flex-col items-end">
                      <span className={cn("cifras text-sm font-bold", entro ? tono(s.r) : "text-tinta")}>{formatearR(entro ? s.r : 0)}</span>
                      {frase && <span className="text-xs text-gris">{frase}</span>}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span role="img" aria-label={T.diario.entro(pct)} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-hundido">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-tinta" style={{ width: `${pct}%` }} />
                    </span>
                    <span aria-hidden="true" className="cifras shrink-0 text-xs font-bold">{T.diario.entroEl(pct)}</span>
                    <span className="shrink-0 text-xs text-gris">{T.diario.jugadores(s.jugadores)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <BotonEnlace to="/diarios" variante="fantasma" className="self-start">{T.diario.historialTitulo}</BotonEnlace>
    </section>
  );
}
