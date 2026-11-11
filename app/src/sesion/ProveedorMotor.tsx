import { type ReactNode, createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { Cliente } from "../api/cliente";
import { useCliente } from "../cuenta/Cuenta";
import { crearAlmacenDispositivo } from "./almacen";
import { type EstadoMotor, MotorSesion } from "./motor";

const Contexto = createContext<{ motor: MotorSesion; estado: EstadoMotor } | null>(null);

const crearPorDefecto = (cliente: Cliente) => new MotorSesion({ cliente, almacen: crearAlmacenDispositivo() });

export function ProveedorMotor({ children, crear = crearPorDefecto }: { children: ReactNode; crear?: (cliente: Cliente) => MotorSesion }) {
  const cliente = useCliente();
  const [motor] = useState(() => crear(cliente));
  const estado = useSyncExternalStore((avisar) => motor.suscribir(avisar), () => motor.obtener());
  useEffect(() => {
    void motor.cargar();
    const alVolver = () => motor.reanudar();
    // el tope del día pasa con las horas, sin ningún aviso: al volver a la app se prueba otra vez
    const alVerse = () => {
      if (document.visibilityState === "visible" && motor.obtener().limiteDia) motor.reanudar();
    };
    window.addEventListener("online", alVolver);
    document.addEventListener("visibilitychange", alVerse);
    return () => {
      window.removeEventListener("online", alVolver);
      document.removeEventListener("visibilitychange", alVerse);
    };
  }, [motor]);
  return <Contexto.Provider value={{ motor, estado }}>{children}</Contexto.Provider>;
}

export function useMotor() {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("Falta ProveedorMotor");
  return valor;
}
