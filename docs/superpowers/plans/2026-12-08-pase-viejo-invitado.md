# Plan: una cuenta registrada no vuelve a invitada por un pase viejo (2026-12-08)

**Origen:** el primer punto de «Lo que queda para más adelante» de `docs/arreglos-9-a-15.md` (la tarea aparte del
servidor que quedó abierta tras los arreglos 9 a 15).
**Rama:** `worktree-pase-viejo-invitado`, en la copia aparte `.claude/worktrees/pase-viejo-invitado`, desde main 13243f4.
La carpeta principal se queda en main hasta el ~13 de diciembre por la subida nocturna: no se toca.
**Spec:** no hay una propia. Manda el encargo de Daniel (abajo); para el evento «registro», la spec del hito 11, §7.1
(`docs/superpowers/specs/2026-11-03-hito-11-cookies-medicion-legal-design.md`); para invitado frente a registrado, la del
hito 5, §4 (`docs/superpowers/specs/2026-09-26-hito-5-examen-progreso-cuentas-design.md`).
**Forma de trabajo:** un implementador y un revisor (el revisor hace también de revisión final: es una sola tarea), y la
batería entera de la API al final. Se pregunta a Daniel antes de fusionar en main y antes del push.

## El encargo

> En api/src/auth.ts, «autenticar» reescribe usuarios.anonimo con el pase de cada petición y apunta «registro» al pasar
> de 1 a 0: una petición con el pase anónimo viejo procesada después de las del pase nuevo vuelve la cuenta a invitada y
> cuenta el registro dos veces (y la limpieza de invitados de 90 días podría llegar a borrarla). Arréglalo para que una
> fila registrada nunca baje a invitada por un pase, con una prueba en api/test que falle hoy; comprueba que borrar la
> cuenta, cerrar sesión, la fusión del invitado y la limpieza siguen bien. Sin migraciones.

## Lo que pasa hoy (leído en el código el 2026-12-08)

- `autenticar` (`api/src/auth.ts:68-76`) lee `anonimo` de la fila y, si no coincide con el del pase, la reescribe en los
  dos sentidos; al pasar de 1 a 0 apunta «registro».
- Un pase de Firebase vale una hora. Al vincular Google o el email, la app recibe un pase nuevo (con identidades), pero
  una petición que salió con el pase anónimo (otra pestaña que aún no se ha enterado, una petición lenta o repetida)
  puede llegar después: la fila vuelve a 1 hasta la siguiente petición con el pase nuevo, que la sube otra vez.
- Consecuencias reales: (1) si esa fue la última petición de la cuenta, la fila se queda en 1 y la limpieza de invitados
  (`api/src/limpieza.ts`: `anonimo = 1`, creada hace más de 90 días y sin sesiones ni respuestas en 90) borraría la
  cuenta registrada con todo lo suyo; (2) mientras tanto, los duelos la enseñan como «invitado» (`api/src/duelos.ts`,
  `otro_anonimo`); (3) dos escrituras de más en D1 por cada pase viejo.
- «Cuenta el registro dos veces»: no llega a pasar. El índice único `eventos_una_vez`
  (`api/migraciones/0014_metricas.sql:16`: uno por usuario y tipo para 'apertura', 'primer_ejercicio' y 'registro')
  hace que el segundo `INSERT OR IGNORE` no escriba nada, y los eventos se borran a los 30 días, mucho después de que
  caduque cualquier pase viejo (una hora). Se deja cubierto con una prueba (que ya pasa hoy).
- La fusión (`api/src/cuenta.ts:23-71`) comprueba que el pase del invitado diga «invitado» y que su fila exista, pero no
  que la fila siga siendo de invitado: con el pase viejo de una cuenta que ya se registró, otra cuenta la fusionaría
  (movería lo suyo y borraría su fila). Es el mismo fallo de fondo (un pase viejo de invitado tratado como si la fila aún
  fuera de invitado) y se cierra aquí con una condición.
- Cerrar sesión no pasa por el servidor: la app llama a `signOut` de Firebase, limpia el dispositivo y va a /bienvenida
  (`app/src/cuenta/Cuenta.tsx:482-486`); el invitado que se cree después es otra fila (otro uid). Nada que cambiar.
- El alta (`api/src/alta.ts`, `INSERT … ON CONFLICT (id) DO NOTHING`) nunca baja una fila. Nada que cambiar.

## Global Constraints

