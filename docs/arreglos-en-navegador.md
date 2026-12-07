# Arreglos de la prueba en el navegador (2026-12-07)

Los siete arreglos de «Antes de publicar» del [informe de la prueba en el navegador](simulacion-en-navegador.md): **1a, 2,
3, 4, 5, 6 y 7**. Rama `worktree-arreglos-navegador`, desde main 9830ed9, en una copia aparte (la carpeta principal se
quedó en main por la subida nocturna). Sin migraciones y sin tocar la API: todo es de la app. Plan:
[docs/superpowers/plans/2026-12-07-arreglos-navegador.md](superpowers/plans/2026-12-07-arreglos-navegador.md).

## En pocas palabras

- **1a. El spread, antes de decidir.** La tarjeta del setup dice ahora «Spread ≈ −21 € (1,5 R) al cerrar», en ámbar y con
  un triángulo de aviso si pasa de medio stop. Al ver el resultado (y en el repaso) pasa a la cifra exacta, la misma que
  «Incluye el spread».
- **2. El resumen de Entrenar** pone la R total como cifra grande y los euros debajo: «Con 1 lote en cada uno: −193 €».
- **3. La revisión del examen** dice cuánto sacó el azar («El azar, en los mismos setups: −0,11 R por operación») y los
  puntos del repaso llevan «pts».
- **4. El resultado del reto diario** ya no pinta como tuyo lo que no jugaste: «0,00 R» y debajo «Te has perdido +0,97 R» o
  «Te has librado de −2,37 R»; la barra dice «Entró el 100 %».
- **5. En el portátil**, el gráfico grande acaba encima de la barra de decisión (a 1280×800: antes tapaba 115 px; ahora
  acaba en la altura 693 y la barra empieza en la 711). En el móvil no cambia nada.
- **6. Entrenar se abre siempre en Entrenamiento.** «Haz un examen» llega con Examen elegido una sola vez; el modo ya no
  se guarda en la cuenta (una escritura menos por cambio).
- **7. «Elige un apodo»** abre la ventanita del apodo ahí mismo (Competir, Inicio, Duelos, Rankings, el torneo bloqueado
  y Perfil), en vez de llevar a lo alto de Ajustes. Al guardarlo, las tarjetas de la pantalla que lo pedían se ponen al día.

Pruebas, al final: núcleo 308, API 551 y app 764 (eran 723), todas bien; e2e: 170 bien, 13 omitidas (las de solo móvil o
solo portátil) y 1 que falló una vez por tiempos con la máquina cargada («recargar a mitad de sesión»: sola pasa 5 de 5;
no la toca esta rama).

## Antes y después

Capturas en el móvil (393×852) y en el portátil (1280×800), con el mismo guion
(`app/e2e/capturas-arreglos.spec.ts`), antes y después de los arreglos. Están todas en
[capturas/arreglos-2026-12-07](capturas/arreglos-2026-12-07).

### 1a. El spread en la tarjeta (y 5, el gráfico y la barra)

Primer setup del reto diario #57: un EUR/CHF con 1,3 pips de stop y 2 de spread.

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-2026-12-07/antes/01-tarjeta-spread-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/01-tarjeta-spread-movil.jpg) |
| Portátil | ![](capturas/arreglos-2026-12-07/antes/01-tarjeta-spread-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/01-tarjeta-spread-portatil.jpg) |

### 2. El resumen de Entrenar

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-2026-12-07/antes/02-resumen-entrenar-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/02-resumen-entrenar-movil.jpg) |
| Portátil | ![](capturas/arreglos-2026-12-07/antes/02-resumen-entrenar-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/02-resumen-entrenar-portatil.jpg) |

### 3. La revisión del examen: el azar y los «pts»

| | Antes | Después |
|---|---|---|
| Móvil, tus números | ![](capturas/arreglos-2026-12-07/antes/03a-revision-examen-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/03a-revision-examen-movil.jpg) |
| Portátil, el repaso | ![](capturas/arreglos-2026-12-07/antes/03b-revision-examen-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/03b-revision-examen-portatil.jpg) |

### 4. El resultado del reto diario

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-2026-12-07/antes/04-reto-diario-resultado-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/04-reto-diario-resultado-movil.jpg) |
| Portátil | ![](capturas/arreglos-2026-12-07/antes/04-reto-diario-resultado-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/04-reto-diario-resultado-portatil.jpg) |

### 5. El gráfico frente a la barra de decisión

Primer setup de Entrenar, sin bajar la página. En el móvil ya cabía.

| | Antes | Después |
|---|---|---|
| Portátil | ![](capturas/arreglos-2026-12-07/antes/05-grafico-barra-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/05-grafico-barra-portatil.jpg) |
| Móvil | ![](capturas/arreglos-2026-12-07/antes/05-grafico-barra-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/05-grafico-barra-movil.jpg) |

### 6. Entrenar, después de «Haz un examen»

Se entra por «Haz un examen» (6a, en Examen: así debe ser) y se vuelve a Entrenar desde Inicio (6b).

