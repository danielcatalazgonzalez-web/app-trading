---
name: "¿Le ganas al azar?"
description: "Sistema de diseño «Tinta y mercado»: editorial en blanco y negro; el color solo significa mercado y rango."
colors:
  # Tema claro (valores base). Cada token tiene su pareja «-oscuro» más abajo.
  suelo: "oklch(0.982 0.003 80)"
  papel: "oklch(1 0 0)"
  hundido: "oklch(0.953 0.004 80)"
  linea: "oklch(0.905 0.005 80)"
  linea-fuerte: "oklch(0.62 0.006 80)"
  gris: "oklch(0.5 0.008 80)"
  tinta-2: "oklch(0.36 0.008 80)"
  tinta: "oklch(0.19 0.008 80)"
  acento: "oklch(0.19 0.008 80)"
  acento-suave: "oklch(0.19 0.008 80 / 0.06)"
  sobre-color: "oklch(1 0 0)"
  sube: "oklch(0.5 0.09 185)"
  sube-suave: "oklch(0.955 0.025 185)"
  baja: "oklch(0.53 0.155 36)"
  baja-suave: "oklch(0.955 0.022 36)"
  aviso: "oklch(0.5 0.1 75)"
  aviso-suave: "oklch(0.955 0.03 85)"
  velo: "oklch(0.155 0.004 80 / 0.5)"
  rango-bronce: "oklch(0.52 0.09 55)"
  rango-plata: "oklch(0.52 0.035 245)"
  rango-oro: "oklch(0.56 0.11 88)"
  rango-amatista: "oklch(0.5 0.16 305)"
  daltonico-sube: "oklch(0.48 0.14 250)"
  daltonico-sube-suave: "oklch(0.955 0.025 250)"
  daltonico-baja: "oklch(0.54 0.15 50)"
  daltonico-baja-suave: "oklch(0.955 0.03 60)"
  indicador-azul: "#5b7bb5"
  indicador-tostado: "#a07c4a"
  indicador-lavanda: "#7e5fae"
  indicador-indigo: "#263d97"
  indicador-ocre: "#b08a1e"
  indicador-rosa: "#b5548c"
  # Tema oscuro
  suelo-oscuro: "oklch(0.155 0.004 80)"
  papel-oscuro: "oklch(0.2 0.005 80)"
  hundido-oscuro: "oklch(0.245 0.006 80)"
  linea-oscuro: "oklch(0.29 0.006 80)"
  linea-fuerte-oscuro: "oklch(0.54 0.007 80)"
  gris-oscuro: "oklch(0.77 0.008 80)"
  tinta-2-oscuro: "oklch(0.88 0.006 80)"
  tinta-oscuro: "oklch(0.97 0.004 80)"
  acento-oscuro: "oklch(0.97 0.004 80)"
  acento-suave-oscuro: "oklch(0.97 0.004 80 / 0.08)"
  sobre-color-oscuro: "oklch(0.155 0.004 80)"
  sube-oscuro: "oklch(0.85 0.1 185)"
  sube-suave-oscuro: "oklch(0.26 0.035 185)"
  baja-oscuro: "oklch(0.77 0.14 36)"
  baja-suave-oscuro: "oklch(0.26 0.045 36)"
  aviso-oscuro: "oklch(0.82 0.11 85)"
  aviso-suave-oscuro: "oklch(0.27 0.04 85)"
  velo-oscuro: "oklch(0 0 0 / 0.7)"
  rango-bronce-oscuro: "oklch(0.72 0.085 55)"
  rango-plata-oscuro: "oklch(0.8 0.03 245)"
  rango-oro-oscuro: "oklch(0.84 0.125 90)"
  rango-amatista-oscuro: "oklch(0.76 0.12 305)"
  daltonico-sube-oscuro: "oklch(0.78 0.12 240)"
  daltonico-sube-suave-oscuro: "oklch(0.26 0.04 245)"
  daltonico-baja-oscuro: "oklch(0.78 0.15 62)"
  daltonico-baja-suave-oscuro: "oklch(0.27 0.045 60)"
  indicador-azul-oscuro: "#8fa9dd"
  indicador-tostado-oscuro: "#c9a877"
  indicador-lavanda-oscuro: "#b79fd8"
  indicador-indigo-oscuro: "#6b8cee"
  indicador-ocre-oscuro: "#e3c26b"
  indicador-rosa-oscuro: "#e29bc6"
typography:
  display:
    fontFamily: "Instrument Serif, Georgia, serif"
    fontSize: "clamp(3rem, 2.2rem + 3.6vw, 4.5rem)"
    fontWeight: 400
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Instrument Serif, Georgia, serif"
    fontSize: "2.25rem"
    fontWeight: 400
    lineHeight: 1
  title:
    fontFamily: "Instrument Serif, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1
  title-sm:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.25
  body-lg:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.43
  caption:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  micro:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: 1.3
  etiqueta:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.14em"
  cifra:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "tnum"
  cifra-grande:
    fontFamily: "Archivo Variable, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
