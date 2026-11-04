/**
 * Los textos legales como plantilla (spec del hito 11, §8.3). Cada `{clave}` es un hueco de `huecos.ts`. Las cifras de
 * las reglas salen de las constantes del núcleo, así que no se quedan atrás si cambian. Fuentes: la app real y los
 * diseños de los hitos 6, 8 y 9 y de «rankings solo del examen»; donde no coincidían, manda el código.
 * `cuando`: la sección solo sale con píxeles configurados («conPixeles») o sin ellos («sinPixeles»).
 */
import {
  CALIBRACION, CAPITAL_TORNEO, DIAS_CAMBIO_APODO, DIAS_MINIMOS_TORNEO, DIAS_RETENCION_APODO, HORAS_DUELO, LEYENDAS, MAX_DUELOS_ABIERTOS,
  MIN_DECISIONES_ACIERTOS, PUESTOS_MEDALLA, SETUPS_DUELO, SETUPS_MINIMOS_TORNEO, SETUPS_SEMANAL,
} from "@app/nucleo";

export type IdPaginaLegal = "aviso-legal" | "privacidad" | "cookies" | "condiciones" | "competiciones";

export interface SeccionLegal {
  id: string;
  titulo: string;
  parrafos: string[];
  lista?: string[];
  cuando?: "conPixeles" | "sinPixeles";
}

export interface PaginaLegal {
  id: IdPaginaLegal;
  titulo: string;
  resumen: string;
  secciones: SeccionLegal[];
}

const DIAS_INVITADO = 90;     // api/src/limpieza.ts
const DIAS_EVENTOS = 30;      // api/src/metricas.ts
const MAX_INVITADO = 20;      // app/src/cuenta/invitado.ts
const TAMANO_EXAMEN = 30;     // app/src/sesion/motor.ts
const capital = new Intl.NumberFormat("es-ES").format(CAPITAL_TORNEO);
const limiteTotal = new Intl.NumberFormat("es-ES").format(CAPITAL_TORNEO * 0.9);

const avisoLegal: PaginaLegal = {
  id: "aviso-legal",
  titulo: "Aviso legal",
  resumen: "Quién está detrás de la app y en qué condiciones se ofrece.",
  secciones: [
    {
      id: "titular", titulo: "Quién la ofrece",
      parrafos: ["Esta información cumple el artículo 10 de la Ley 34/2002, de servicios de la sociedad de la información (LSSI)."],
      lista: ["Titular: {titular}", "NIF: {nif}", "Domicilio: {domicilio}", "Email de contacto: {email}", "Nombre de la app: {nombreApp}", "Dominio: {dominio}"],
    },
    {
      id: "para-que", titulo: "Para qué sirve",
      parrafos: [
        "{nombreApp} es una app de formación. Enseña gráficos reales del pasado, cortados antes de un movimiento, y te pide que decidas qué harías. Después te enseña qué pasó.",
        "Todo se juega con datos históricos y con dinero simulado. Nada de lo que ves es una recomendación de inversión ni asesoramiento financiero, y los resultados simulados no garantizan resultados reales.",
      ],
    },
    {
      id: "propiedad", titulo: "Propiedad intelectual",
      parrafos: [
        "El diseño, los textos, la selección de setups y el código de la app son de {titular}. No puedes copiarlos ni reutilizarlos sin permiso.",
        "Los gráficos usan TradingView Lightweight Charts™ (licencia Apache 2.0), © TradingView, Inc. Las fuentes y librerías de terceros tienen sus propias licencias, que se listan en la página Legal.",
      ],
    },
    {
      id: "ley", titulo: "Ley aplicable",
      parrafos: ["Estas condiciones se rigen por la ley española."],
    },
  ],
};

