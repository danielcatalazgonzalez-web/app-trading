import { useEffect, useState } from "react";

/**
 * Una cifra que cuenta desde 0 hasta su valor (700 ms, rápido al principio y posándose al final). Los lectores de
 * pantalla leen solo el valor final, no cada paso.
 */
export function CifraAnimada({ valor, formatear, animar }: { valor: number; formatear: (v: number) => string; animar: boolean }) {
  const [actual, setActual] = useState(animar ? 0 : valor);
  useEffect(() => {
    if (!animar) {
      setActual(valor);
      return;
    }
    const inicio = performance.now();
    let marco = 0;
    const paso = (ahora: number) => {
      const t = Math.min(1, (ahora - inicio) / 700);
      setActual(valor * (1 - (1 - t) ** 4));
      if (t < 1) marco = requestAnimationFrame(paso);
    };
    marco = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(marco);
  }, [valor, animar]);
  if (!animar) return <>{formatear(valor)}</>;
  return (
    <>
      <span aria-hidden="true">{formatear(actual)}</span>
      <span className="sr-only">{formatear(valor)}</span>
    </>
  );
}