rounded:
  lg: "0.5rem"
  xl: "0.75rem"
  2xl: "1rem"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "10": "40px"
components:
  boton-principal:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.suelo}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
    height: "44px"
  boton-principal-hover:
    backgroundColor: "{colors.tinta-2}"
  boton-secundario:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
    height: "44px"
  boton-secundario-hover:
    backgroundColor: "{colors.hundido}"
  boton-fantasma:
    textColor: "{colors.gris}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 20px"
  boton-fantasma-hover:
    backgroundColor: "{colors.hundido}"
    textColor: "{colors.tinta}"
  decision-comprar:
    backgroundColor: "{colors.sube-suave}"
    textColor: "{colors.sube}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 8px"
  decision-vender:
    backgroundColor: "{colors.baja-suave}"
    textColor: "{colors.baja}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 8px"
  decision-no-operar:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "12px 8px"
  chip:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.full}"
    padding: "6px 12px"
  chip-activo:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.suelo}"
  segmentado:
    backgroundColor: "{colors.hundido}"
    textColor: "{colors.gris}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "4px"
  segmentado-activo:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.lg}"
  tarjeta:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.2xl}"
    padding: "20px"
  campo:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: "8px 12px"
  insignia-rango:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta-2}"
    rounded: "{rounded.full}"
    padding: "0 9px"
    height: "22px"
  insignia-leyenda:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.suelo}"
    rounded: "{rounded.full}"
  aviso-flotante:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.suelo}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "8px 16px"
  nav-enlace:
    textColor: "{colors.gris}"
    typography: "{typography.caption}"
    padding: "8px"
  nav-enlace-activo:
    textColor: "{colors.tinta}"
---

# Design System: ¿Le ganas al azar?

Este documento fija la dirección «A · Tinta», elegida el 15 de noviembre de 2026 en la fase 1a del pulido. Describe el sistema al que debe llegar la app; la fase 1b lo aplica pantalla a pantalla. Los valores de los tokens están en la cabecera de este fichero y son la única fuente: el texto explica cómo usarlos.

## Overview

**Creative North Star: "Tinta y mercado"**

Todo es tinta sobre papel. La app es un examen, y se presenta como tal: blanco, negro y grises cálidos, titulares en serif, filetes finos y cifras limpias. El color aparece solo donde hay algo que medir: el mercado (sube y baja) y el rango del jugador. Esa escasez es la que hace que un verde o un rojo se lea al instante.

El tono es sobrio, exacto y un punto retador, como la pregunta que da nombre a la app. Nada empuja a operar: las opciones de una decisión pesan lo mismo, un fallo no tiñe la pantalla de rojo y el resultado se cuenta con la misma calma si es bueno que si es malo. La densidad es media: una idea por tarjeta, mucho aire entre bloques y texto pequeño pero nítido, pensado para leerse en un móvil con una mano.

El sistema evita, a propósito, el aspecto habitual del sector: negro con neón, degradados lilas, tarjetas de cristal y pantallas enteras teñidas de verde o rojo. También evita el aspecto de terminal: no hay tipografía monoespaciada.

El movimiento es breve y se posa: las cosas entran rápido y frenan suave. Hay un único momento con protagonismo, la revelación del resultado de un setup; todo lo demás es respuesta inmediata a una pulsación.

**Key Characteristics:**
- Monocromo cálido: grafito sobre papel, en claro y en oscuro, sin negro puro ni blanco puro de fondo.
- El acento es la propia tinta. No hay color de marca.
- Color con significado: mercado y rango, nada más.
- Serif para las palabras grandes, grotesca para todo lo demás, cifras siempre tabulares.
- Superficies planas que se separan por luminosidad y filete, no por sombra.
- Píldoras para lo que se pulsa, 16 px para lo que contiene.

## Colors

Una escala de grises con un matiz cálido casi imperceptible (tono 80, croma por debajo de 0,01), más tres familias con significado: mercado, rango y aviso.

### Primary
- **Tinta** (`tinta`, `acento`): el texto principal y, a la vez, el acento. Rellena el botón principal, la opción elegida de un chip, la pestaña activa del gráfico, la barra de progreso, el anillo de foco y el borde de la tarjeta destacada. `acento` y `acento-texto` siguen existiendo como alias de `tinta` para no tocar los componentes.
- **Tinta suave** (`acento-suave`): tinta al 6 % (8 % en oscuro) para fondos de realce muy tenues.