- Sin migraciones: nada nuevo en `api/migraciones` ni cambios de esquema.
- Una fila de `usuarios` con `anonimo = 0` no vuelve nunca a 1 por un pase: `autenticar` solo sube (de 1 a 0).
- Cada petición se sigue atendiendo como dice su pase («el tipo sale del pase», `api/src/acceso.ts:1`): un pase viejo de
  invitado es invitado en esa petición (límites, `exigirRegistrado`, borrar la cuenta, fusionar). Solo cambia lo que se
  escribe en la fila.
- «registro» se apunta solo cuando la petición hace el cambio de 1 a 0 (UPDATE condicional `… AND anonimo = 1` y
  `meta.changes === 1`), aparte y sin romper la petición si falla, como hoy (`apuntarEvento`).
- Un pase viejo de invitado no escribe en `usuarios`.
- La fusión solo acepta el pase de un invitado cuya fila siga siendo de invitado (`anonimo = 1`); si no, el 400
  `pase_invitado` de siempre.
- Solo se tocan `api/src/auth.ts`, `api/src/cuenta.ts` y pruebas de `api/test`. Nada en `app/`, `nucleo/`, `fabrica/`
  ni en las migraciones.
- Comentarios en español, con el estilo de la casa (qué y por qué, con la referencia a la decisión o la spec).
- Batería entera de la API al final: hoy 580 pruebas en 49 ficheros; todas en verde, más las nuevas.

### Task 1: autenticar solo sube de invitado a registrada, y la fusión no acepta el pase viejo de una cuenta registrada

**Ficheros:** `api/src/auth.ts`, `api/src/cuenta.ts`, `api/test/auth.test.ts`, `api/test/eventos.test.ts`,
`api/test/limpieza.test.ts`, `api/test/cuenta.test.ts`.

**Trabajo con pruebas primero (TDD).** Escribe las pruebas, córrelas y guarda en el informe la salida que falla
(RED) antes de tocar `api/src`; después el arreglo y la salida en verde (GREEN).

#### Paso 1: las pruebas

En todas, «pase viejo de invitado» es un pase del mismo `sub` con `proveedor: "anonymous"` y sin identidades, firmado
con `token({ sub, proveedor: "anonymous", alta: false })` de `api/test/ayudas.ts`; «pase nuevo» o «registrado», el
mismo `sub` con `proveedor: "anonymous", identidades: { "google.com": ["123"] }` (como hace Firebase tras vincular
Google sin renovar el pase) o `proveedor: "google.com"`.

1. `api/test/auth.test.ts`, junto a «si la cuenta anónima pasa a ser de Google, se actualiza» — **falla hoy**:
   «un pase viejo de invitado que llega después no devuelve a invitada la cuenta ya registrada». Alta como invitado;
   `GET /api/yo` con el pase nuevo (fila a 0); `GET /api/yo` con el pase viejo: responde 200 con `anonimo: true` (la
   petición se atiende como dice su pase) y la fila sigue en `{ anonimo: 0 }`.
2. `api/test/eventos.test.ts`, junto a «pasar de invitado a registrado apunta registro una vez» — **pasa hoy** (queda de
   guarda; el índice `eventos_una_vez` ya lo impedía): «un pase viejo de invitado entre medias no vuelve a apuntar el
   registro». Alta como invitado (`POST /api/alta`), pase nuevo, pase viejo, pase nuevo otra vez: un solo
   `registro ${hoy()}` entre los eventos y la fila en 0.
3. `api/test/limpieza.test.ts` — **falla hoy**: «no borra una cuenta registrada aunque le llegue un pase viejo de
   invitado». Una fila con `anonimo = 0` creada hace 100 días (inserción directa, como el resto del fichero, pero con
   la hora real: el pase caduca a la hora de `Date.now()`), sin actividad; `GET /api/yo` con su pase viejo de invitado
   (200); `borrarInvitadosInactivos(env, Date.now())` devuelve 0 y la cuenta sigue (`queda(id)`).
4. `api/test/cuenta.test.ts`, en «fusión de un invitado en una cuenta» — **falla hoy**: «el pase viejo de invitado de
   una cuenta que ya se registró no la fusiona en otra → 400 pase_invitado; la cuenta y lo suyo siguen». La cuenta A se
   da de alta como invitado, guarda su pase de invitado, se registra (petición con su pase nuevo: fila a 0) y tiene
   algo suyo (una sesión, por ejemplo con `nuevaSesion`, si el fichero ya siembra setups; si no, una fila insertada a
   mano en `sesiones`). Otra cuenta B registrada pide `POST /api/cuenta/fusionar` con `{ paseInvitado: <pase viejo de
   A> }`: 400 `{ codigo: "pase_invitado" }`; la fila de A sigue en 0 y lo suyo sigue siendo suyo.
