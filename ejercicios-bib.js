/* © 2026 Francisco Javier Casado García (Javi) · Mi Fútbol JV32 · app.monetizaplus.com
   Todos los derechos reservados. Prohibido copiar, modificar o redistribuir este código sin permiso escrito. Ver LICENSE. */
/* Biblioteca de ejercicios con balón y sesiones ya hechas (v11.104).
   Para fútbol 7, fútbol 11 y fútbol sala. Cada ejercicio va a «Añadir ejercicio» del entreno
   como un ejercicio suelto {n, d, t, f}: n nombre, d cómo se hace (máx. 300 letras), t segundos,
   f fase del juego (at, tda, de, tad, abp o vacío).
   m: "*" todas las modalidades, "c" fútbol 7 y 11 (campo), "fs" solo fútbol sala.
   top: 1 = gratis en el plan gratuito; el resto, plan Pro.
   Sesiones: lista de ejercicios que se ponen de golpe en el entreno. */
window.MF_EJB = {
  cats: [
    ["cal", "Calentamiento con balón", "🔥"],
    ["ron", "Rondos y posesión", "🔄"],
    ["pas", "Pase y control", "🎯"],
    ["reg", "Conducción y regate", "⚡"],
    ["fin", "Finalización", "🥅"],
    ["def", "Defensa", "🛡"],
    ["tra", "Transiciones y táctica", "♟"],
    ["jr", "Juegos reducidos y partidillos", "⚽"],
    ["por", "Porteros", "🧤"],
  ],
  list: [
    /* Calentamiento con balón */
    { id: "c1", cat: "cal", m: "*", top: 1, t: 600, n: "Movilidad con balón por parejas", d: "Por parejas, un balón, a 10 m. Pase y el que pasa hace un gesto (rodillas arriba, talones, lateral, apertura de cadera) hasta el cono y vuelve. Cambiar de gesto cada minuto. Clave: suave al principio y subiendo el ritmo." },
    { id: "c2", cat: "cal", m: "*", top: 1, t: 480, n: "Cuadrado de pases y movilidad", d: "Cuadrado de 12 x 12 con un jugador en cada cono. Pase al de la derecha y sigue el balón; cada vuelta, un gesto de movilidad nuevo. A la señal, cambio de sentido. Clave: control orientado y pase al pie bueno del compañero." },
    { id: "c3", cat: "cal", m: "*", t: 480, n: "Conducción libre con órdenes", d: "Todos con balón en un cuadrado de 20 x 20. A cada palmada: parar con la suela, cambio de dirección, interior-exterior, sprint 5 m. Clave: cabeza arriba para no chocar." },
    { id: "c4", cat: "cal", m: "*", t: 600, n: "Rueda de activación con balón", d: "Dos filas enfrentadas a 15 m. Pase y carrera a la fila contraria con diferentes desplazamientos: frontal, lateral, de espaldas. Últimos 2 minutos, pase y sprint. Clave: pase tenso y a ras de suelo." },
    { id: "c5", cat: "cal", m: "fs", t: 480, n: "Activación en pista con suela", d: "Todos con balón en media pista. Conducción con suela: arrastres, pisadas, cambio de pie, giros de 180°. A la señal, pase a un compañero y robar otro balón. Clave: balón siempre pegado." },
    { id: "c6", cat: "cal", m: "*", t: 420, n: "Toques de cabeza y control aéreo", d: "Por parejas a 5 m. Uno lanza con la mano y el otro devuelve: cabeza, pecho y pie, interior y empeine. 30 s cada uno y cambio. Clave: perfilado y atacar el balón." },

    /* Rondos y posesión */
    { id: "r1", cat: "ron", m: "*", top: 1, t: 600, f: "at", n: "Rondo 4 contra 1", d: "Cuadrado de 8 x 8, 4 fuera y 1 dentro. Si el de dentro toca el balón o sale fuera, cambia con quien falló. Progresión: dos toques, luego un toque. Clave: abrir líneas de pase y pasar al pie alejado del defensor." },
    { id: "r2", cat: "ron", m: "*", top: 1, t: 720, f: "at", n: "Rondo 5 contra 2", d: "Cuadrado de 10 x 10, 5 fuera y 2 dentro. Robo o balón fuera: entra quien falló y el que más tiempo lleva dentro. 10 pases seguidos = punto. Clave: el pase que rompe a los dos defensores vale doble." },
    { id: "r3", cat: "ron", m: "*", t: 720, f: "at", n: "Rondo con comodín central", d: "Cuadrado de 12 x 12, 4 fuera, 2 defensores y 1 comodín dentro que juega con los de fuera. Cada pase al comodín que vuelve fuera, punto. Clave: el comodín perfilado para girar." },
    { id: "r4", cat: "ron", m: "*", t: 900, f: "at", n: "Posesión 4 contra 4 + 2 comodines", d: "Espacio de 20 x 20. Dos equipos de 4 y 2 comodines que juegan con quien tiene el balón. 8 pases = punto. Al robar, el otro equipo empieza a contar. Clave: amplitud y apoyos cerca del balón." },
    { id: "r5", cat: "ron", m: "*", t: 900, f: "tda", n: "Rondo con transición", d: "Dos cuadrados de 8 x 8 juntos. Rondo 4 contra 2 en uno; al robar, los dos defensores pasan al otro cuadrado y presionan allí a los 4 que esperan. Clave: salir rápido del cuadrado tras perder." },
    { id: "r6", cat: "ron", m: "*", t: 900, f: "at", n: "Posesión por zonas 3 contra 3 + 3", d: "Tres franjas. En la central, 3 contra 3; en las de fuera, un comodín. Hay que pasar de un comodín al otro atravesando la zona central. Clave: jugar hacia dentro y luego hacia fuera." },
    { id: "r7", cat: "ron", m: "fs", t: 720, f: "at", n: "Rondo de rombo en sala", d: "Rombo de 4 jugadores en media pista (cierre, alas y pívot) contra 2 defensores. Pases con la suela y la planta. Clave: la línea de pase del pívot siempre abierta, apoyos de espaldas." },
    { id: "r8", cat: "ron", m: "*", t: 600, f: "de", n: "Rondo 3 contra 1 de presión", d: "Triángulo de 3 en un espacio de 8 x 8 y un defensor. El defensor tiene 30 s para robar; cada robo suma. Clave: el defensor cierra la línea de pase con su cuerpo, no corre detrás del balón." },

    /* Pase y control */
    { id: "p1", cat: "pas", m: "*", top: 1, t: 600, n: "Pase en Y", d: "Conos en forma de Y. A pasa a B (apoyo), B devuelve, A pasa a C al lado contrario y cada uno sigue su pase. Clave: control orientado hacia donde va el siguiente pase y pase tenso." },
    { id: "p2", cat: "pas", m: "*", top: 1, t: 600, n: "Pases en triángulo con control orientado", d: "Triángulo de 10 m con 2 jugadores por cono. Pase y sigue al cono siguiente. Control con el pie alejado del balón. Cambia de sentido cada 2 minutos. Clave: abrir el cuerpo antes de recibir." },
    { id: "p3", cat: "pas", m: "*", t: 720, n: "Pared y desmarque", d: "Fila con balón, un jugador de pared a 10 m. Pase, pared, recibir al espacio y conducir hasta un cono. El que pasa queda de pared. Clave: el pase de la pared, al espacio, no al pie." },
    { id: "p4", cat: "pas", m: "c", t: 720, n: "Cambio de orientación largo", d: "Dos zonas de 10 x 10 separadas 30 m. En cada una, 3 contra 1. Tras 3 pases, cambio largo a la otra zona. Clave: golpeo con el empeine interior y control del balón aéreo." },
    { id: "p5", cat: "pas", m: "*", t: 600, n: "Tercer hombre", d: "Tres jugadores en línea: A pasa a B, B de cara a A, y A filtra a C que ha arrancado. Rotar posiciones. Clave: C arranca cuando B recibe, no antes." },
    { id: "p6", cat: "pas", m: "fs", t: 600, n: "Pase y control con la suela", d: "Por parejas a 8 m en la pista. Controlar con la suela, orientar con la planta y pasar con el interior. Progresión: un toque con el exterior. Clave: parar el balón muerto antes de jugar." },
    { id: "p7", cat: "pas", m: "*", t: 600, n: "Rombo de pases con apoyo", d: "Rombo de 4 conos a 12 m. Pase, apoyo de cara y pase al siguiente. Cada uno sigue su pase. Clave: pedir el balón con la mano y el pie preparado." },

    /* Conducción y regate */
    { id: "g1", cat: "reg", m: "*", top: 1, t: 600, n: "Slalom de conducción", d: "Fila con balón, 6 conos en zigzag a 1,5 m. Conducción con interior y exterior del mismo pie, vuelta con el otro. Al final, pase a la fila. Clave: toques cortos y cabeza arriba al salir." },
    { id: "g2", cat: "reg", m: "*", top: 1, t: 720, n: "1 contra 1 a portería pequeña", d: "Espacio de 10 x 15 con una portería pequeña en cada lado. El atacante sale con balón, el defensor sale de enfrente. Si roba, ataca él. Clave: encarar, amagar y acelerar tras el regate." },
    { id: "g3", cat: "reg", m: "*", t: 600, n: "Conducción y cambio de ritmo", d: "Pasillo de 20 m. Conducción suave 10 m y, al pasar el cono, cambio de ritmo con dos toques largos. Clave: el cambio de ritmo es lo que deja atrás al rival." },
    { id: "g4", cat: "reg", m: "*", t: 600, n: "Regates en el cono", d: "Cada jugador con balón frente a un cono (el defensor). Practicar: bicicleta, recorte con interior, croqueta, amago de disparo. 1 minuto cada regate. Clave: el amago, lejos del defensor; el recorte, cerca." },
    { id: "g5", cat: "reg", m: "*", t: 720, n: "1 contra 1 con apoyo lateral", d: "Espacio de 15 x 20. Atacante contra defensor, con un compañero en la banda para hacer pared. Gol en miniportería. Clave: elegir entre regatear o la pared." },
    { id: "g6", cat: "reg", m: "fs", t: 720, n: "Uno contra uno en sala con pisadas", d: "Pasillo de 8 m de ancho. Regate al defensor usando la suela: pisada y cambio de dirección, arrastre, sombrero corto. Final con tiro a portería. Clave: proteger con el cuerpo." },
    { id: "g7", cat: "reg", m: "*", t: 600, n: "El rey de la pista", d: "Todos con balón en un cuadrado. Proteger el tuyo y sacar fuera el de los demás. Si te lo sacan, haces 5 toques fuera y vuelves. Clave: cuerpo entre el rival y el balón." },

    /* Finalización */
    { id: "f1", cat: "fin", m: "*", top: 1, t: 720, f: "at", n: "Tiro tras pared", d: "Fila a 25 m de la portería y un apoyo en la frontal. Pase al apoyo, pared y tiro de primera. Alternar los dos lados. Clave: tiro cruzado y a ras de suelo, siempre a portería." },
    { id: "f2", cat: "fin", m: "*", top: 1, t: 720, f: "at", n: "Centro y remate", d: "El extremo conduce por la banda y centra; dos rematadores entran: uno al primer palo y otro al segundo. Clave: llegar al remate en carrera, no esperar el balón parado." },
    { id: "f3", cat: "fin", m: "*", t: 720, f: "at", n: "2 contra 1 con finalización", d: "Desde medio campo, dos atacantes contra un defensor y el portero. 8 segundos para tirar. Clave: atacar al defensor para fijarlo y pasar en el momento justo." },
    { id: "f4", cat: "fin", m: "*", t: 600, f: "at", n: "Tiro de media distancia", d: "Fila en la frontal. El entrenador pasa desde un lado; control orientado y tiro. Puntos: palo largo abajo 3, otro sitio 1. Clave: control hacia fuera del defensor imaginario." },
    { id: "f5", cat: "fin", m: "*", t: 720, f: "tda", n: "Contraataque 3 contra 2", d: "Tres atacantes salen desde medio campo contra dos defensores que esperan. 10 segundos para acabar. Al terminar, los dos defensores atacan contra uno. Clave: ocupar el ancho y llegar los tres al área." },
    { id: "f6", cat: "fin", m: "fs", t: 720, f: "at", n: "Pívot de espaldas y segunda jugada", d: "Pívot de espaldas en el área. El ala le pasa, el pívot gira y tira o descarga para el ala que entra al segundo palo. Clave: el pívot protege con el cuerpo y decide rápido." },
    { id: "f7", cat: "fin", m: "*", t: 600, f: "at", n: "Remate de cabeza", d: "Dos filas: una centra con la mano desde la banda y la otra remata de cabeza a portería. Clave: frente al balón, ojos abiertos y golpear hacia abajo." },
    { id: "f8", cat: "fin", m: "*", t: 600, n: "Concurso de tiros", d: "Dos equipos. Cada jugador tira desde la frontal tras un regate al cono. Gol 1 punto, por la escuadra 2. Gana el equipo que llegue a 10. Clave: competir y celebrar." },

    /* Defensa */
    { id: "d1", cat: "def", m: "*", top: 1, t: 720, f: "de", n: "1 contra 1 defensivo: temporizar", d: "Pasillo de 10 m. El atacante quiere cruzar la línea conduciendo. El defensor se perfila, temporiza y lo lleva hacia la banda. Clave: no entrar al primer amago, piernas flexionadas." },
    { id: "d2", cat: "def", m: "*", t: 900, f: "de", n: "Basculación de la línea defensiva", d: "Cuatro defensores (tres en F7 o sala) y el entrenador mueve el balón entre 4 conos delante. La línea bascula hacia el balón y mantiene las distancias. Clave: hablar y moverse juntos." },
    { id: "d3", cat: "def", m: "*", t: 900, f: "de", n: "2 contra 2: cobertura", d: "Espacio de 15 x 20. Dos atacantes contra dos defensores. El defensor más cercano presiona y el otro cubre en diagonal. Clave: la cobertura, a 3-4 m, por detrás del compañero." },
    { id: "d4", cat: "def", m: "*", t: 900, f: "tad", n: "Presión tras pérdida en 5 segundos", d: "Partido 5 contra 5 en espacio reducido. Al perder el balón, el equipo tiene 5 segundos para recuperarlo: si lo consigue, punto. Clave: el más cercano presiona y los demás cierran pases." },
    { id: "d5", cat: "def", m: "c", t: 900, f: "de", n: "Línea defensiva y fuera de juego", d: "Cuatro defensores contra tres atacantes y un pasador. La línea sube cuando el pasador está presionado y retrocede si no lo está. Clave: un solo jefe de la línea que da la voz." },
    { id: "d6", cat: "def", m: "fs", t: 900, f: "de", n: "Defensa en rombo y cambios de marca", d: "4 contra 4 en media pista. Defensa en rombo con cambio de marca en los cruces y las paredes. Clave: decir «cambio» antes de que llegue el atacante." },
    { id: "d7", cat: "def", m: "*", t: 600, f: "de", n: "Duelos 1 contra 1 por la banda", d: "Extremo contra lateral en la banda, 20 m. El lateral evita el centro. Clave: orientar hacia fuera y meter el pie cuando el balón se separa." },

    /* Transiciones y táctica */
    { id: "t1", cat: "tra", m: "*", top: 1, t: 900, f: "tda", n: "Transición 4 contra 4 con porterías", d: "Campo de 30 x 25 con porterías y porteros. Cuando un equipo marca, el entrenador mete rápido otro balón al equipo contrario. Clave: reaccionar al instante al gol y a la pérdida." },
    { id: "t2", cat: "tra", m: "c", t: 1200, f: "at", n: "Salida de balón desde el portero", d: "Portero, 4 defensores y 2 mediocentros contra 4 delanteros que presionan. Hay que pasar una línea de medio campo con el balón controlado. Clave: los centrales se abren y el mediocentro ofrece apoyo entre líneas." },
    { id: "t3", cat: "tra", m: "c", t: 1200, f: "at", n: "Ataque por bandas con superioridad", d: "Medio campo. Lateral, extremo e interior contra lateral y extremo rivales en cada banda; en el área, 2 delanteros contra 2 centrales. Clave: el lateral dobla al extremo, centro antes de la línea." },
    { id: "t4", cat: "tra", m: "*", t: 900, f: "tad", n: "Pérdida y repliegue", d: "Partido en el que, al perder el balón, todo el equipo debe volver detrás de la línea de medio campo en 6 segundos (salvo dos que presionan). Clave: correr hacia la propia portería por dentro." },
    { id: "t5", cat: "tra", m: "fs", t: 900, f: "at", n: "Ataque 3-1 en sala", d: "4 contra 4 en media pista. Ataque con cierre, dos alas y pívot: rotaciones de ala a cierre y pase al pívot. Clave: cada pase, un movimiento; nadie parado." },
    { id: "t6", cat: "tra", m: "fs", t: 900, f: "at", n: "Juego de cinco con portero jugador", d: "5 contra 4 con portero jugador en media pista. Circulación rápida y tiro desde fuera o al segundo palo. Clave: buscar el 2 contra 1 en un lado y cambiar al otro." },
    { id: "t7", cat: "tra", m: "c", t: 1200, f: "de", n: "Presión alta en bloque", d: "11 contra 11 o 7 contra 7 en medio campo. Al saque del portero rival, el equipo presiona tapando los pases cortos. Si roban en campo rival, el gol vale doble. Clave: saltar todos a la vez." },

    /* Juegos reducidos y partidillos */
    { id: "j1", cat: "jr", m: "*", top: 1, t: 1200, n: "Partido 4 contra 4 con 4 porterías", d: "Campo de 25 x 30 con dos miniporterías en cada fondo. Se marca en cualquiera de las dos. Clave: cambiar el juego de lado cuando un lado está cerrado." },
    { id: "j2", cat: "jr", m: "*", top: 1, t: 1200, n: "Partidillo final con condición", d: "Partido de fin del entreno con una condición que repasa lo trabajado: a dos toques, gol tras pared vale doble, gol de cabeza vale triple… Clave: que la condición sea la del objetivo del día." },
    { id: "j3", cat: "jr", m: "*", t: 1200, n: "Partido de comodines por fuera", d: "Partido 5 contra 5 con un comodín en cada banda que juega con quien tiene el balón (máximo dos toques). Clave: usar las bandas para salir de la presión." },
    { id: "j4", cat: "jr", m: "*", t: 900, n: "Partido 3 contra 3 sin porteros", d: "Campo de 20 x 25 con porterías pequeñas. Partidos de 3 minutos con 1 de descanso. Muchos toques, muchos goles. Clave: intensidad máxima en cada partido." },
    { id: "j5", cat: "jr", m: "*", t: 1200, n: "Partido de zonas: todos atacan, todos defienden", d: "Campo dividido en tres zonas. Para que el gol valga, todo el equipo tiene que estar en la mitad rival; si encajas con alguien en tu campo, el gol vale doble. Clave: el equipo junto." },
    { id: "j6", cat: "jr", m: "fs", t: 1200, n: "Partidillo de sala a dos toques", d: "4 contra 4 con porteros en pista entera, máximo dos toques. Con el gol, cambian los 4 de pista. Clave: preparar el pase antes de recibir." },
    { id: "j7", cat: "jr", m: "c", t: 1200, n: "Partido con porterías en el centro", d: "Dos porterías espalda con espalda en el centro de un campo de 40 x 30. Se puede marcar por las dos caras. Clave: girar y buscar el lado libre." },

    /* Porteros */
    { id: "k1", cat: "por", m: "*", top: 1, t: 600, n: "Blocajes y caídas", d: "El entrenador tira a media altura y raso a 8 m. Blocaje frontal, caída lateral a un lado y al otro. 10 de cada. Clave: manos en W, balón al pecho, caer de lado, no de espaldas." },
    { id: "k2", cat: "por", m: "*", t: 600, n: "Reflejos a corta distancia", d: "Portero en la portería y dos tiradores a 6 m que tiran seguidos alternando. 30 s de trabajo y 30 de descanso. Clave: posición de base y peso en la punta de los pies." },
    { id: "k3", cat: "por", m: "*", t: 600, n: "Juego con los pies del portero", d: "El portero recibe pases hacia atrás de dos compañeros y juega al otro con uno o dos toques, a veces con un delantero que presiona. Clave: control orientado lejos del rival." },
    { id: "k4", cat: "por", m: "c", t: 600, n: "Salidas a centros", d: "Centros desde las dos bandas; el portero sale a blocar o a despejar de puños, con un delantero que molesta. Clave: gritar «¡mía!» y atacar el balón en el punto más alto." },
    { id: "k5", cat: "por", m: "fs", t: 600, n: "Portero de sala: cruz y 1 contra 1", d: "Atacante sale desde la banda en 1 contra 1 contra el portero. El portero cierra el ángulo y hace la cruz (rodilla al suelo y brazos abiertos). Clave: no caer antes del tiro." },
    { id: "k6", cat: "por", m: "*", t: 600, n: "Desvío a córner", d: "Tiros a la escuadra y al palo desde 12 m. El portero desvía con la mano de arriba hacia fuera del palo. Clave: la mano más alejada, la de arriba." },
  ],
  /* Sesiones ya hechas: entreno completo de 60-90 min con los ejercicios en orden. */
  ses: [
    { id: "s1", top: 1, m: "*", n: "Iniciación: pase y control", d: "Para los más pequeños o el primer día. Calentamiento, pases y partido.", ej: ["c1", "p2", "j2"] },
    { id: "s2", m: "*", n: "Posesión del balón", d: "Tener el balón y no perderlo: rondos, posesión y partido con condición.", ej: ["c2", "r1", "r2", "r4", "j3"] },
    { id: "s3", m: "*", n: "Finalización y gol", d: "Llegar y marcar: conducción, tiros, centros y superioridades.", ej: ["c3", "g1", "f1", "f2", "f3"] },
    { id: "s4", m: "*", n: "Defensa y recuperación", d: "Defender bien: 1 contra 1, coberturas y presión tras pérdida.", ej: ["c4", "d1", "d3", "d4", "j5"] },
    { id: "s5", m: "*", n: "Transiciones rápidas", d: "Robar y atacar rápido, perder y volver: rondo con transición y contraataques.", ej: ["c2", "r5", "f5", "t1", "t4"] },
    { id: "s6", m: "c", n: "Salida de balón y ataque por bandas", d: "Para fútbol 7 y 11: salir jugando desde el portero y atacar por fuera.", ej: ["c1", "p4", "t2", "t3", "j3"] },
    { id: "s7", m: "c", n: "Día de partido -1 (activación)", d: "La víspera: poca carga, mucha velocidad de ejecución y algo de balón parado.", ej: ["c4", "r1", "f4", "j4"] },
    { id: "s8", m: "fs", n: "Fútbol sala: ataque posicional", d: "Suela, rombo y 3-1 con pívot, y partidillo a dos toques.", ej: ["c5", "r7", "f6", "t5", "j6"] },
    { id: "s9", m: "fs", n: "Fútbol sala: defensa y portero jugador", d: "Defensa en rombo, 1 contra 1 del portero y juego de cinco.", ej: ["c5", "d6", "k5", "t6", "j6"] },
  ],
};
