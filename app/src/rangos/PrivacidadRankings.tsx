import { Switch } from "radix-ui";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Privacidad } from "../api/tipos";
import { useCliente, useCuenta } from "../cuenta/Cuenta";
import { T } from "../textos";
import { CampoApodo } from "./CampoApodo";

const interruptor = "relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-linea bg-hundido transition-colors disabled:cursor-default disabled:opacity-50 data-[state=checked]:bg-tinta";
const bolita = "block h-5 w-5 translate-x-0.5 rounded-full bg-papel shadow transition-transform data-[state=checked]:translate-x-[1.3rem]";

/** «Rankings y privacidad» en Ajustes (spec del hito 8, §7.1): el apodo, ocultarse y la cuenta pública. Solo registrados. */
export function PrivacidadRankings() {
  const { estado: cuenta } = useCuenta();
  const cliente = useCliente();
  const [privacidad, setPrivacidad] = useState<Privacidad | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (cuenta.anonimo) return;
    let vivo = true;
    cliente.privacidad().then((p) => vivo && setPrivacidad(p)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [cliente, cuenta.anonimo]);

  if (cuenta.anonimo || !privacidad) return null;

  async function cambiar(campo: "oculto" | "publica", valor: boolean) {
    const antes = privacidad!;
    setError(false);
    setPrivacidad({ ...antes, [campo]: valor });
    try {
      setPrivacidad(await cliente.cambiarPrivacidad({ [campo]: valor }));
    } catch {
      setPrivacidad(antes);   // vuelve al valor de antes, con el aviso
      setError(true);
    }
  }

  const interruptores = [
    { campo: "oculto" as const, titulo: T.privacidad.ocultar, nota: T.privacidad.ocultarNota },
    { campo: "publica" as const, titulo: T.privacidad.publica, nota: T.privacidad.publicaNota },
  ];
  return (
    <section aria-labelledby="privacidad-rankings" className="flex flex-col gap-4">
      <h2 id="privacidad-rankings" className="etiqueta">{T.privacidad.titulo}</h2>
      <CampoApodo privacidad={privacidad} onGuardado={setPrivacidad} />
      {interruptores.map(({ campo, titulo, nota }) => (
        <div key={campo} className="flex items-start justify-between gap-3 text-sm">
          <div className="flex flex-col gap-0.5">
            <label id={`privacidad-${campo}`} htmlFor={`interruptor-${campo}`} className="font-bold">{titulo}</label>
            <p className="text-tinta-2">{nota}</p>
          </div>
          <Switch.Root id={`interruptor-${campo}`} aria-labelledby={`privacidad-${campo}`} checked={privacidad[campo]}
            onCheckedChange={(v) => void cambiar(campo, v)} className={interruptor}>
            <Switch.Thumb className={bolita} />
          </Switch.Root>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-baja">{T.privacidad.error}</p>}
      <Link to="/legal/privacidad#apodos" className="self-start text-sm font-bold underline underline-offset-2">{T.legal.apodos}</Link>
    </section>
  );
}
