import { useEffect, useState } from "react";

/**
 * Una cifra que cuenta desde 0 hasta su valor (700 ms, rápido al principio y posándose al final). Mientras cuenta, los
 * lectores de pantalla leen solo el valor final; al acabar queda una sola cifra, como cualquier otro texto.
 */
export function CifraAnimada({ valor, formatear, animar }: { valor: number; formatear: (v: number) => string; animar: boolean }) {
  const [actual, setActual] = useState<number | null>(animar ? 0 : null);   // null: ya no cuenta
  useEffect(() => {
    if (!animar) {
      setActual(null);
      return;
    }
    const inicio = performance.now();
    let marco = 0;
    const paso = (ahora: number) => {
      const t = Math.min(1, (ahora - inicio) / 700);
      setActual(t < 1 ? valor * (1 - (1 - t) ** 4) : null);
      if (t < 1) marco = requestAnimationFrame(paso);
    };
    marco = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(marco);
  }, [valor, animar]);
  if (actual === null) return <>{formatear(valor)}</>;
  return (
    <>
      <span aria-hidden="true">{formatear(actual)}</span>
      <span className="sr-only">{formatear(valor)}</span>
    </>
  );
}
