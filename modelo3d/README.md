# Flexio

Modelado 3D para arquitectos en Android (tableta y celular), con el flujo de un modelador de superficies: dibujas líneas y figuras, las caras se forman solas y las conviertes en volumen con **Empujar / tirar**. Se entra con la **cuenta RAIKI** (el mismo correo y contraseña de OXEN PRO y Kivo).

## Descargar
- 🤖 Android: [Flexio.apk](https://github.com/riuk1126/oxenpro/releases/download/flexio-v1.0.0/Flexio.apk)
- 🌐 Navegador (para probar): [riuk1126.github.io/oxenpro/3d](https://riuk1126.github.io/oxenpro/flexio/)

La app de Android carga la versión publicada aquí, así que cada mejora le llega sola. Cuando hace falta un APK nuevo, la app lo avisa y se actualiza desde adentro.

## Herramientas
Seleccionar · Borrador · Pintar (colores y texturas: ladrillo, concreto, madera, parquet, porcelanato, piedra, pasto, agua, mármol, tejas, vidrio) · Línea · Arco · Rectángulo · Círculo · Polígono · Empujar/tirar · Mover (y copiar, «x3» repite, «/3» divide) · Rotar · Escala · Equidistancia · Cinta métrica · Cota · Órbita · Desplazar · Grupos (agrupar, editar por dentro, explotar) · Invertir caras · Rayos X · Vistas (iso, planta, frontal, laterales, perspectiva o paralela).

**Inferencias:** extremo (verde), punto medio (celeste), en arista (rojo), en cara (azul), ejes rojo/verde/azul, paralela a una arista (morado). Botones X/Y/Z para bloquear un eje.

**Medidas exactas:** mientras dibujas, toca la caja de abajo a la derecha y escribe: `2.5`, `250cm`, `3;4` (rectángulo), `36l` (lados del círculo), `x3` (repetir copias).

## Para empezar
- **Tutorial** de bienvenida la primera vez que entras (y en *Menú → Tutorial* o en la galería).
- **Modelos de ejemplo** en la galería: casa de un piso, comedor, escalera y un plano para levantar.
- Al tocar una herramienta aparece su nombre y cómo se usa; la activa se marca en morado con una línea al costado.

## Arquitectura: vanos, ventanas y puertas
- **Alto al levantar:** con *Empujar / tirar*, al tocar la cara aparecen abajo los altos de un toque (2.40, 2.60, 2.80, 3.00) y *Otra medida…*; después de soltar, *Cambiar alto* lo corrige.
- **Editar una ventana o puerta ya colocada:** selecciónala → *Editar medidas*: ancho, alto, alféizar y distancia al borde izquierdo; el muro se tapa y se vuelve a cortar solo. *Quitar y tapar* la elimina y cierra el muro.
- **Vano automático:** dibuja un rectángulo en un muro y empújalo con *Empujar / tirar* hasta el otro lado: al llegar se abre solo (también si escribes el espesor). Funciona con puertas que llegan al piso y vanos en el extremo del muro.
- **Barra derecha (biblioteca):** Ventanas, Puertas, Vanos, Baño, Cocina, Muebles y Otros. Eliges una pieza, escribes **ancho, alto y alféizar** y tocas el muro: lo corta de lado a lado y se adapta a su espesor. Mientras la ubicas ves la distancia a cada borde; después de colocarla puedes escribir la distancia exacta al borde izquierdo o cambiar las medidas en el panel y se vuelve a colocar.
- **Tus propios componentes:** selecciona algo que modelaste → *A la biblioteca* (nombre y categoría). Los de Puertas y Ventanas abren su vano y se estiran al ancho y alto que les des; los demás (inodoros, muebles…) se colocan en el piso o contra un muro con el ancho, fondo y alto que quieras.
- **Importar varios a la vez:** botón *Importar modelos* de la barra derecha: eliges muchos `.skp`, `.dae`, `.obj` o `.stl` y cada uno queda como componente (la categoría se adivina por el nombre del archivo). La biblioteca se guarda en el equipo.

## Mobiliario (biblioteca → Muebles)
- **Sillón Nube** (1.04 × 0.96 × 0.88): casco tapizado crema con costuras verticales, base y patas de nogal, cojín y tres almohadas.
- **Butaca Ocre** (0.74 × 0.80 × 0.77): casco curvo de cuero mostaza, cojín y estructura de roble con patas en «A».
- **Sillón Huevo** (1.01 × 0.76 × 0.74): casco envolvente gris, cojín y patas cónicas de teca.
- Se eligen en la barra derecha (**Muebles**), se tocan en el piso o contra un muro (el frente queda mirando hacia afuera) y se pueden girar 90°. En el panel se cambia ancho, fondo, alto y altura sobre el piso; *Tamaño original* vuelve a sus medidas.
- Son sólidos cerrados: en **planta** se ven desde arriba, y en los **cortes** lo cortado sale relleno en gris con contorno grueso, como el resto del modelo. Pesan poco (2 000 a 3 300 caras cada uno) y se generan en el equipo, sin internet.


## Cocina y baño (biblioteca → Cocina · Baño)
- **Cocina:** encimera a gas de 4 hornillas, cocina con horno (5 hornillas y plancha), refrigeradora de 2 puertas, refrigeradora de puertas francesas con dispensador, microondas, licuadora, cafetera y hervidor eléctrico.
- **Baño:** inodoro de dos piezas, inodoro de una pieza, inodoro huevo con filete dorado, inodoro suspendido (recto y redondeado, con su placa de descarga), lavatorios de sobreponer (ovalado negro, redondo gris y cilíndrico beige), ducha de columna con teléfono y ducha de cabezal con brazo.
- **Alturas:** las piezas de mesón (encimera, electrodomésticos pequeños, lavatorios) se apoyan solas sobre el mesón si lo tocas; en el piso o en un muro usan su altura de costumbre (0.90 cocina, 0.85 lavatorios). Las duchas y los inodoros suspendidos se ponen tocando el muro (cabezal a 1.95, columna a 0.95, inodoro a 0.08). Todo se cambia en *Altura sobre el piso*.
- En los cortes, lo que está pegado al muro se rellena bien (antes el muro lo tapaba).
## Cortes y elevaciones
- Botón **Cortes y elevaciones** (arriba, junto a Vistas) o *Vistas → Cortes y elevaciones…*.
- **Nuevo corte:** *Planta* (pide la altura, lo usual 1.20 m) · *Longitudinal*, *Transversal* o *Libre*: la vista pasa a planta (cortada a la altura de tu corte de planta, si lo hay) y **tocas por dónde pasa el corte**; puedes poner varios seguidos (abajo eliges el tipo, *Mirar al otro lado* y *Listo*). *Libre* se marca con dos puntos, en cualquier dirección · *En una cara* (herramienta **Plano de sección**, tecla K): tocas un muro, piso o techo.
- En planta los cortes se dibujan como en un plano: línea de eje con su **número y flecha** a cada lado.
- **Vistas (pestañas de arriba):** cada corte y cada elevación crea su vista. Un toque en la pestaña te lleva a esa vista (el corte de frente, sin perspectiva); tocándola otra vez: renombrar, actualizar con lo que ves, guardar imagen o quitar. **+ Vista** guarda cualquier vista que tengas en pantalla. Se guardan con el modelo.
- Lo cortado se ve **relleno en gris oscuro con contorno grueso**, como en un plano. Detrás del corte se ve el resto del modelo (proyección).
- En la lista de cortes: tocar el nombre lo activa o lo apaga · **Ver** lo pone de frente · **− / +** lo mueve 10 cm · ✎ altura o distancia exacta · ⇄ mira al otro lado · 🗑 lo borra. Solo hay un corte activo a la vez; *Ver el modelo completo* los apaga todos.
- **Elevaciones:** Frontal, Posterior, Derecha, Izquierda y Techos, sin perspectiva (apagan el corte activo).
- *Guardar esta vista como imagen* saca un `.png` del corte o la elevación.
- Los cortes se guardan con el modelo (y viajan al compartirlo). Todo funciona sin internet.

## Gestos
- **Con lápiz:** el lápiz usa la herramienta; **2 dedos giran (órbita) y hacen zoom**; 1 dedo o 3 dedos desplazan. En *Ajustes* se puede invertir.
- **Sin lápiz:** 1 dedo usa la herramienta; 2 dedos giran y hacen zoom; 3 dedos desplazan.
- Toque con 2 dedos = deshacer · con 3 dedos = rehacer.

## Archivos
- **Abre:** SketchUp `.skp` (con sus colores), planos de AutoCAD `.dwg` y `.dxf`, COLLADA `.dae`, `.obj`, `.stl` y `.r3d` (formato propio).
- **Planos de AutoCAD:** las líneas, arcos, polilíneas y bloques llegan al suelo como un grupo (centrado y en metros), con la opción de formar las caras de las áreas cerradas para levantar los muros con *Empujar / tirar*. Los textos, cotas y achurados no se traen.
- Los lectores de `.skp` ([OpenSKP](https://github.com/iamahsanmehmood/openskp), MIT) y `.dwg` ([LibreDWG](https://github.com/mlightcad/libredwg-web), GPL) están en `web/lib/` y se descargan la primera vez que abres un archivo de ese tipo (hace falta internet esa vez).
- **Exporta:** `.dae` (para volver a SketchUp, Blender, Revit…), `.obj`, `.stl`, `.r3d` e imagen `.png`.
- Los modelos se guardan solos en el equipo.

## Compartir con el equipo
- En el menú ⋯ de un modelo (o *Menú → Compartir con mi equipo…* dentro del modelo) eliges a las personas o escribes su correo: cualquier persona con cuenta RAIKI (no hace falta que esté en *Mi equipo*).
- Ellas lo ven en **Compartidos conmigo** y pueden seguir modelándolo. Cada vez que alguien sale del modelo se sube la última versión y los demás la reciben al abrirlo («Nueva versión»).
- Si dos personas lo cambian a la vez, la app pregunta: traer la versión del otro, traerla y guardar la tuya como copia, o quedarte con la tuya.
- Solo el dueño elige con quién compartir o deja de compartir. Datos en Supabase: tabla `flexio_compartidos` y depósito `flexio`.

## Nube
- Cada modelo tuyo se guarda en tu cuenta RAIKI al salir de él (y lo modelado sin internet se sube solo al volver la señal). En la galería sale **☁ En la nube**.
- Botón **Nube** en el inicio: lista de lo que tienes en la nube, *Abrir / Traer*, *Quitar de la nube* y *Subir todo ahora*. En el menú ⋯ de un modelo o en el menú del editor: *Guardar en la nube ahora*.
- En otra tableta (o si se borró la app) aparece **En tu nube (no están en este equipo)**: un toque y se descarga.
- Al eliminar un modelo que está en la nube eliges: solo de este equipo, o también de la nube.
- Datos en Supabase: tabla `flexio_respaldos` y depósito `respaldos` (carpeta `<correo>/flexio/…`). Cambios del servidor en `modelo3d/supabase/`.

## Cuenta
Entra cualquier cuenta RAIKI con plan activo (OXEN PRO, Kivo o combo) o miembro de un equipo activo. La comprobación usa la función `acceso_raiki` de Supabase y **no ocupa** los cupos de dispositivos de OXEN PRO. Sin internet funciona 7 días desde la última comprobación.

## Sacar un APK nuevo
Cambia `"version"` en `modelo3d/movil/package.json` y sube el cambio con `[apk3d]` en el mensaje, o en **Actions → Construir Flexio → Run workflow**.

## Rendimiento
- Seleccionar, pasar el lápiz sobre una cara, abrir un grupo o activar un corte ya no vuelve a armar todo el modelo en la tarjeta gráfica: solo se repinta el color de lo que cambió (unas 18 veces más rápido en un modelo de 80 mil caras).
- Cuando el modelo sí cambia, se arma unas 2–3 veces más rápido (normales suaves sin textos intermedios).
- La inferencia (extremos, puntos medios, aristas) calcula la posición en pantalla de los puntos una sola vez mientras no se mueva la cámara: cada movimiento del lápiz es unas 5 veces más liviano.
- Abrir modelos e insertar componentes usa claves numéricas en vez de textos (menos memoria y menos pausas).