const privacidad: PaginaLegal = {
  id: "privacidad",
  titulo: "Privacidad",
  resumen: "Qué datos guarda la app, para qué, durante cuánto tiempo y cómo ejercer tus derechos.",
  secciones: [
    {
      id: "responsable", titulo: "Quién es el responsable",
      parrafos: ["El responsable de tus datos es {titular}, con NIF {nif} y domicilio en {domicilio}. Para cualquier cosa sobre tus datos, escribe a {email}."],
    },
    {
      id: "datos", titulo: "Qué datos guardamos",
      parrafos: ["Solo lo necesario para que la app funcione y para saber si se usa:"],
      lista: [
        "El identificador de tu cuenta, que crea el servicio de acceso al abrir la app por primera vez.",
        "Tu email, solo si te registras. Lo guarda Google Firebase, el servicio de acceso; nuestra base de datos no lo tiene.",
        "Tu apodo, si eliges uno, y tus preferencias (tema, colores, gráficos, zona horaria).",
        "Tu actividad en la app: sesiones, respuestas, retos de fondeo, retos diarios, exámenes, puntuación, rango, medallas y duelos.",
        "Tu suscripción a los avisos del móvil, si los activas: la dirección que da el navegador para mandarlos, tu zona horaria y las horas que elijas.",
        `Eventos de uso: cuándo abres la app, si haces tu primer ejercicio, si completas el reto diario y si te registras. Se guardan ${DIAS_EVENTOS} días con tu cuenta; después solo quedan como cifras totales de cada día, sin nombre.`,
        "La fecha en que confirmas tener 18 años o más.",
      ],
    },
    {
      id: "ip", titulo: "Lo que no guardamos",
      parrafos: [
        "Tu dirección IP no se guarda en nuestra base de datos. Cloudflare la usa al momento para la comprobación contra robots (Turnstile) y para limitar el número de peticiones.",
        "Si el servidor rechaza una petición (por ejemplo, porque pasa del límite), el registro técnico de las peticiones rechazadas apunta la IP para detectar ataques. Ese registro se borra solo al cabo de unos días.",
      ],
    },
    {
      id: "para-que", titulo: "Para qué y con qué base legal",
      parrafos: [],
      lista: [
        "Darte el servicio (tu cuenta, tu progreso, los rankings y las competiciones): la ejecución de las condiciones de uso que aceptas al usar la app.",
        "La seguridad y los límites contra robots: nuestro interés legítimo en que la app funcione y sea justa.",
        "La medición propia (cuánta gente vuelve, por ejemplo): nuestro interés legítimo en saber si la app es útil. Solo se usan cifras totales.",
        "Los píxeles de Meta y TikTok: tu consentimiento, que puedes retirar cuando quieras.",
        "Los avisos del móvil: el permiso que das en el navegador, que puedes quitar en Ajustes o en el propio navegador.",
      ],
    },
    {
      id: "apodos", titulo: "Apodos públicos y clasificaciones",
      parrafos: [
        "Si eliges un apodo, los demás ven en los rankings y competiciones tu apodo, tu rango y tus medallas. Si además tienes la cuenta pública, tu perfil enseña tu gráfica de puntuación, tus aciertos del mes, tus retos de fondeo y tu reto diario. Nadie ve nunca tu email ni tus sesiones.",
        "Con «Ocultarme de los rankings» desapareces de las listas, también de las ya cerradas. Las medallas que ganaste se quedan, y en el torneo semanal tu puesto queda vacío.",
        "Si borras tu cuenta, en las clasificaciones ya cerradas tu fila pasa a llamarse «Cuenta borrada». Tu apodo queda reservado " + DIAS_RETENCION_APODO + " días sin dueño y después lo puede usar otra persona.",
        `El apodo se puede cambiar una vez cada ${DIAS_CAMBIO_APODO} días.`,
      ],
    },
    {
      id: "plazos", titulo: "Cuánto tiempo los guardamos",
      lista: [
        "Tu cuenta, hasta que la borras.",
        `Una cuenta de invitado, hasta ${DIAS_INVITADO} días sin actividad; entonces se borra sola con todo lo suyo. Desde la app no se puede borrar antes (empezaría otra con ${MAX_INVITADO} setups de prueba), pero puedes pedirlo escribiendo a {email}.`,
        `Los eventos de uso con tu cuenta, ${DIAS_EVENTOS} días.`,
        "Las copias de seguridad, 30 días.",
      ],
      parrafos: [],
    },
    {
      id: "terceros", titulo: "Quién más trata tus datos",
      parrafos: ["Estos proveedores tratan datos por cuenta nuestra o, en el caso de los píxeles, con tu permiso:"],
      lista: [
        "Cloudflare: el alojamiento de la app, la base de datos ({ubicacionDatos}), la comprobación contra robots (Turnstile) y la analítica de visitas (Web Analytics, sin cookies).",
        "Google Firebase: el acceso a tu cuenta.",
        "El servicio de avisos de tu navegador (de Google, Apple, Mozilla y Microsoft, según cuál uses): entrega los avisos del móvil si los activas. Solo recibe el aviso cifrado y la dirección que te asignó.",
        "Meta y TikTok: sus píxeles, solo si los aceptas en el aviso de cookies.",
        "Sentry: los informes de errores de la app, cuando se activen.",
      ],
    },
    {
      id: "transferencias", titulo: "Datos fuera de la Unión Europea",
      parrafos: ["{transferencias}"],
    },
    {
      id: "derechos", titulo: "Tus derechos",
      parrafos: [
        "Puedes pedir el acceso a tus datos, corregirlos, borrarlos, oponerte a un tratamiento, limitarlo o llevártelos a otro servicio (portabilidad).",
        "Para borrarlo todo no hace falta pedir nada: «Borrar mi cuenta», en Perfil, lo borra al momento. Para lo demás, escribe a {email}. Si crees que no hemos tratado bien tus datos, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).",
      ],
    },
    {
      id: "edad", titulo: "Solo para mayores de edad",
      parrafos: ["La app es solo para mayores de 18 años. Al registrarte confirmas que los tienes."],
    },
  ],
};

