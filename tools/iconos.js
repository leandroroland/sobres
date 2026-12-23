// Arma iconos.json (los íconos del selector de categorías, con palabras para buscar en español).
// Fuente: emojibase-data (MIT, https://emojibase.dev), datos de Unicode CLDR en español.
//   npm pack emojibase-data@18.0.0 && tar xzf emojibase-data-*.tgz
//   node tools/iconos.js package/es/data.json
const fs = require('fs');
const path = require('path');
const datos = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

// Hasta Emoji 13 (2020): lo más nuevo sale como un cuadradito en celulares con Android viejo.
const VERSION_MAX = 13;
// Subgrupos de Unicode que entran en cada pestaña, en el orden en que se muestran.
const GRUPOS = [
  ['Comida', '🍔', [44, 47, 46, 42, 43, 45, 48]],
  ['Transporte y lugares', '🛵', [54, 56, 55, 51, 53, 50, 57, 59, 49, 52]],
  ['Casa y ropa', '🏠', [81, 65, 40, 41]],
  ['Plata y trabajo', '💰', [73, 78, 76, 72, 75, 74, 77, 79, 80]],
  ['Tecnología y ocio', '🎮', [69, 70, 71, 68, 67, 62, 63, 64, 60, 61, 82]],
  ['Personas y animales', '🐾', [27, 25, 28, 29, 23, 30, 31, 34, 35, 38, 39, 36, 37]],
  ['Símbolos', '❤️', [14, 15, 0, 1, 2, 7, 8, 19, 20, 22, 84, 90, 93, 96]],
];
const FUERA = new Set(['🖕', '👅', '💩', '⚰️', '🪦', '⚱️', '🧿', '🗿', '🪧']); // 82 = otros objetos: solo queda 🚬
// Palabras de acá que la traducción oficial no trae.
const EXTRA = {
  '🛒': 'super chino compras changuito', '🏪': 'kiosco almacen despensa maxikiosco', '🍕': 'delivery pedidosya rappi', '⛽': 'nafta combustible gasoil gnc ypf',
  '🧉': 'yerba materia', '🥟': 'empanada', '🥩': 'asado carniceria carne', '🍖': 'asado parrilla', '🥖': 'panaderia panadero', '🥐': 'factura medialuna panaderia',
  '🍺': 'birra bar', '🍻': 'birra salida amigos', '🍷': 'vino vinoteca', '🥤': 'gaseosa coca bebida', '🍦': 'heladeria', '🍫': 'alfajor golosina', '🍬': 'golosina caramelo', '🥦': 'verduleria verdura', '🍎': 'verduleria fruta', '🍗': 'polleria pollo', '🥚': 'maple',
  '🚌': 'colectivo bondi sube', '🚕': 'uber cabify remis', '🚗': 'auto coche patente seguro cochera estacionamiento', '🛵': 'moto cuota', '🏍️': 'moto', '🚲': 'bici', '🔧': 'mecanico taller arreglo service',
  '🏠': 'alquiler expensas hogar', '💡': 'luz edesur edenor electricidad', '🔥': 'gas garrafa', '💧': 'agua', '🚿': 'agua ducha', '📱': 'celu telefono linea datos recarga', '🌐': 'internet wifi', '💻': 'compu notebook', '📺': 'tele cable netflix streaming', '🎬': 'cine netflix pelicula', '🎵': 'spotify musica', '🎧': 'spotify auriculares',
  '💇': 'corte pelo barberia peluqueria', '💈': 'barberia barbero local', '✂️': 'barberia corte', '🪒': 'navaja afeitar barba', '🧴': 'crema shampoo insumos perfumeria', '🧼': 'limpieza', '🧹': 'limpieza', '🧺': 'lavadero ropa',
  '👕': 'ropa remera', '👖': 'jean ropa', '👟': 'zapatillas', '🧥': 'campera',
  '💊': 'farmacia remedios salud', '🩺': 'medico salud obra social prepaga', '🏥': 'medico salud', '🦷': 'dentista', '👓': 'optica lentes', '🏋️': 'gym gimnasio', '💪': 'gym gimnasio', '⚽': 'futbol cancha', '🎾': 'tenis padel',
  '💳': 'tarjeta cuota deuda naranja visa', '🧾': 'monotributo impuesto arca afip factura', '💰': 'ahorro fondo plata sueldo', '💵': 'dolares efectivo plata', '🏦': 'banco prestamo', '📈': 'inversion', '💸': 'transferencia propina gasto', '🎁': 'regalo cumple', '🎂': 'cumple torta', '🎓': 'curso facultad estudio', '📚': 'estudio libros', '🏫': 'colegio escuela', '✈️': 'vacaciones viaje pasaje', '🏖️': 'vacaciones playa', '🧳': 'vacaciones viaje',
  '🐶': 'perro mascota veterinaria', '🐱': 'gato mascota veterinaria', '🐾': 'mascota veterinaria', '👶': 'hijo bebe', '❤️': 'novia novio pareja', '💑': 'novia novio pareja', '🚬': 'cigarrillos puchos', '🎮': 'juegos play', '🎲': 'juegos', '🛠️': 'herramientas arreglo', '📦': 'envio paquete mercado libre', '🛋️': 'muebles', '🛏️': 'cama muebles', '🪑': 'muebles', '🍼': 'bebe panales', '👨‍👩‍👧': 'familia',
};
const sinAcentos = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const salida = GRUPOS.map(([nombre, icono, subs]) => ({
  nombre, icono,
  iconos: subs.flatMap(sub => datos.filter(e => e.subgroup === sub && e.version <= VERSION_MAX && !FUERA.has(e.emoji)
      // Una sola versión de cada persona (sin variantes de género ni dirección).
      && !/\u200d[♀♂➡🦯🦼🦽]/u.test(e.emoji) && !([25, 23, 30].includes(sub) && /^(👨|👩)\u200d/u.test(e.emoji) && !EXTRA[e.emoji])
      && !/^(⬛|⬜|◼|◻|◾|◽|▪|▫)/u.test(e.emoji)))
    .map(e => {
      const palabras = new Set(sinAcentos([...(e.tags || []), EXTRA[e.emoji] || ''].join(' ')).split(/[^a-z0-9ñ]+/).filter(w => w.length > 1));
      return [e.emoji, e.label, [...palabras].join(' ')];
    }),
}));
const usados = new Set(salida.flatMap(g => g.iconos.map(i => i[0])));
const faltan = Object.keys(EXTRA).filter(e => !usados.has(e));
if (faltan.length) console.error('Con palabras extra pero fuera de la lista:', faltan.join(' '));
fs.writeFileSync(path.join(__dirname, '..', 'iconos.json'), JSON.stringify({ fuente: 'emojibase-data 18.0.0 (MIT, Miles Johnson)', grupos: salida }));
console.log(usados.size, 'íconos', salida.map(g => `${g.nombre} ${g.iconos.length}`).join(' · '));
