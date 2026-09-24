/** Todas las frases de la app (preparadas para traducir; en la fase 1 solo hay español). */
export const T = {
  marca: { antes: "¿Le ganas al ", azar: "azar", despues: "?", nombre: "¿Le ganas al azar?" },
  comun: {
    reintentar: "Reintentar",
    listo: "Listo",
    volverInicio: "Volver al inicio",
    ajustes: "Ajustes",
    legal: "Legal",
    inicio: "Inicio",
  },
  inicio: {
    subtitulo: "Tu ojo contra el azar: setups reales, a ciegas, y una medida honesta de si tu criterio aporta algo.",
    entrenar: "Entrenar",
    continuar: (hechos: number, total: number) => `Continuar sesión (${hechos} / ${total})`,
  },
  descargo: "Formación con datos históricos. No es asesoramiento financiero. Los resultados simulados no garantizan resultados reales.",
  noEncontrado: { titulo: "Aquí no hay nada", texto: "La página que buscas no existe o ha cambiado de sitio." },
  legal: {
    titulo: "Legal",
    descargo: "Descargo",
    graficos: "Gráficos",
    atribucion: "Los gráficos usan TradingView Lightweight Charts™ (licencia Apache 2.0), © TradingView, Inc.",
    enlaceTradingView: "Visitar tradingview.com",
    fuentes: "Fuentes y librerías",
    detalleFuentes: "Unbounded, Archivo y JetBrains Mono: SIL Open Font License 1.1. React, React Router, Radix, Motion, Tailwind CSS, idb-keyval y Lucide: licencias MIT o ISC. Firebase y Lightweight Charts: Apache 2.0. Algunos detalles visuales están adaptados de Kokonut UI (MIT).",
    completo: "Los textos legales completos (aviso legal, privacidad y cookies) estarán aquí antes de abrir la app al público.",
  },
  cuenta: {
    preparando: "Preparando tu cuenta…",
    sinConexion: "No hay conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.",
    accesoCaido: "El servicio de acceso no responde. Inténtalo en un momento.",
    turnstile: "No hemos podido comprobar que no eres un robot. Inténtalo de nuevo.",
    error: "No se ha podido preparar tu cuenta. Inténtalo de nuevo.",
  },
} as const;