### Secondary
- **Sube** (`sube`, `sube-suave`): verde azulado. Ganancias, velas alcistas, objetivo, «Comprar» y veredictos a favor. `sube` vale como texto y como relleno; `sube-suave` es su fondo.
- **Baja** (`baja`, `baja-suave`): rojo anaranjado. Pérdidas, velas bajistas, stop, «Vender» y veredictos en contra.
- **Sobre color** (`sobre-color`): el texto que va encima de un relleno `sube` o `baja` (las etiquetas de precio del gráfico).

El par está elegido para que también lo distinga un daltónico: el verde va hacia el azul, el rojo hacia el naranja, y sus luminosidades se separan. Con deuteranopía simulada quedan a una distancia de 12 (OKLab ×100); el par anterior se quedaba en 5.

### Tertiary
- **Rango** (`rango-bronce`, `rango-plata`, `rango-oro`, `rango-amatista`): una escala de materiales para los rangos. Principiante usa `gris`; Intermedio, bronce; Avanzado, plata; Experto, oro; Maestro, amatista. Leyenda no tiene color propio: es tinta invertida. Estos tonos solo se usan como punto o filete dentro de la insignia de rango, nunca como color de texto ni como fondo de una superficie.
- **Aviso** (`aviso`, `aviso-suave`): ámbar para lo que requiere atención sin ser un error: sin conexión, límites, resultado pendiente.

### Neutral
- **Suelo** (`suelo`): el fondo de la app.
- **Papel** (`papel`): tarjetas, barras fijas, diálogos y campos. Un escalón por encima del suelo.
- **Hundido** (`hundido`): el carril de un control segmentado, el fondo de una barra de progreso, el círculo de un icono, el estado «al pasar» de una fila y la cuadrícula del gráfico.
- **Línea** (`linea`): filetes y bordes de tarjetas y separadores. Decorativo: no necesita contraste de control.
- **Línea fuerte** (`linea-fuerte`): borde de lo que se pulsa cuando el borde es lo único que lo delimita («No operar», botón secundario sobre papel, chips punteados). Llega a 3:1 sobre papel y sobre suelo.
- **Gris** (`gris`): texto secundario, rótulos, ejes del gráfico, iconos en reposo.
- **Tinta 2** (`tinta-2`): texto de apoyo de lectura (frases bajo un título, notas) y el estado «al pasar» del botón principal.
- **Velo** (`velo`): la capa tras un diálogo. Oscurece siempre, también en el tema oscuro.

### Ajuste «Colores para daltónicos»
Los tokens `daltonico-*` son un segundo par, azul y naranja, que sustituye a `sube` y `baja` (y a sus suaves) cuando el usuario lo activa en Ajustes. Es el único par que supera una distancia de 20 con deuteranopía, protanopía y tritanopía. Se aplica con una clase `daltonico` en la raíz que redefine `--sube`, `--sube-suave`, `--baja` y `--baja-suave`, y el gráfico toma el mismo par. No es el color por defecto: un trader espera verde y rojo.

### Named Rules
**La regla del color con significado.** Solo tienen color el mercado, el rango y los avisos. Si un elemento nuevo pide color y no es ninguna de esas tres cosas, va en tinta.

**La regla del signo.** El color nunca informa solo. Una cifra que sube o baja lleva signo (+ o −); un botón o un veredicto, su palabra; una vela, su posición. Quitar el color no debe quitar información.

**La regla de la decisión neutral.** Las opciones de una decisión (Comprar, Vender, No operar; Entraría, Dudo, No entraría) tienen el mismo tamaño, el mismo tratamiento y el mismo peso. Ninguna va en relleno si las demás van en contorno.

**El contrato de contraste.** Todo par de texto y fondo cumple WCAG 2 AA (4,5:1; 3:1 para bordes de controles) y, además, APCA: Lc 90 para `tinta`, Lc 75 para `tinta-2`, Lc 60 para `gris`, `sube`, `aviso` y, en oscuro, Lc 58 para `baja`. Un token nuevo o un cambio de valor se comprueba en los dos temas antes de entrar.

### Cómo se llevan a Tailwind 4
Cada token de la cabecera es una variable CSS con su mismo nombre (`--suelo`, `--tinta-2`, `--rango-oro`…). Los valores base van en `:root`; los `-oscuro`, en `@media (prefers-color-scheme: dark) { :root:not(.claro) }` y en `:root.oscuro`, como hoy. El bloque `@theme inline` los expone a Tailwind sin repetir valores:

```css
@theme inline {
  --color-suelo: var(--suelo);            /* y así con papel, hundido, linea, linea-fuerte, gris, tinta, tinta-2 */
  --color-acento: var(--acento);          /* acento, acento-texto y acento-suave */
  --color-sube: var(--sube);              /* sube, sube-suave, baja, baja-suave, aviso, aviso-suave, sobre-color, velo */
  --color-rango-oro: var(--rango-oro);    /* bronce, plata, oro y amatista */
  --font-titular: "Instrument Serif", Georgia, serif;
  --font-texto: "Archivo Variable", system-ui, sans-serif;
  --font-cifras: "Archivo Variable", system-ui, sans-serif;
  --ease-salida: cubic-bezier(0.22, 1, 0.36, 1);
  --shadow-pulgar: var(--sombra-pulgar);
  --shadow-flotante: var(--sombra-flotante);
}
```