5. `api/test/cuenta.test.ts`, en «borrar la cuenta» — **pasa hoy** (guarda de lo que pidió Daniel): «borrar la cuenta
   tras un pase viejo de invitado: con el pase registrado se borra todo, y el pase viejo después da 403 sin_alta sin
   volver a crearla». Alta como invitado, pase nuevo, pase viejo (`GET /api/yo`), `DELETE /api/cuenta` con el pase
   registrado (204; `auth_time` reciente, que `token()` ya pone por defecto), `GET /api/yo` con el pase viejo: 403
   `sin_alta`, y no queda fila en `usuarios`.

Nombres de las pruebas en español y con el estilo de cada fichero. Reutiliza lo que ya hay en `api/test/ayudas.ts` y en
cada fichero (`eventosDe`, `alta`, `queda`, `decodificarSub`…); no añadas ayudas nuevas si no hacen falta.

#### Paso 2: el arreglo

`api/src/auth.ts`, en `autenticar`, en lugar del bloque `if (fila.anonimo !== anonimo) { … }`:

```ts
  // Solo de invitado a registrada, nunca al revés: un pase viejo de invitado (de antes de vincular Google o el email;
  // vale una hora) que llegue después de los nuevos no devuelve la fila a invitada, que la limpieza de los 90 días
  // borraría y los duelos enseñarían como invitada. La petición se atiende igualmente como dice su pase.
  if (fila.anonimo === 1 && !usuario.anonimo) {
    const r = await env.DB.prepare("UPDATE usuarios SET anonimo = 0 WHERE id = ? AND anonimo = 1").bind(usuario.id).run();
    // el registro de la medición (spec del hito 11, §7.1), solo quien hace el cambio; aparte, para que un fallo al
    // apuntarlo no rompa la petición
    if (r.meta.changes === 1) await apuntarEvento(env.DB, usuario.id, "registro", Date.now());
  }
```

(La variable `anonimo` de antes deja de hacer falta.) Ajusta el comentario de `autenticar` si dice algo que ya no es
verdad.

`api/src/cuenta.ts`, en `fusionar`, la comprobación de que el invitado existe pasa a exigir que su fila siga siendo de
invitado:

```ts
  // su fila tiene que seguir siendo de invitado: el pase viejo de una cuenta que ya se registró (vale una hora) no la
  // fusiona en otra
  if (!await env.DB.prepare("SELECT 1 AS si FROM usuarios WHERE id = ? AND anonimo = 1").bind(invitado.id).first()) throw paseNoValido();
```

#### Paso 3: comprobar los flujos que pidió Daniel

- Borrar la cuenta: las pruebas de «borrar la cuenta» de `cuenta.test.ts`, las de `eventos.test.ts` y la nueva 5.
- Fusión: las de «fusión de un invitado en una cuenta» de `cuenta.test.ts`, la de `duelos.test.ts` que fusiona un
  invitado, las de `eventos.test.ts` y la nueva 4.
- Limpieza: `limpieza.test.ts` (también lo hace la tarea programada), `mantenimiento.test.ts` y la nueva 3.
- Cerrar sesión: comprueba (con grep, sin cambiar nada) que no hay ninguna ruta del servidor para cerrar sesión y que la
  app solo llama a `signOut` y limpia el dispositivo; dilo en el informe.
- Comprueba también, con grep, que en `api/src` no queda ningún otro sitio que escriba `usuarios.anonimo` aparte de
  `SQL_ALTA` y `autenticar`; dilo en el informe.

#### Paso 4: verificar

- Mientras trabajas, solo los ficheros tocados: desde la raíz de la copia,
  `npm test -w @app/api -- test/auth.test.ts test/eventos.test.ts test/limpieza.test.ts test/cuenta.test.ts --testTimeout=30000`.
- Antes de hacer los commits: los tipos (`npm run tipos -w @app/api`) y la batería entera de la API
  (`npm test -w @app/api -- --testTimeout=30000`; tarda alrededor de un minuto). Todo en verde y sin ruido nuevo en la
  salida.

#### Paso 5: commits

Dos commits en la rama `worktree-pase-viejo-invitado`, cada uno con sus pruebas y el arreglo juntos (así cada commit
pasa sus pruebas):

1. `fix(api): una cuenta registrada no vuelve a invitada por un pase viejo` — `auth.ts` y las pruebas 1, 2, 3 y 5.
2. `fix(api): la fusión no acepta el pase viejo de invitado de una cuenta que ya se registró` — `cuenta.ts` y la
   prueba 4.