| | Antes | Después |
|---|---|---|
| Móvil, al volver (6b) | ![](capturas/arreglos-2026-12-07/antes/06b-entrenar-tras-examen-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/06b-entrenar-tras-examen-movil.jpg) |
| Portátil, al volver (6b) | ![](capturas/arreglos-2026-12-07/antes/06b-entrenar-tras-examen-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/06b-entrenar-tras-examen-portatil.jpg) |

### 7. «Elige un apodo para jugar el torneo»

Qué sale al tocarlo en Competir (7b). La tarjeta de antes de tocarlo, en las 7a.

| | Antes | Después |
|---|---|---|
| Móvil | ![](capturas/arreglos-2026-12-07/antes/07b-apodo-torneo-movil.jpg) | ![](capturas/arreglos-2026-12-07/despues/07b-apodo-torneo-movil.jpg) |
| Portátil | ![](capturas/arreglos-2026-12-07/antes/07b-apodo-torneo-portatil.jpg) | ![](capturas/arreglos-2026-12-07/despues/07b-apodo-torneo-portatil.jpg) |

## Decisiones que he tomado por el camino

Cada una, con lo que cuesta si no te gusta.

1. **El spread de antes de decidir es una estimación («≈»).** El stop que ve la app va multiplicado por un factor secreto
   de cada setup (entre 0,8 y 1,25; auditoría del 2026-11-04, §3.2.3), así que la cifra real puede ser hasta un 25 % mayor
   o menor. Pedirle al servidor la exacta revelaría ese factor. Si no te gusta: habría que aceptar revelarlo.
2. **Tras el resultado, la cifra exacta.** En el repaso, en Entrenar y en el fondeo, una vez visto el resultado, la
   tarjeta da el spread exacto, el mismo que «Incluye el spread» (ya no se revela nada). La cifra cambia de «≈ −129 €» a
   «−116 €» al revelarse. En el fondeo, el stop y el objetivo en $ no se mueven.
3. **En Bitcoin y Ethereum**, antes de decidir, la frase de siempre («Sin contar el spread…»): su spread es un % del
   precio y la app no lo ve. En el repaso sí sale el exacto.
4. **El 7 se extiende a los enlaces hermanos**: duelos, Rankings, el torneo bloqueado y Perfil, no solo Competir e Inicio.
   En el torneo bloqueado el botón dice «Elige tu apodo». Con la cuenta oculta se queda «Ir a Ajustes» (es otra cosa).
5. **«El azar, en los mismos setups»** y no «en estos 30 setups»: en el nivel 2 la referencia es solo de los setups en
   que operaste.
6. **«0,00 R»** (con el formato de las demás filas) y no «0 R» en el reto diario; y «Entró el 100 %» y «2 jugadores» en
   dos piezas, como antes, sin el «·».
7. **«Haz un examen» vale una vez**: si vuelves atrás o recargas Entrenar, se abre en Entrenamiento.
8. **La barra solo cuenta si tapa el gráfico** (si es fija): la del riesgo del fondeo, en pantallas anchas, va al lado del
   gráfico y no le quita alto.
9. **Al quitar el modo de las preferencias**, cada cuenta que ya existía manda sus preferencias una vez más la primera
   vez que abre la app.

## Lo que queda para más adelante

Lo vieron los revisores y no hace falta antes de publicar (detalle en la rama, en el historial de cada tarea):

- Accesibilidad de la ventanita del apodo: al guardar, el foco cae al fondo de la página y no se anuncia «Apodo
  guardado»; cuando la ventanita carga la privacidad, el foco empieza en «Ahora no» en vez de en el campo.
- En Rankings, si la red va lenta, la oferta de la primera visita puede abrirse encima de la ventanita de la fila.
- El alto del gráfico en pantallas anchas solo se vuelve a medir al cambiar de setup o de tamaño de ventana (no si los
  indicadores saltan de línea o aparece el aviso de «Sin conexión»); no medido: el fondeo entre 768 y 1023 px y el repaso
  en portátiles bajos.
- La prueba e2e «recargar a mitad de sesión» puede fallar con la máquina muy cargada (recarga antes de que se guarde el
  paso al siguiente setup): convendría que esperara a ese guardado.
- Detalles de pruebas que faltan y pequeños redondeos que casi nunca se ven (un «0,00 R» con R diminuta, por ejemplo).

## Cómo repetir las capturas

1. `npm run build:local -w @app/app` y el servidor local en marcha (`npm run dev:local -w @app/api`).
2. Desde `app/`: `$env:CAPTURAS_FASE="despues"; npx playwright test -c playwright.capturas-arreglos.config.ts` (o
   `antes`). Tarda poco más de un minuto. El reto diario cambia cada día: la escena 1 enseña el de ese día.
3. Desde una copia aparte, las pruebas que siembran el torneo (`sembrar-competir`) escriben en la base local de esa copia:
   para usar la de la carpeta principal, `api/.wrangler/state` de la copia tiene que ser un enlace (junction) a la de la
   principal, y hay que quitar el enlace (`cmd /c rmdir`) antes de borrar la copia.