## Typography

**Display Font:** Instrument Serif (con Georgia, serif)
**Body Font:** Archivo Variable (con system-ui, sans-serif)
**Label/Mono Font:** ninguna aparte. Las cifras van en Archivo con cifras tabulares.

**Character:** Una serif alta y estrecha que da voz de periódico a los titulares, y una grotesca ancha y firme para leer y operar. La serif habla; la grotesca trabaja.

### Hierarchy
- **Display** (400, de 3 a 4,5 rem según el ancho, interlineado 0,95): solo el titular de Inicio y de la bienvenida. La palabra clave puede ir en cursiva y en `gris` («¿Le ganas al *azar*?»).
- **Headline** (400, 2,25 rem, interlineado 1): el título de cada pantalla («Rankings», «Tu rango») y el veredicto grande.
- **Title** (400, 1,5 rem, interlineado 1): el título de una tarjeta o de un diálogo («Reto diario», «Elige un apodo»).
- **Title pequeño** (Archivo 700, 1,125 rem): nombres que son datos y no titulares, como el activo de un setup («NZD/USD»).
- **Body grande** (400, 1,125 rem, interlineado 1,55): la entradilla bajo un display. Máximo 60 caracteres por línea.
- **Body** (400, 0,875 rem, interlineado 1,43): el texto de toda la app. Máximo 65–75 caracteres por línea.
- **Label** (700, 0,875 rem): botones, pestañas, apodos y cualquier texto que se pulsa.
- **Caption** (400, 0,75 rem) y **Micro** (400, 0,6875 rem): notas, unidades bajo una cifra, atajos de teclado.
- **Etiqueta** (600, 0,75 rem, espaciado 0,14 em, mayúsculas, en `gris`): el rótulo sobre un bloque («TU RANGO», «LOS RANGOS»). Es la utilidad `etiqueta` que ya existe.
- **Cifra** (400 o 700, 0,875 rem, tabular): importes, pips, porcentajes, puntos, posiciones y ejes del gráfico.
- **Cifra grande** (600, 2,25 rem, interlineado 1, espaciado −0,02 em, tabular): el resultado de un setup y los totales que presiden una pantalla.

### Named Rules
**La regla de la serif sin cifras.** Instrument Serif solo escribe palabras. No tiene cifras tabulares, así que cualquier número, por grande que sea, va en Archivo. Un titular puede llevar un número suelto dentro de una frase; una cifra que es el dato, no.

**La regla de las cifras quietas.** Todo número que pueda cambiar, alinearse en columna o animarse lleva `font-variant-numeric: tabular-nums` (la clase `cifras`). El número y su unidad van juntos, con espacio de no separación, y la unidad se escribe una sola vez por bloque.

**La regla de los pesos.** Archivo se usa en 400 y en 700. El 600 queda para la etiqueta, la insignia de rango y la cifra grande. Instrument Serif solo existe en 400: nunca negrita sintética.

**La regla de la mayúscula inicial.** Todo rótulo visible empieza por mayúscula y sigue en minúsculas («Swing», «Jue 22:00»). Las mayúsculas sostenidas son solo para la etiqueta.

## Layout

La app es de una columna. Las pantallas de lectura y de formulario (Entrenar, Progreso, Rankings, Perfil, Ajustes) usan la utilidad `pagina`: 42 rem de ancho máximo, centrada. Inicio, el ejercicio, los retos y el repaso usan todo el ancho hasta 72 rem. El margen lateral es de 16 px y el vertical de 24 px en todos los anchos.

El ritmo sale de la escala de 4 px: 8 px entre un título y su texto o entre elementos de una fila, 12 px entre bloques de una tarjeta, 16 px entre tarjetas, 24 px entre secciones. El relleno de una tarjeta es de 20 px (16 px en las compactas y en las hojas inferiores).

Hay dos cortes. Hasta 768 px, la navegación es una barra fija abajo; en las pantallas de juego (el ejercicio y los retos) no aparece, y su sitio lo ocupa la barra de decisión. Desde 768 px, la navegación sube a la cabecera, en línea y a la derecha, y los diálogos dejan de ser hojas inferiores para centrarse. Desde 1024 px, el reto de fondeo coloca el panel de la cuenta, de 22 rem, junto al gráfico; el resto de pantallas sigue en una columna.

Las barras fijas respetan la zona segura del teléfono (`env(safe-area-inset-bottom)`). El contenido que queda detrás de una barra fija deja ese hueco al final. El orden de capas tiene tres niveles: 30 para las barras de acción, 40 para la navegación y el velo, 50 para diálogos, paneles y avisos.

