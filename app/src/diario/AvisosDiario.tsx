import { Switch } from "radix-ui";
import { useEffect, useMemo, useState } from "react";
import { useCliente } from "../cuenta/Cuenta";
import { T } from "../textos";
import { type AjustesAvisos, guardarAjustesAvisos, leerAjustesAvisos } from "./ajustesAvisos";
import { activarAvisos, avisosActivos, desactivarAvisos, permisoAvisos, soporteAvisos } from "./avisos";
import { zonaDispositivo } from "./fecha";

const interruptor = "relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-linea bg-hundido transition-colors disabled:cursor-default disabled:opacity-50 data-[state=checked]:bg-tinta";
const bolita = "block h-5 w-5 translate-x-0.5 rounded-full bg-papel shadow transition-transform data-[state=checked]:translate-x-[1.3rem]";

/**
 * «Avisos del reto diario» en Ajustes (spec del hito 6, §8): el interruptor, la hora del aviso (9:00 por defecto) y el
 * recordatorio de las 20:00. El permiso solo se pide al activarlos; si se rechaza, se explica y no se vuelve a pedir.
 * En un iPhone sin la app en la pantalla de inicio, la guía de 3 pasos; con iOS anterior a 16.4, que no se puede. Al
 * abrir Ajustes con los avisos puestos y el permiso concedido, si cambió la zona (un viaje) o se perdió la suscripción,
 * vuelve a suscribirse.
 */
export function AvisosDiario() {
  const cliente = useCliente();
  const soporte = useMemo(() => soporteAvisos(), []);
  const [ajustes, setAjustes] = useState<AjustesAvisos>(leerAjustesAvisos);
  const [activos, setActivos] = useState(false);
  const [denegado, setDenegado] = useState(() => permisoAvisos() === "denied");
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState(false);

  const guardar = (a: AjustesAvisos) => {
    guardarAjustesAvisos(a);
    setAjustes(a);
  };

  useEffect(() => {
    if (soporte !== "si") return;
    let vivo = true;
    (async () => {
      const ya = await avisosActivos();
      if (!vivo) return;
      setActivos(ya);
      const a = leerAjustesAvisos();
      if (a.activos && permisoAvisos() === "granted" && (!ya || a.zona !== zonaDispositivo())) {
        if ((await activarAvisos(cliente, { horaAviso: a.horaAviso, recordatorio: a.recordatorio })) === "activados" && vivo) {
          setActivos(true);
          guardar({ ...a, zona: zonaDispositivo() });
        }
      }
    })().catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, soporte]);

  async function activar(o: { horaAviso: string; recordatorio: boolean }) {
    setOcupado(true);
    setFallo(false);
    try {
      const r = await activarAvisos(cliente, o);
      if (r === "activados") {
        setActivos(true);
        guardar({ activos: true, ...o, zona: zonaDispositivo() });
      } else if (r === "denegado") {
        setDenegado(true);
      }
    } catch {
      setFallo(true);
    } finally {
      setOcupado(false);
    }
  }

  async function alPulsar(si: boolean) {
    if (si) return activar({ horaAviso: ajustes.horaAviso, recordatorio: ajustes.recordatorio });
    setOcupado(true);
    setFallo(false);
    try {
      await desactivarAvisos(cliente);
      setActivos(false);
      guardar({ ...ajustes, activos: false });
    } catch {
      setFallo(true);
    } finally {
      setOcupado(false);
    }
  }

  async function cambiar(o: Partial<Pick<AjustesAvisos, "horaAviso" | "recordatorio">>) {
    const nuevos = { ...ajustes, ...o };
    guardar(nuevos);
    if (activos) await activar({ horaAviso: nuevos.horaAviso, recordatorio: nuevos.recordatorio });
  }

  return (
    <section aria-labelledby="avisos-diario" className="flex flex-col gap-3">
      <h2 id="avisos-diario" className="etiqueta">{T.diario.avisosTitulo}</h2>
      {soporte === "instalar_iphone" && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-tinta-2">{T.diario.guiaIphoneTitulo}</p>
          <ol className="list-decimal space-y-1 pl-5">{T.diario.guiaIphone.map((paso) => <li key={paso}>{paso}</li>)}</ol>
        </div>
      )}
      {soporte === "ios_viejo" && <p className="text-sm text-tinta-2">{T.diario.iosViejo}</p>}
      {soporte === "no" && <p className="text-sm text-tinta-2">{T.diario.sinAvisos}</p>}
      {soporte === "si" && (
        <>
          <div className="flex items-center justify-between gap-2 text-sm">
            <p className="text-tinta-2">{T.diario.avisosNota}</p>
            <Switch.Root aria-labelledby="avisos-diario" checked={activos} disabled={denegado || ocupado} onCheckedChange={(si) => void alPulsar(si)}
              className={interruptor}>
              <Switch.Thumb className={bolita} />
            </Switch.Root>
          </div>
          {denegado && <p role="status" className="rounded-lg bg-aviso-suave p-3 text-sm text-aviso">{T.diario.avisosDenegados}</p>}
          {fallo && <p role="alert" className="text-sm text-baja">{T.diario.errorAvisos}</p>}
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="hora-aviso">{T.diario.horaAviso}</label>
            <input id="hora-aviso" type="time" step={300} value={ajustes.horaAviso} disabled={denegado}
              onChange={(e) => e.target.value && void cambiar({ horaAviso: e.target.value })}
              className="cifras rounded-lg border border-linea bg-papel px-3 py-1.5 text-sm text-tinta" />
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="recordatorio-diario">{T.diario.recordatorio}</label>
            <Switch.Root id="recordatorio-diario" checked={ajustes.recordatorio} disabled={denegado}
              onCheckedChange={(recordatorio) => void cambiar({ recordatorio })} className={interruptor}>
              <Switch.Thumb className={bolita} />
            </Switch.Root>
          </div>
        </>
      )}
    </section>
  );
}