const cookies: PaginaLegal = {
  id: "cookies",
  titulo: "Cookies",
  resumen: "Qué guarda la app en tu navegador y cómo cambiar tu elección.",
  secciones: [
    {
      id: "tecnicas", titulo: "Lo que se guarda sin pedirte permiso",
      parrafos: ["La app guarda en tu navegador lo que necesita para funcionar. La ley no pide permiso para esto (artículo 22.2 de la LSSI):"],
      lista: [
        "La sesión de tu cuenta (Google Firebase, en el almacenamiento del navegador).",
        "Tus preferencias, si ya viste la bienvenida, la cuenta que tienes preparada y tu elección sobre las cookies.",
        "Una copia de la app para que abra rápido y sin conexión (service worker).",
        "La comprobación contra robots de Cloudflare (Turnstile).",
      ],
    },
    {
      id: "analitica", titulo: "Analítica de visitas",
      parrafos: ["Contamos las visitas con Cloudflare Web Analytics. No usa cookies ni guarda nada en tu navegador, y no te sigue entre webs."],
    },
    {
      id: "sin-pixeles", titulo: "Cookies que necesitan tu permiso", cuando: "sinPixeles",
      parrafos: ["Ahora mismo la app no usa ninguna cookie que necesite tu permiso, así que no te lo pedimos."],
    },
    {
      id: "pixeles", titulo: "Cookies que necesitan tu permiso", cuando: "conPixeles",
      parrafos: [
        "Los píxeles de Meta y TikTok nos dicen si alguien llegó desde un anuncio y si después creó su cuenta. Solo se cargan si los aceptas en el aviso. No les mandamos tu email ni ningún dato de tu cuenta.",
        "{cookiesTerceros}",
      ],
    },
    {
      id: "cambiar", titulo: "Cómo cambiar tu elección", cuando: "conPixeles",
      parrafos: [
        "Puedes cambiarla cuando quieras desde aquí o desde Ajustes. Si las rechazas después de aceptarlas, la app borra las cookies de los píxeles que puede borrar y se recarga.",
        "Te volveremos a preguntar si cambia la lista de píxeles o al cabo de 12 meses.",
      ],
    },
  ],
};