Lo que se pulsa mide al menos 44 px de alto, salvo los chips de filtro (32 px), que van siempre separados por 8 px. Cada pantalla se comprueba en móvil a 393×852 y en escritorio a 1280×900, en los dos temas.

## Elevation & Depth

El sistema es plano. La profundidad se cuenta con tres escalones de luminosidad (`suelo`, `papel`, `hundido`) y con un filete de 1 px en `linea`. En oscuro los escalones suben de luz en lugar de bajar: el papel es más claro que el suelo.

Solo flota lo que de verdad está por encima del contenido, y solo eso lleva sombra.

### Shadow Vocabulary
- **Pulgar** (`--sombra-pulgar`; claro: `0 1px 2px oklch(0.19 0.008 80 / 0.12)`; oscuro: `0 1px 2px oklch(0 0 0 / 0.5)`): la pieza que se desliza dentro del control segmentado.
- **Flotante** (`--sombra-flotante`; claro: `0 2px 6px oklch(0.19 0.008 80 / 0.06), 0 12px 32px oklch(0.19 0.008 80 / 0.12)`; oscuro: `0 12px 32px oklch(0 0 0 / 0.55)`): avisos, el aviso de versión nueva, paneles desplegables y la tarjeta fija de «Tu fila».

Los diálogos no llevan sombra: los separa el velo. La barra de decisión es la única superficie translúcida (papel al 95 % con desenfoque), porque el gráfico pasa por debajo.

### Named Rules
**La regla del plano.** Una tarjeta nunca lleva sombra. Si dos superficies no se distinguen, se cambia de escalón o se añade un filete; no se añade sombra.

**La regla de un escalón.** Una superficie se apoya en la del escalón anterior: papel sobre suelo, hundido sobre papel. No se anidan tarjetas de papel dentro de tarjetas de papel.

## Shapes

Tres radios y la píldora, cada uno con un papel fijo:

- **Píldora** (`full`): todo lo que se pulsa y dispara algo: botones, botones de decisión, chips, etiquetas de valor, insignias de rango, enlaces de navegación en escritorio.
- **16 px** (`2xl`): lo que contiene: tarjetas, listas, diálogos y hojas inferiores (solo las esquinas de arriba).
- **12 px** (`xl`): controles y superficies pequeñas: campos de texto, el carril del control segmentado, avisos, paneles desplegables, la tarjeta de resultado.
- **8 px** (`lg`): la pieza interior de un control de 12 px: el segmento activo, la pestaña activa del gráfico.

Los bordes son de 1 px. Un borde punteado en `linea-fuerte` significa «añadir» («+ Indicador», «Añadir activo»). Un filete vertical de 2 px en `tinta` a la izquierda de un párrafo marca una nota legal o una regla (el descargo); no se usa como adorno de tarjetas. Los iconos que encabezan una tarjeta van dentro de un círculo de 40 px en `hundido`.

## Components

Los componentes son contenidos y precisos: bordes finos, estados claros y respuesta inmediata. Todos comparten tres estados de base: al pasar (un escalón más de fondo o un tono más de texto), al pulsar (ceden un 4 % de tamaño) y foco de teclado (contorno de 2 px en `acento`, separado 2 px). Deshabilitado es opacidad al 50 %.

### Buttons
- **Shape:** píldora; 44 px de alto (relleno 12 × 20 px); texto Label.
- **Principal:** relleno `tinta`, texto `suelo`. Al pasar, `tinta-2`. Uno por pantalla o por tarjeta: la acción que hace avanzar.
- **Secundario:** fondo `papel`, texto `tinta`, borde de 1 px en `linea` (en `linea-fuerte` si está sobre papel). Al pasar, `hundido`.
- **Fantasma:** sin fondo, texto `gris`. Al pasar, fondo `hundido` y texto `tinta`. Para acciones de apoyo («Restablecer», «Ahora no»).
- **Enlace:** solo texto en `gris` que pasa a `tinta`, o texto `tinta` subrayado dentro de una frase.
- **Pulsación:** escala a 0,96 y vuelve en 150 ms con `--ease-salida`. Solo se animan `transform` y colores.

### Barra de decisión
La pieza central del ejercicio. Fija abajo, fondo papel al 95 % con desenfoque, filete superior en `linea`, tres botones en rejilla con 8 px de separación y 48 rem de ancho máximo.
- **Los tres botones** tienen la misma forma (píldora, 12 px de relleno vertical, texto Label). «Comprar» (o «Entraría»): fondo `sube-suave`, texto `sube`, borde `sube` al 50 %. «Vender» (o «No entraría»): fondo `baja-suave`, texto `baja`, borde `baja` al 50 %. «No operar» (o «Dudo»): fondo `papel`, texto `tinta`, borde `linea-fuerte`.
- **Al pasar:** el borde pasa al color pleno. **Al pulsar:** escala a 0,95 en 160 ms.
- **Tras decidir:** la opción elegida se queda; las otras bajan a opacidad 0,25. La barra sale hacia abajo en 200 ms.
- **En escritorio**, cada botón enseña debajo su atajo (V, N, C) en Micro.

