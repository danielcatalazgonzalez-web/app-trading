import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAvisar } from "../componentes/Avisos";
import { Boton } from "../componentes/Boton";
import { marcarBienvenidaVista } from "../cuenta/bienvenida";
import { useCuenta } from "../cuenta/Cuenta";
import { registroCompletado } from "../cookies/scripts";
import { T } from "../textos";

/**
 * Destino del enlace por email (Firebase). Completa el registro y vuelve a Inicio. Si el enlace se abre en otro
 * dispositivo, Firebase pide el email otra vez (protección estándar).
 */
export function AccesoEmail() {
  const { completarEnlace } = useCuenta();
  const avisar = useAvisar();
  const navegar = useNavigate();
  const [fase, setFase] = useState<"completando" | "pide_email" | "error">("completando");
  const [email, setEmail] = useState("");
  const empezado = useRef(false);

  async function completar(conEmail: string | null) {
    setFase("completando");
    try {
      const fin = await completarEnlace(window.location.href, conEmail);
      marcarBienvenidaVista();
      if (fin !== "entrada") registroCompletado();   // a los píxeles, si se aceptaron (spec del hito 11, §6.1)
      avisar(fin === "entrada" ? T.registro.entrada : T.registro.creada, "exito");
      navegar("/", { replace: true });
    } catch (e) {
      setFase(conEmail === null && /sin email/.test(String(e)) ? "pide_email" : "error");
    }
  }

  useEffect(() => {
    if (empezado.current) return;   // en desarrollo React monta dos veces: el enlace solo vale una
    empezado.current = true;
    void completar(null);
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (email.includes("@")) void completar(email.trim());
  }

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 py-10">
      <h1 className="font-titular text-4xl">{T.accesoEmail.titulo}</h1>
      {fase === "pide_email" && (
        <form onSubmit={enviar} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {T.accesoEmail.pideEmail}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-linea bg-papel px-3 py-2" />
          </label>
          <Boton type="submit" variante="principal">{T.accesoEmail.continuar}</Boton>
        </form>
      )}
      {fase === "error" && (
        <>
          <p role="alert" className="text-sm text-baja">{T.accesoEmail.error}</p>
          <Link to="/perfil" className="font-bold underline">{T.perfil.titulo}</Link>
        </>
      )}
    </section>
  );
}