Mensajes en español, con un cuerpo corto en viñetas como los commits recientes de `api/src` (qué cambia y por qué) y
terminados en la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Sin push ni fusión: eso lo decide
Daniel.

## Resultado (2026-12-08)

**Hecho**, en la rama `worktree-pase-viejo-invitado`, con tres commits sobre main 13243f4: d1592ef (este plan), d44fe73
(`autenticar` solo sube de invitado a registrada) y b64c8a4 (la fusión no acepta el pase viejo de una cuenta ya
registrada). Sin migraciones; solo `api/src/auth.ts`, `api/src/cuenta.ts` y cuatro ficheros de pruebas.

- **Qué cambia.** Un pase viejo de invitado ya no devuelve a invitada una cuenta registrada ni escribe nada en
  `usuarios` (antes costaba dos escrituras de D1); la petición se sigue atendiendo como invitado, como dice su pase. El
  «registro» lo apunta solo la petición que hace el cambio de 1 a 0. La fusión solo acepta el pase de un invitado cuya
  fila siga siendo de invitado.
- **El registro doble no llegaba a pasar:** el índice único `eventos_una_vez` (0014) ya descartaba el segundo, y un pase
  viejo caduca en una hora, mientras que los eventos duran 30 días. Lo que sí pasaba: la fila volvía a invitada hasta la
  siguiente petición, los duelos la enseñaban como invitada y, si esa era su última petición, la limpieza de los 90 días
  la habría borrado con todo lo suyo. Y la fusión aceptaba el pase viejo de una cuenta ya registrada: otra cuenta se
  quedaba con lo suyo y borraba su fila.
- **Pruebas:** cinco nuevas. Tres fallaban con el código de antes, por el fallo de verdad: la fila volvía a 1
  (`auth.test.ts`), la limpieza borraba la cuenta (`limpieza.test.ts`) y la fusión respondía 200 (`cuenta.test.ts`).
  Dos son de guarda y ya pasaban: el registro se apunta una vez (`eventos.test.ts`), y borrar la cuenta con un pase viejo
  entre medias lo borra todo sin que el pase viejo la vuelva a crear (`cuenta.test.ts`). Tipos sin errores; batería de
  la API, 585 de 585 en 49 ficheros (antes, 580).
- **Los flujos que pediste.** Borrar la cuenta, la fusión y la limpieza pasan sus pruebas de siempre y las nuevas.
  Cerrar sesión no pasa por el servidor (la app llama a `signOut`, limpia el dispositivo y va a /bienvenida), así que no
  le afecta. El alta nunca baja una fila (`ON CONFLICT DO NOTHING`), y en `api/src` solo escriben `usuarios.anonimo` el
  alta y `autenticar`.
- **Implementador y revisor** (Opus 5.5 los dos; el revisor hizo también de revisión final): cumple lo pedido, calidad
  aprobada y lista para fusionar, sin nada crítico ni importante.
- **Decisiones tomadas por el camino:**
  1. Un pase viejo de invitado sigue siendo invitado en su petición (spec del hito 5, §4: el tipo sale del pase). Si
     contara como registrado, un pase anónimo reciente podría borrar la cuenta sin volver a identificarse. Coste: en la
     hora siguiente a registrarse, una petición que salió con el pase viejo puede recibir un 403, como antes.
  2. La guarda de la fusión va en su propio commit (b64c8a4): es el mismo fallo de fondo, y se quita revirtiéndolo.
  3. El registro doble queda cubierto con una prueba de guarda, no con una que falle hoy, porque hoy no fallaba.
- **Detalles menores del revisor, sin tocar.** Los comentarios nuevos dicen qué y por qué, pero no citan la decisión
  (está en los commits y aquí). La fusión comprueba y después actúa en llamadas separadas: si la cuenta del invitado se
  registrara en otro sitio justo en ese instante, la fusión seguiría; hace falta una coincidencia casi imposible, y D1
  no deja cortar un lote con una condición. Con el informe detallado de vitest, la prueba de la fusión imprime la línea
  normal de petición rechazada del servidor, igual que las tres de al lado. La prueba de guarda del registro no
  distingue el UPDATE condicional: el índice ya daba el mismo resultado.
- **Visto y dejado fuera (ya pasaba antes).** Una cuenta que se vincula en Firebase y no vuelve a llamar a la API sigue
  como invitada en el servidor hasta su siguiente petición (la app la hace justo después de vincular). Una pestaña vieja
  que, tras borrar la cuenta, volviera a dar de alta su pase crearía una fila de invitado vacía, que la limpieza borra a
  los 90 días.