### Chips
- **Chip de filtro:** píldora de 32 px, texto Body, fondo `papel`, borde `linea`. Activo: relleno `tinta`, texto `suelo`. Al pasar, borde `gris`.
- **Etiqueta de valor:** píldora pequeña con su botón de quitar. Fuerte (relleno `tinta`) en las filas de filtros; suave (fondo `hundido`, borde `linea`) sobre el gráfico, con un punto de 8 px por cada línea del indicador, del color con que se dibuja.
- **Chip de añadir:** borde punteado en `linea-fuerte`, texto `tinta-2`.

### Control segmentado
Carril en `hundido` con radio de 12 px y 4 px de relleno; opciones en Label y `gris`. La elegida pasa a `tinta` sobre una pieza de `papel` con radio de 8 px y sombra Pulgar, que se desliza de una opción a otra con un muelle corto (350 ms, rebote 0,2). Una opción bloqueada para invitados se ve, con su candado, y al pulsarla abre el registro.

### Cards / Containers
- **Corner Style:** 16 px.
- **Background:** `papel` sobre `suelo`.
- **Shadow Strategy:** ninguna (ver La regla del plano).
- **Border:** 1 px en `linea`.
- **Internal Padding:** 20 px; 16 px en las compactas.
- **Tarjeta pulsable:** toda la tarjeta es el enlace; al pasar, fondo `hundido`. Lleva a la izquierda su icono en círculo y, si conduce a otra pantalla, un galón a la derecha.
- **Tarjeta destacada:** borde de 1 px en `tinta`. Señala lo tuyo o lo que toca ahora: tu fila en un ranking, la acción del día. Como mucho una por pantalla; si todas destacan, ninguna destaca.
- **Listas:** una sola tarjeta con filas separadas por filetes en `linea`; filas de 44 px (relleno 12 × 16 px).

### Inputs / Fields
- **Style:** fondo `papel`, borde de 1 px en `linea-fuerte`, radio de 12 px, relleno 8 × 12 px, texto Body en `tinta`. La etiqueta va encima, en Label.
- **Focus:** el contorno de foco común (2 px en `acento`).
- **Error:** borde y mensaje en `baja`, con el mensaje bajo el campo en Caption; dice qué pasa y cómo arreglarlo.
- **Casillas y deslizador:** la casilla usa `accent-color: var(--tinta)`. El deslizador de riesgo tiene pista de 4 px (rellena en `tinta`, o en `baja` si el stop acabaría el reto) y un botón redondo de 24 px con anillo del color del fondo.

### Navigation
- **Móvil:** barra fija abajo, fondo `papel`, filete superior en `linea`, cinco enlaces con icono de 20 px sobre texto Caption. En reposo, `gris`; activo, `tinta` y en 700.
- **Escritorio:** en la cabecera, a la derecha; cada enlace es una píldora con icono de 16 px y texto Body; el activo lleva fondo `hundido`.
- **Cabecera:** la marca en Instrument Serif con «azar» en cursiva y `gris`; en pantallas interiores, una flecha de volver a su izquierda.

### Diálogos, paneles y avisos
- **Diálogo:** en móvil es una hoja inferior (esquinas superiores de 16 px, filete superior, relleno de 20 px, hasta el 90 % del alto). Desde 768 px se centra, con 26 rem de ancho. Título en Title. Detrás, el velo.
- **Confirmación breve:** tarjeta centrada de 16 px de radio y 24 rem de ancho máximo.
- **Panel desplegable:** radio de 12 px, borde `linea`, fondo `papel`, sombra Flotante.
- **Aviso:** superficie de 12 px de radio, texto Label, sombra Flotante. Tres tonos: neutro (`tinta` con texto `suelo`), éxito (`sube` con texto `sobre-color`) y aviso (`aviso-suave` con texto `aviso`). Entra con un fundido.

### Insignia de rango
Píldora de 22 px de alto, borde `linea`, texto en 600 y `tinta-2` con el nombre del rango y su división («Avanzado II»). A la izquierda, un punto de 7 px del color del rango. **Leyenda** invierte: fondo `tinta`, texto `suelo`, sin punto, y es el único texto de la app que puede llevar el brillo que recorre las letras.

### Ranking y «Tu fila»
Cada fila: posición en Cifra y `gris`, alineada a la derecha; apodo en Label; insignia de rango; puntos en Cifra 700, alineados a la derecha. En el ranking del Competitivo, el desglose va bajo el apodo en Caption y `gris`. «Tu fila» es una tarjeta destacada que se queda fija sobre la navegación con sombra Flotante. Dentro de ella puede ir una barra de progreso hacia el siguiente rango con el texto «Te faltan N puntos para…» (propuesta de la fase 1a; se confirma en la 1b).