const condiciones: PaginaLegal = {
  id: "condiciones",
  titulo: "Condiciones de uso",
  resumen: "Las reglas para usar la app.",
  secciones: [
    {
      id: "formacion", titulo: "Es formación",
      parrafos: [
        "{nombreApp} sirve para practicar con datos históricos. No es asesoramiento financiero ni una recomendación de inversión. Los resultados simulados no garantizan resultados reales, y operar en los mercados de verdad puede hacerte perder dinero.",
      ],
    },
    {
      id: "edad", titulo: "Quién puede usarla",
      parrafos: ["Solo los mayores de 18 años."],
    },
    {
      id: "cuentas", titulo: "Invitado y cuenta",
      parrafos: [
        `Como invitado puedes probar la app con ${MAX_INVITADO} setups del nivel 1 y los filtros básicos, jugar el reto diario y aceptar un duelo. Para los rankings y las demás competiciones hace falta una cuenta.`,
        "Con una cuenta gratis tienes todos los setups, filtros y niveles, el examen, los rankings y las competiciones, y tu progreso en todos tus dispositivos.",
      ],
    },
    {
      id: "uso", titulo: "Uso aceptable",
      parrafos: ["Para que los rankings y las competiciones sean justos, no puedes:"],
      lista: [
        "usar robots, programas o cualquier automatismo para jugar;",
        "copiar o difundir los resultados de un setup para que otros los vean antes de jugarlo;",
        "tener varias cuentas para competir o para mejorar tus resultados;",
        "elegir un apodo ofensivo o que se haga pasar por otra persona o por la app.",
      ],
    },
    {
      id: "revision", titulo: "Revisión de cuentas",
      parrafos: ["Podemos revisar las cuentas con señales raras. Si una incumple estas condiciones, podemos sacarla de los rankings y las competiciones, quitarle sus puestos y medallas o cerrarla."],
    },
    {
      id: "propiedad", titulo: "Los setups y los contenidos",
      parrafos: ["Los setups, su selección, los textos y el diseño de la app son de {titular}. Los datos de mercado son históricos y se usan solo para la formación."],
    },
    {
      id: "disponibilidad", titulo: "Disponibilidad y responsabilidad",
      parrafos: [
        "Intentamos que la app funcione siempre, pero no podemos garantizarlo: puede haber cortes, errores o cambios.",
        "No respondemos de las decisiones que tomes en los mercados reales por lo que hayas visto o practicado aquí. Nada de esto limita los derechos que te da la ley como consumidor.",
      ],
    },
    {
      id: "cambios", titulo: "Cambios en estas condiciones",
      parrafos: ["Podemos cambiar estas condiciones. Si el cambio es importante, te avisaremos en la app antes de que se aplique."],
    },
    {
      id: "baja", titulo: "Darte de baja",
      parrafos: [`Puedes dejar de usar la app cuando quieras. «Borrar mi cuenta», en Perfil, lo borra todo al momento. Una cuenta de invitado se borra sola tras ${DIAS_INVITADO} días sin actividad, o antes si lo pides en {email}.`],
    },
    {
      id: "ley", titulo: "Ley y tribunales",
      parrafos: ["Estas condiciones se rigen por la ley española. Para cualquier conflicto, los tribunales competentes son {tribunal}."],
    },
  ],
};