### Barra de progreso
Pista de 4 px en `hundido`, relleno en `tinta`, extremos redondos. Sin texto dentro; la cifra va al lado («3 / 10»).

### Cifras y resultado
- **Resultado de un setup:** el importe en Cifra grande, en `sube` o `baja` con su signo; debajo, el resultado en R en Caption y `gris`. El motivo («Tocó el stop en 2 h 56 min») va a la izquierda en Body y `gris`.
- **Veredicto:** la frase en Instrument Serif (Headline; en su versión pequeña, 1,25 rem) con un punto de color delante; la explicación, debajo, en `tinta-2`.
- **Cambio de puntos:** Cifra 700 con signo; `sube`, `baja` o `gris` si es cero.
- **Cifra animada:** cuenta desde el valor anterior solo con cifras tabulares, para que el ancho no baile.

### Gráfico
El gráfico usa lightweight-charts con un tema derivado de los tokens: fondo `papel`, cuadrícula y bordes de escala `hundido`, texto de ejes `gris` en Archivo a 11 px, velas con cuerpo, borde y mecha en `sube` y `baja`, y el marco del setup en `tinta`.
- **Niveles:** líneas punteadas; objetivo en `sube`, stop en `baja`, entrada en `gris`. Sus etiquetas en el eje van en relleno del mismo color con texto `sobre-color` (la de entrada, en `hundido` con texto `tinta-2`). Dos etiquetas no se pisan: la que choca se desplaza.
- **Temporalidades:** fila de pestañas en Cifra; la activa, relleno `tinta` y texto `suelo` con radio de 8 px. La unidad («pips», «puntos») se escribe una vez, a la derecha.
- **Indicadores:** por orden, `tinta`, `gris` y los seis tonos `indicador-*` (azul, tostado, lavanda, índigo, ocre, rosa). Ninguno es verde ni rojo. El índigo sustituye al cian anterior, que se confundía con el nuevo `sube`.
- **Colores a mano:** el usuario puede seguir cambiando velas, fondo y cuadrícula en Ajustes. El ajuste «Colores para daltónicos» es un preajuste dentro de esa misma sección que cambia a la vez el gráfico y los tokens de la interfaz.

La librería y el selector de color del navegador necesitan hexadecimal. Estos son los equivalentes sRGB de los tokens que usa el gráfico; se recalculan si cambia el token.

| Token | Claro | Oscuro |
|---|---|---|
| `papel` | `#ffffff` | `#171614` |
| `hundido` | `#f1efec` | `#22201d` |
| `gris` | `#66635e` | `#b7b4af` |
| `tinta` | `#161310` | `#f6f5f2` |
| `tinta-2` | `#3f3d38` | `#d9d7d3` |
| `sobre-color` | `#ffffff` | `#0d0c0a` |
| `sube` | `#04736a` | `#7ae3d6` |
| `baja` | `#b34121` | `#fe9376` |
| `daltonico-sube` | `#0060a6` | `#69c1fc` |
| `daltonico-baja` | `#ad5004` | `#fb9f44` |

### Iconos
Lucide, con un único trazo de 1,75 en toda la app. Tamaños: 16 px junto a texto Body, 18 px en botones y cabeceras, 20 px en la navegación del móvil, 28 px en los estados vacíos. Siempre en `currentColor`. Un icono que es el único contenido de un botón lleva nombre accesible.

### Estados
- **Cargando:** bloques en `hundido` con la forma de lo que va a llegar (lista o ejercicio); nunca una rueda.
- **Vacío:** icono de 28 px en `gris`, título en Title, una frase en `tinta-2` y, si procede, un botón.
- **Error:** el mismo esquema con un botón «Reintentar». El mensaje dice qué ha pasado y qué hacer.
- **Sin conexión y pendientes:** texto en `aviso`; solo aparecen si la espera pasa de un instante, para que la pantalla no parpadee.

### Movimiento
Una sola curva, `--ease-salida` (`cubic-bezier(0.22, 1, 0.36, 1)`): entra rápido y se posa. Solo se animan `transform` y `opacity`, más los colores en los cambios de estado.

| Qué | Duración | Detalle |
|---|---|---|
| Pulsación de un botón | 150 ms | Escala a 0,96 (0,95 en la barra de decisión) |
| Cambio de estado (color, opacidad) | 160 ms | |
| Sale una barra fija | 200 ms | Baja y se desvanece |
| Pieza del control segmentado | 350 ms | Muelle, rebote 0,2 |
| Entra una barra fija | 360 ms | Sube desde abajo |
| Entra un bloque | 460 ms | Sube 14 px y aparece; los hermanos, escalonados 70 ms |
| Brillo de Leyenda | 2,5 s, lineal, en bucle | Solo en la insignia de Leyenda |

La revelación del resultado es el único momento largo: las velas del «después» se dibujan y el resultado entra al terminar. Con «reducir movimiento» activo, las entradas se quedan en un fundido de 200 ms sin desplazamiento, y la revelación obedece al ajuste «Animación del resultado» de la app.

## Do's and Don'ts

### Do:
- **Do** usar tinta para todo lo que no sea mercado, rango o aviso (La regla del color con significado).
- **Do** acompañar siempre el color con signo, palabra o icono (La regla del signo).
- **Do** dar el mismo peso a todas las opciones de una decisión (La regla de la decisión neutral).
- **Do** escribir toda cifra en Archivo con cifras tabulares, y la unidad una sola vez por bloque.
- **Do** separar superficies por escalón de luminosidad y filete de 1 px.
- **Do** usar píldora para lo que se pulsa, 16 px para lo que contiene y 12 px para controles.
- **Do** dejar como mucho una tarjeta destacada y un botón principal por pantalla o por tarjeta.
- **Do** empezar cada rótulo por mayúscula y llevar a las pantallas hermanas cualquier patrón que se cambie en una.
- **Do** comprobar cada pantalla a 393×852 y a 1280×900, en claro y en oscuro, y cada token nuevo contra El contrato de contraste.

### Don't:
- **Don't** usar negro puro (#000) ni blanco puro de fondo de la app: el suelo es `suelo`.
- **Don't** introducir un color de acento, degradados, brillos de neón ni superficies de cristal.
- **Don't** teñir una pantalla o una tarjeta entera de `sube` o `baja` según el resultado.
- **Don't** escribir cifras en Instrument Serif ni volver a una tipografía monoespaciada.
- **Don't** poner sombra a una tarjeta ni anidar papel dentro de papel.
- **Don't** usar los colores de rango como texto, como fondo de una superficie o fuera de la insignia.
- **Don't** mezclar grosores de trazo en los iconos ni añadir otra librería de iconos.
- **Don't** animar tamaños o posiciones con `width`, `height`, `top` o `left`, ni añadir un segundo momento largo además de la revelación.
- **Don't** usar una rueda de carga ni un aviso del navegador (`alert`).

## Migración desde el estado actual (fase 1b)

Lo que cambia respecto al código del 15 de noviembre de 2026. Los nombres de los tokens existentes no cambian, así que la mayoría de los componentes no se tocan.

1. **`app/src/estilos.css`**: sustituir los valores de `:root`, del bloque de `prefers-color-scheme` y de `:root.oscuro` por los de la cabecera; añadir `--linea-fuerte`, `--rango-*`, `--sombra-pulgar`, `--sombra-flotante` y la clase `daltonico`; ampliar `@theme inline`; quitar el `@import` de JetBrains Mono y pasar `--font-cifras` a Archivo.
2. **Cifras**: `TarjetaResultado` y los totales que hoy van en `font-titular` pasan a Cifra grande. El texto corriente que hoy lleva la clase `cifras` sin ser un número suelto («Reto #35 · 5 setups») deja de llevarla.
3. **Barra de decisión**: los estilos `si`, `no` y `duda` de `BarraDecision.tsx` pasan al tratamiento común (hoy «Comprar» va en relleno y «Vender» en contorno) y el radio pasa de 12 px a píldora. Lo mismo en `BarraRiesgo.tsx` si aplica.
4. **Gráfico**: `graficos/temas.ts` toma los hexadecimales de la tabla de arriba y cambia el sexto color de línea por el índigo; `Grafico.tsx` cambia la fuente a Archivo. Comprobar que las velas a mano de Ajustes siguen ganando al tema.
5. **Rangos**: la insignia con punto de color en `Insignias`, `Rankings`, `TuRango` y `PerfilPublico`.
6. **Iconos**: unificar `strokeWidth` en 1,75. Hoy hay 10 usos a 1,5, 5 a 1,75 y el resto a 2 (el valor por defecto).
7. **Bordes de control**: `linea-fuerte` en campos de texto, botón secundario sobre papel, «No operar» y chips punteados.
8. **Ajustes**: el preajuste «Colores para daltónicos» y su preferencia.
9. **Dependencias**: quitar `@fontsource-variable/jetbrains-mono`.

Decisiones que quedan para la 1b porque no se enseñaron en el moodboard: qué tarjeta de Inicio es la destacada (hoy cinco llevan borde en tinta) y si «Tu fila» lleva la barra hacia el siguiente rango.

Las pruebas que pueden moverse: las de accesibilidad con axe (contraste en los dos temas) y las capturas. Los valores se comprobaron con `tokens.mjs` (37 pares por tema, WCAG 2 y APCA), guardado fuera del repositorio junto al resto del material de la fase 1a.