const competiciones: PaginaLegal = {
  id: "competiciones",
  titulo: "Bases de las competiciones",
  resumen: "Cómo funcionan los rangos, los rankings, el torneo semanal, el Competitivo, los duelos y las medallas.",
  secciones: [
    {
      id: "organiza", titulo: "Quién organiza",
      parrafos: ["Las competiciones las organiza {titular}, con NIF {nif}."],
    },
    {
      id: "gratis", titulo: "Gratis y sin premios",
      parrafos: ["Participar es gratis. No hay premios ni pagos de ningún tipo: solo medallas, rangos y puestos en las clasificaciones."],
    },
    {
      id: "quien", titulo: "Quién puede participar",
      parrafos: [
        "Hace falta una cuenta registrada. Para salir en los rankings y jugar el torneo semanal también hace falta un apodo y no haberte ocultado de los rankings. Para retar a alguien a un duelo basta con la cuenta y el apodo; el rival puede ser un invitado.",
      ],
    },
    {
      id: "rango", titulo: "Temporadas y rango",
      parrafos: [
        "Cada temporada dura 2 meses (enero y febrero, marzo y abril, y así), en hora UTC.",
        `Tu puntuación sube o baja con el examen (${TAMANO_EXAMEN} setups difíciles de nivel 2) y con el torneo semanal. Entrenar, el reto diario, el fondeo y los duelos no cuentan. Los primeros ${CALIBRACION} setups sirven para calibrarte.`,
        "Al empezar una temporada, tu puntuación recorre la mitad del camino hasta 1.500. Al cerrarla te quedas una insignia con el rango más alto que alcanzaste.",
      ],
    },
    {
      id: "rankings", titulo: "Rankings",
      lista: [
        `Puntuación: de la temporada. Sales si terminaste la calibración y jugaste en los últimos 30 días. Los ${LEYENDAS} primeros que sean al menos Experto son Leyenda.`,
        `% de aciertos: del mes, con lo que aciertas en el examen y el torneo. Hacen falta ${MIN_DECISIONES_ACIERTOS} decisiones en el mes. Al azar se acierta un 33 %.`,
        "Competitivo: el ranking del reto de fondeo Competitivo (más abajo).",
      ],
      parrafos: [],
    },
    {
      id: "semanal", titulo: "Torneo semanal",
      parrafos: [
        `Cada semana, de lunes a las 00:00 a domingo a las 23:59 (UTC), los mismos ${SETUPS_SEMANAL} setups de nivel 2 para todos, en el mismo orden. Hay un solo intento.`,
        "Te inscribes al contestar el primero. Lo que no contestes antes del cierre cuenta como fallado. Nadie ve ningún resultado hasta que cierra la semana.",
        "Gana quien suma más R con sus decisiones. Si hay empate, va delante quien contestó antes su último setup. El torneo también cuenta para tu rango.",
      ],
    },
    {
      id: "competitivo", titulo: "Competitivo",
      parrafos: [
        `Un reto de fondeo por temporada con una cuenta simulada de ${capital} $ y setups difíciles al azar de todos los activos. La cuenta se cierra si pierdes un 5 % en un día o si baja a ${limiteTotal} $.`,
        "El ranking se ordena por puntos: la rentabilidad menos la mitad de la peor caída, los dos en %. Si hay empate, va delante quien llegó antes.",
        `Para clasificarte al cerrar la temporada tienes que haber jugado al menos ${SETUPS_MINIMOS_TORNEO} setups en al menos ${DIAS_MINIMOS_TORNEO} días distintos.`,
      ],
    },
    {
      id: "duelos", titulo: "Duelos",
      parrafos: [
        `Retas a alguien con un enlace a ${SETUPS_DUELO} setups de nivel 2. El duelo dura ${HORAS_DUELO} horas desde que lo creas, y puedes tener como mucho ${MAX_DUELOS_ABIERTOS} abiertos.`,
        "Gana quien suma más R; puede haber empate. Un setup que uno de los dos ya había visto no cuenta para ninguno. Los duelos no cuentan para el rango.",
      ],
    },
    {
      id: "medallas", titulo: "Medallas",
      lista: [
        `Torneo semanal: oro, plata y bronce para los ${PUESTOS_MEDALLA} primeros, cada uno solo si le ganó al azar.`,
        `Competitivo: oro, plata y bronce para los ${PUESTOS_MEDALLA} primeros clasificados de la temporada, cada uno solo con puntos positivos.`,
        "Se fijan al cerrar y no cambian después.",
      ],
      parrafos: [],
    },
    {
      id: "juego-limpio", titulo: "Juego limpio",
      parrafos: ["Valen las condiciones de uso: nada de robots, de varias cuentas ni de difundir resultados. Podemos revisar las cuentas con señales raras y sacarlas de las clasificaciones, con sus puestos y medallas."],
    },
    {
      id: "borradas", titulo: "Cuentas borradas",
      parrafos: ["Si alguien borra su cuenta, en las clasificaciones ya cerradas su fila pasa a llamarse «Cuenta borrada», y en los duelos su rival ve lo mismo."],
    },
    {
      id: "cambios", titulo: "Cambios en las bases",
      parrafos: ["Podemos cambiar estas bases. Los cambios no afectan a las clasificaciones ya cerradas."],
    },
  ],
};

export const PAGINAS_LEGALES: PaginaLegal[] = [avisoLegal, privacidad, cookies, condiciones, competiciones];
