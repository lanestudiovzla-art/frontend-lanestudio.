// Modelador paramétrico 3D (Three.js + ClipperLib) y Conversor SVG para LAN Estudio
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const CL = window.ClipperLib, SC = 1000;
const COSTOS = window.Cot.COSTOS;

/* ---------- datos ---------- */
const PLANTILLAS = {
  llavero: { n:'Llavero con nombre', texto:'Camila', anchos:[50,65,80], altoMax:[13,17,21], extra:['Agujero',[['izq','A la izquierda'],['arriba','Arriba'],['no','Sin agujero']]], dos:true, grosor:3, relieve:1.6, borde:2.5,
    dib:'<rect x="30" y="22" width="76" height="36" rx="18" fill="#e8dbd3"/><circle cx="22" cy="40" r="12" fill="none" stroke="#b88a73" stroke-width="6"/><rect x="46" y="35" width="44" height="10" rx="5" fill="#2c2c2c"/>' },
  letrero: { n:'Letrero o placa', texto:'Bienvenidos', anchos:[100,150,200], altoMax:[28,42,56], extra:['Agujeros para colgar',[['no','Sin agujeros'],['dos','Dos agujeros']]], dos:true, grosor:3, relieve:1.6, borde:5,
    dib:'<rect x="10" y="16" width="100" height="48" rx="8" fill="#e8dbd3"/><rect x="16" y="22" width="88" height="36" rx="4" fill="none" stroke="#b88a73" stroke-width="3"/><rect x="30" y="35" width="60" height="10" rx="5" fill="#2c2c2c"/>' },
  topper: { n:'Topper de torta', texto:'Feliz día', anchos:[100,140,180], altoMax:[40,55,70], extra:['Palitos',[['1','Un palito'],['2','Dos palitos']]], dos:false, grosor:2.4, relieve:1.2, borde:2,
    dib:'<path d="M18 34c10-22 20 12 30-6s18 10 28-4 18-2 26 4" fill="none" stroke="#2c2c2c" stroke-width="7" stroke-linecap="round"/><path d="M44 40v32M78 38v34" stroke="#b88a73" stroke-width="6" stroke-linecap="round"/>' },
  logo: { n:'Logo en relieve', texto:'', anchos:[60,90,130], altoMax:[60,90,130], extra:['Forma de la base',[['contorno','Contorno'],['circulo','Redonda'],['cuadro','Cuadrada']]], dos:true, grosor:3, relieve:1.6, borde:3,
    dib:'<circle cx="60" cy="40" r="32" fill="#e8dbd3"/><path d="M60 20l6 13 14 2-10 10 3 15-13-7-13 7 3-15-10-10 14-2z" fill="#2c2c2c"/>' }
};
const COLORES = [['Blanco','#f4f4f2'],['Negro','#2a2a2a'],['Terracota','#b9765a'],['Rosado','#ee9ab4'],['Rojo','#c93636'],['Amarillo','#efc53b'],['Verde','#3f8f62'],['Azul','#2f6fb5'],['Morado','#7a58a8']];
const NOMBRES_LETRA = { clasica:'Clásica', redonda:'Redonda', manuscrita:'Manuscrita' };
const DEMO = () => [
  { id:1, nombre:'Llavero Valentina', cliente:'Cliente General', p:nuevo('llavero', { texto:'Valentina', letra:'manuscrita', c1:3, c2:0 }) },
  { id:2, nombre:'Topper 15 años', cliente:'Cliente General', p:nuevo('topper', { texto:'Mis 15', letra:'manuscrita', c1:2 }) }
];

function nuevo(tipo, extra) {
  const t = PLANTILLAS[tipo];
  return Object.assign({
    tipo, texto:t.texto, letra: tipo === 'topper' ? 'manuscrita' : 'redonda', tam:1, nc: t.dos ? 2 : 1, c1: tipo === 'topper' ? 2 : 0, c2:1,
    extra:t.extra[1][0][0], ancho:'', grosor:'', relieve:'', borde:'', linea2:'', marco:true, logo:null, logoNombre:'', originales:true, agujero:false, cant:1
  }, extra);
}
let P = nuevo('llavero');
let guardados;
try { guardados = JSON.parse(localStorage.getItem('lan-boceto-modelos')); } catch (e) {}
if (!Array.isArray(guardados)) guardados = DEMO();
const persistir = () => {
  try { localStorage.setItem('lan-boceto-modelos', JSON.stringify(guardados)); } catch (e) {}
};

const numComa = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const getTasa = () => {
  if (typeof window.getTasaBCV === 'function') return window.getTasaBCV() || 0;
  return numComa($('bcv-rate-input')?.value) || 0;
};

/* ---------- geometría plana (milímetros) ---------- */
const pt = (x, y) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) });
function booleana(tipo, a, b = [], arbol = false) {
  const c = new CL.Clipper();
  if (a.length) c.AddPaths(a, CL.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, CL.PolyType.ptClip, true);
  const sol = arbol ? new CL.PolyTree() : new CL.Paths();
  c.Execute(tipo, sol, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return sol;
}
const unir = (...l) => booleana(CL.ClipType.ctUnion, l.flat());
const restar = (a, b) => booleana(CL.ClipType.ctDifference, a, b);
const cruzar = (a, b) => booleana(CL.ClipType.ctIntersection, a, b);
function desfasar(paths, mm) {
  const co = new CL.ClipperOffset(2, 0.04 * SC);
  co.AddPaths(paths, CL.JoinType.jtRound, CL.EndType.etClosedPolygon);
  const sol = new CL.Paths();
  co.Execute(sol, mm * SC);
  return sol;
}
function partes(paths) {
  const out = [];
  const andar = (nodo) => {
    const holes = nodo.Childs();
    out.push({ outer: nodo.Contour(), holes: holes.map((h) => h.Contour()) });
    holes.forEach((h) => h.Childs().forEach(andar));
  };
  booleana(CL.ClipType.ctUnion, paths, [], true).Childs().forEach(andar);
  return out;
}
const area = (paths) => paths.reduce((s, p) => s + CL.Clipper.Area(p), 0) / (SC * SC);
function caja(paths) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (const q of p) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
  if (x0 === Infinity) return { x0:0, y0:0, x1:0, y1:0, w:0, h:0, cx:0, cy:0 };
  x0 /= SC; y0 /= SC; x1 /= SC; y1 /= SC;
  return { x0, y0, x1, y1, w:x1 - x0, h:y1 - y0, cx:(x0 + x1) / 2, cy:(y0 + y1) / 2 };
}
const mover = (paths, k, dx, dy) => paths.map((p) => p.map((q) => ({ X: Math.round(q.X * k + dx * SC), Y: Math.round(q.Y * k + dy * SC) })));
const circulo = (cx, cy, r, n = 48) => Array.from({ length:n }, (_, i) => pt(cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)));
function rectRedondo(cx, cy, w, h, r) {
  r = Math.max(0.1, Math.min(r, w / 2 - 0.1, h / 2 - 0.1));
  const nucleo = [[pt(cx - w/2 + r, cy - h/2 + r), pt(cx + w/2 - r, cy - h/2 + r), pt(cx + w/2 - r, cy + h/2 - r), pt(cx - w/2 + r, cy + h/2 - r)]];
  return desfasar(nucleo, r);
}
function barra(a, b, ancho) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy * ancho / 2, ny = ux * ancho / 2;
  const p = { x:a.x - ux * 1.2, y:a.y - uy * 1.2 }, q = { x:b.x + ux * 1.2, y:b.y + uy * 1.2 };
  const r = [pt(p.x + nx, p.y + ny), pt(p.x - nx, p.y - ny), pt(q.x - nx, q.y - ny), pt(q.x + nx, q.y + ny)];
  if (!CL.Clipper.Orientation(r)) r.reverse();
  return r;
}
function conectar(paths, ancho) {
  let n = 0, res = unir(paths);
  const inicial = partes(res).length;
  while (n < 60) {
    const ps = partes(res);
    if (ps.length <= 1) break;
    ps.sort((a, b) => Math.abs(CL.Clipper.Area(a.outer)) - Math.abs(CL.Clipper.Area(b.outer)));
    const chica = ps[0].outer;
    let mejor = null, d = Infinity;
    for (let i = 1; i < ps.length; i++) for (const q of ps[i].outer) for (const p of chica) {
      const dd = (p.X - q.X) ** 2 + (p.Y - q.Y) ** 2;
      if (dd < d) { d = dd; mejor = [p, q]; }
    }
    const [p, q] = mejor;
    res = unir(res, [barra({ x:p.X / SC, y:p.Y / SC }, { x:q.X / SC, y:q.Y / SC }, ancho)]);
    n++;
  }
  return { paths:res, sueltas:inicial - 1 };
}

/* ---------- letras y logo ---------- */
function contornosTexto(texto, letra) {
  const f = window.FUENTES[letra], out = [];
  let x0 = 0;
  for (const ch of texto) {
    const g = f.glyphs[ch] || f.glyphs['?'];
    const t = g.o ? g.o.split(' ') : [];
    let cur = [], i = 0, x = 0, y = 0;
    const n = () => Number(t[i++]);
    const cerrar = () => { if (cur.length > 2) out.push(cur); cur = []; };
    while (i < t.length) {
      const c = t[i++];
      if (c === 'm') { cerrar(); x = n(); y = n(); cur.push(pt((x0 + x) / 100, y / 100)); }
      else if (c === 'l') { x = n(); y = n(); cur.push(pt((x0 + x) / 100, y / 100)); }
      else if (c === 'q' || c === 'b') {
        const ex = n(), ey = n(), c1x = n(), c1y = n();
        const c2x = c === 'b' ? n() : null, c2y = c === 'b' ? n() : null;
        for (let k = 1; k <= 7; k++) {
          const s = k / 7, r = 1 - s;
          const bx = c === 'q' ? r*r*x + 2*r*s*c1x + s*s*ex : r*r*r*x + 3*r*r*s*c1x + 3*r*s*s*c2x + s*s*s*ex;
          const by = c === 'q' ? r*r*y + 2*r*s*c1y + s*s*ey : r*r*r*y + 3*r*r*s*c1y + 3*r*s*s*c2y + s*s*s*ey;
          cur.push(pt((x0 + bx) / 100, by / 100));
        }
        x = ex; y = ey;
      }
    }
    cerrar();
    x0 += g.ha;
  }
  if (out.length && area(out) < 0) out.forEach((p) => p.reverse());
  return unir(out);
}
function ajustar(paths, anchoMax, altoMax) {
  const b = caja(paths);
  if (!b.w || !b.h) return { paths:[], k:1, dx:0, dy:0 };
  const k = Math.min(anchoMax / b.w, altoMax / b.h);
  return { paths: mover(paths, k, -b.cx * k, -b.cy * k), k, dx:-b.cx * k, dy:-b.cy * k };
}
function engrosarPartes(paths) {
  let tocadas = 0, quedan = 0;
  const salida = [];
  for (const x of partes(paths)) {
    let p = [x.outer, ...x.holes];
    if (finura(p) > 0.12) {
      for (let d = 0.15; d <= 0.46; d += 0.15) { const r = desfasar([x.outer, ...x.holes], d); p = r; if (finura(r) <= 0.12) break; }
      tocadas++; if (finura(p) > 0.2) quedan++;
    }
    salida.push(...p);
  }
  return { paths: unir(salida), tocadas, quedan };
}
function finura(paths) {
  const a = area(paths);
  if (a <= 0) return 0;
  return Math.max(0, (a - area(desfasar(desfasar(paths, -0.6), 0.6))) / a);
}
function engrosar(paths, avisos) {
  if (finura(paths) <= 0.07) return paths;
  let r = paths;
  for (let d = 0.15; d <= 0.76; d += 0.15) {
    r = desfasar(paths, d);
    if (finura(r) <= 0.07) { avisos.push(['ok', 'Engrosamos los trazos finos para que se impriman bien.']); return r; }
  }
  avisos.push(['ojo', 'Quedan trazos más finos de 1,2 mm. Elige un tamaño mayor o la letra redonda.']);
  return r;
}

/* ---------- armado de cada plantilla ---------- */
const rgbDe = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function limitarColores(capas, max) {
  let juntados = 0;
  for (;;) {
    const colores = [...new Set(capas.map((c) => c.color))];
    if (colores.length <= max) return juntados;
    let mejor = null;
    for (const a of colores) for (const b of colores) {
      if (a === b || a === capas[0].color) continue;
      const x = rgbDe(a), y = rgbDe(b), d = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
      const peso = capas.filter((c) => c.color === a).reduce((s, c) => s + Math.abs(area(c.paths)), 0);
      if (!mejor || d + peso / 100 < mejor.v) mejor = { v:d + peso / 100, a, b };
    }
    const destino = capas.find((c) => c.color === mejor.b);
    capas.forEach((c) => { if (c.color === mejor.a) { c.color = mejor.b; c.archivo = destino.archivo; } });
    juntados++;
  }
}
function ponerAnillo(base, lado) {
  let v = null;
  for (const path of base) for (const q of path) {
    const val = lado === 'izq' ? -q.X + -Math.abs(q.Y) * 0.15 : q.Y - Math.abs(q.X) * 0.15;
    if (!v || val > v.val) v = { val, x:q.X / SC, y:q.Y / SC };
  }
  const cx = lado === 'izq' ? v.x - 1.8 : v.x, cy = lado === 'izq' ? v.y : v.y + 1.8;
  return restar(unir(base, [circulo(cx, cy, 5)]), [circulo(cx, cy, 2.5)]);
}

function construir(p) {
  const t = PLANTILLAS[p.tipo], avisos = [];
  const grosor = Math.min(10, numComa(p.grosor) ?? t.grosor), relieve = Math.min(6, numComa(p.relieve) ?? t.relieve), borde = Math.min(15, numComa(p.borde) ?? t.borde);
  let ancho = numComa(p.ancho) ?? t.anchos[p.tam];
  const CAMA = COSTOS.cama;
  if (ancho > CAMA - 10) { ancho = CAMA - 10; avisos.push(['ok', `No cabía en la cama de la impresora: la dejamos en ${CAMA - 10} mm.`]); }
  ancho = Math.max(25, ancho);
  const altoMax = t.altoMax[p.tam] * (numComa(p.ancho) ? ancho / t.anchos[p.tam] : 1);

  let dibujo, logo = null;
  if (p.tipo === 'logo') {
    logo = window.Logo.listo(p.logo || window.LOGO_LAN);
    if (!logo) return { vacio:'Leyendo el logo…', avisos };
    dibujo = unir(...logo.capas.map((c) => c.paths));
    if (logo.foto) avisos.push(['ojo', 'Parece una foto con muchos detalles. Funciona mejor un logo de colores planos.']);
  } else if (!(p.tipo === 'llavero' && p.logo)) {
    const texto = p.texto.trim();
    if (!texto) return { vacio:'Escribe el texto para ver la pieza.', avisos };
    dibujo = contornosTexto(texto, p.letra);
    const largo = { llavero:12, letrero:18, topper:16 }[p.tipo];
    if (texto.length > largo) avisos.push(['ojo', `Texto largo: las letras quedan pequeñas. Se ve mejor con ${largo} o menos.`]);
  }

  if (p.tipo === 'llavero' && p.logo) {
    logo = window.Logo.listo(p.logo);
    if (!logo) return { vacio:'Leyendo el logo…', avisos };
    if (logo.foto) avisos.push(['ojo', 'Parece una foto con muchos detalles. Funciona mejor un logo de colores planos.']);
  }

  const capas = [];
  let base, arriba, total, relieves = null;
  if (p.tipo === 'llavero' && logo) {
    const texto = p.texto.trim(), anillo = p.extra === 'izq' ? 7 : 0, util = ancho - 2 * borde - anillo;
    const todo = unir(...logo.capas.map((c) => c.paths));
    const tr = ajustar(todo, texto ? util * 0.4 : util, texto ? altoMax * 1.4 : util);
    let letras = [], correr = 0;
    if (texto) {
      const anchoLogo = caja(tr.paths).w, hueco = 2;
      const l = ajustar(contornosTexto(texto, p.letra), util - anchoLogo - hueco, altoMax).paths, anchoTexto = caja(l).w;
      correr = -(anchoTexto + hueco) / 2;
      letras = engrosar(mover(l, 1, (anchoLogo + hueco) / 2, 0), avisos);
    }
    let tocadas = 0, quedan = 0, ya = [];
    relieves = logo.capas.map((c) => {
      const e = engrosarPartes(mover(c.paths, tr.k, tr.dx + correr, tr.dy));
      tocadas += e.tocadas; quedan += e.quedan;
      const limpio = ya.length ? restar(e.paths, ya) : e.paths;
      ya = unir(ya, limpio);
      return { paths:limpio, color:c.color };
    });
    if (quedan) avisos.push(['ojo', 'El logo tiene detalles muy finos para un llavero de este tamaño. Elige uno mayor o usa una versión más simple del logo.']);
    else if (tocadas) avisos.push(['ok', 'Engrosamos los detalles finos del logo para que se impriman bien.']);
    const c = conectar(partes(desfasar(unir(ya, letras), borde)).map((x) => x.outer), 4);
    base = c.paths;
    if (c.sueltas > 0) avisos.push(['ok', 'Unimos el logo y las partes sueltas con la base.']);
    if (p.extra !== 'no') base = ponerAnillo(base, p.extra);
    relieves = relieves.map((r) => ({ paths:cruzar(r.paths, base), color:r.color })).filter((r) => r.paths.length);
    if (letras.length) relieves.push({ paths:cruzar(letras, base), color:COLORES[p.c2][1], archivo:'nombre', propio:true });
    arriba = null;
  } else if (p.tipo === 'llavero') {
    const anillo = p.extra === 'izq' ? 7 : 0;
    arriba = engrosar(ajustar(dibujo, ancho - 2 * borde - anillo, altoMax).paths, avisos);
    const c = conectar(partes(desfasar(arriba, borde)).map((x) => x.outer), 4);
    base = c.paths;
    if (c.sueltas > 0) avisos.push(['ok', 'Unimos las palabras con una base continua.']);
    if (p.extra !== 'no') base = ponerAnillo(base, p.extra);
    arriba = cruzar(arriba, base);
  } else if (p.tipo === 'letrero') {
    const m = borde + (p.marco ? 4 : 0), lados = p.extra === 'dos' ? 10 : 0;
    let l1 = ajustar(dibujo, ancho - 2 * (m + lados), altoMax).paths;
    const h1 = caja(l1).h;
    if (p.linea2.trim()) {
      const l2 = ajustar(contornosTexto(p.linea2.trim(), p.letra), (ancho - 2 * (m + lados)) * 0.8, altoMax * 0.5).paths;
      const h2 = caja(l2).h, sep = altoMax * 0.18;
      l1 = unir(mover(l1, 1, 0, (h2 + sep) / 2), mover(l2, 1, 0, -(h1 + sep) / 2));
    }
    l1 = engrosar(l1, avisos);
    const alto = Math.min(CAMA - 10, Math.max(caja(l1).h + 2 * (m + 3), ancho * 0.36));
    base = rectRedondo(0, 0, ancho, alto, 6);
    if (p.marco) l1 = unir(l1, restar(rectRedondo(0, 0, ancho - 5, alto - 5, 4), rectRedondo(0, 0, ancho - 9, alto - 9, 2.5)));
    if (p.extra === 'dos') {
      const hx = ancho / 2 - borde - (p.marco ? 8 : 3), huecos = [circulo(-hx, 0, 2.2), circulo(hx, 0, 2.2)];
      base = restar(base, huecos);
    }
    arriba = cruzar(l1, base);
  } else if (p.tipo === 'topper') {
    let letras = ajustar(dibujo, ancho - 2 * borde, altoMax).paths;
    letras = engrosar(desfasar(letras, 0.3), avisos);
    const dos = p.nc === 2;
    let cuerpo = dos ? partes(desfasar(letras, borde)).map((x) => x.outer) : letras;
    const b = caja(cuerpo), palitos = [];
    const xs = p.extra === '2' ? [b.cx - b.w * 0.25, b.cx + b.w * 0.25] : [b.cx];
    const largo = Math.max(60, ancho * 0.55);
    for (const x of xs) {
      let y = Infinity;
      for (const path of cuerpo) for (const q of path) if (Math.abs(q.X / SC - x) < 4) y = Math.min(y, q.Y / SC);
      if (y === Infinity) y = b.y0;
      const arribaY = y + 3, finY = b.y0 - largo;
      const palo = [pt(x - 2.5, finY + 7), pt(x, finY), pt(x + 2.5, finY + 7), pt(x + 2.5, arribaY), pt(x - 2.5, arribaY)];
      if (!CL.Clipper.Orientation(palo)) palo.reverse();
      palitos.push(palo);
    }
    const c = conectar(unir(cuerpo, palitos), 2);
    if (c.sueltas > 0) avisos.push(['ok', c.sueltas === 1 ? 'Había 1 parte suelta (como el punto de una i): la unimos.' : `Había ${c.sueltas} partes sueltas: las unimos con puentes.`]);
    base = c.paths;
    arriba = dos ? cruzar(letras, base) : null;
  } else {
    const dentro = p.extra === 'circulo' ? ancho * 0.68 : ancho - 2 * borde;
    const tr = ajustar(dibujo, dentro, p.extra === 'contorno' ? altoMax - 2 * borde : dentro);
    let tocadas = 0, quedan = 0, ya = [];
    relieves = logo.capas.map((c) => {
      const e = engrosarPartes(mover(c.paths, tr.k, tr.dx, tr.dy));
      tocadas += e.tocadas; quedan += e.quedan;
      const limpio = ya.length ? restar(e.paths, ya) : e.paths;
      ya = unir(ya, limpio);
      return { paths:limpio, color:c.color };
    });
    if (quedan) avisos.push(['ojo', 'Hay detalles muy finos para este tamaño. Elige uno mayor o usa la boquilla de 0,25 mm.']);
    else if (tocadas) avisos.push(['ok', 'Engrosamos los detalles finos del logo para que se impriman bien.']);
    if (p.extra === 'circulo') base = [circulo(0, 0, ancho / 2, 96)];
    else if (p.extra === 'cuadro') base = rectRedondo(0, 0, ancho, ancho, 6);
    else {
      const c = conectar(partes(desfasar(ya, borde)).map((x) => x.outer), 4);
      base = c.paths;
      if (c.sueltas > 0) avisos.push(['ok', 'Unimos las partes del logo con la base.']);
    }
    if (p.agujero) base = ponerAnillo(base, 'arriba');
    relieves = relieves.map((r) => ({ paths:cruzar(r.paths, base), color:r.color })).filter((r) => r.paths.length);
    arriba = null;
  }

  total = caja(base);
  if (total.w > CAMA || total.h > CAMA) avisos.push(['ojo', `La pieza mide ${Math.round(total.w)} × ${Math.round(total.h)} mm y no cabe en la cama (${CAMA} mm). Elige un tamaño menor.`]);
  capas.push({ paths:base, z:0, alto:grosor, color:COLORES[p.c1][1], archivo:'base' });
  if (relieves) relieves.forEach((r, i) => capas.push({ paths:r.paths, z:grosor, alto:relieve, color:p.nc === 1 ? COLORES[p.c1][1] : r.propio || p.originales ? r.color : COLORES[p.c2][1], archivo:r.archivo || (p.nc === 2 && p.originales && relieves.length > 1 ? `color-${i + 1}` : 'relieve') }));
  else if (arriba && arriba.length) capas.push({ paths:arriba, z:grosor, alto:relieve, color:COLORES[p.nc === 2 ? p.c2 : p.c1][1], archivo:'letras' });
  const quitados = limitarColores(capas, 4);
  if (quitados) avisos.push(['ok', 'La AD5X imprime hasta 4 colores: juntamos los más parecidos.']);
  const altoTotal = grosor + (capas.length > 1 ? relieve : 0);
  const porPlaca = Math.max(1, Math.floor((CAMA - 6) / (total.w + 4)) * Math.floor((CAMA - 6) / (total.h + 4)), Math.floor((CAMA - 6) / (total.h + 4)) * Math.floor((CAMA - 6) / (total.w + 4)));
  const coloresRelieve = new Set(capas.slice(1).map((c) => c.color)), todos = new Set(capas.map((c) => c.color));
  const cambios = todos.size < 2 ? 0 : coloresRelieve.size < 2 ? 1 : Math.ceil(relieve / COSTOS.capa) * (coloresRelieve.size - 1) + 1;
  return { capas, avisos, medidas:[total.w, total.h, altoTotal], porPlaca, cambios, nColores:todos.size };
}

/* ---------- 3D ---------- */
const vista = $('m3d-vista');
const grupo = new THREE.Group();
let renderer, escena, camara, controles;
try {
  renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  vista.appendChild(renderer.domElement);
  escena = new THREE.Scene();
  camara = new THREE.PerspectiveCamera(32, 1, 1, 3000);
  camara.up.set(0, 1, 0);
  escena.add(new THREE.HemisphereLight(0xffffff, 0x8d8179, 2.1));
  const sol = new THREE.DirectionalLight(0xffffff, 1.5); sol.position.set(-60, 90, 140); escena.add(sol);
  escena.add(grupo);
  controles = new OrbitControls(camara, renderer.domElement);
  controles.enablePan = false; controles.minDistance = 40; controles.maxDistance = 1200;
  controles.addEventListener('change', pintar3D);
  new ResizeObserver(() => { medirVista(); encuadrar(false); }).observe(vista);
} catch (e) {
  if (vista) vista.innerHTML = '<p class="p-6 text-sm text-gray-600">Este navegador no puede mostrar la vista 3D interactiva, pero puedes configurar y descargar tu .3mf igualmente.</p>';
}
function pintar3D() { if (renderer && escena && camara) renderer.render(escena, camara); }
function medirVista() {
  if (!renderer || !vista || !vista.clientWidth || !vista.clientHeight) return;
  renderer.setSize(vista.clientWidth, vista.clientHeight, false);
  camara.aspect = vista.clientWidth / vista.clientHeight;
  camara.updateProjectionMatrix();
  pintar3D();
}
let tamPrevio = 0;
function encuadrar(reiniciarGiro) {
  if (!renderer || !controles || !grupo.children.length) return;
  const box = new THREE.Box3().setFromObject(grupo), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const t = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
  const dist = Math.max(s.y / (2 * t), s.x / (2 * t * (camara.aspect || 1))) * 1.22 + s.z;
  const dir = reiniciarGiro ? new THREE.Vector3(0, -0.42, 0.9) : camara.position.clone().sub(controles.target);
  controles.target.copy(c);
  camara.position.copy(c).add(dir.normalize().multiplyScalar(dist));
  controles.update();
  pintar3D();
}
function volumen(g) {
  const a = g.getAttribute('position'), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < a.count; i += 3) {
    v0.fromBufferAttribute(a, i); v1.fromBufferAttribute(a, i + 1); v2.fromBufferAttribute(a, i + 2);
    v += v0.dot(v1.cross(v2)) / 6;
  }
  return Math.abs(v);
}
function mallas(capas) {
  let vol = 0;
  grupo.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  grupo.clear();
  for (const c of capas) {
    const shapes = partes(CL.Clipper.CleanPolygons(c.paths, 0.004 * SC)).map((x) => {
      const v = (p) => p.map((q) => new THREE.Vector2(q.X / SC, q.Y / SC));
      const s = new THREE.Shape(v(x.outer));
      s.holes = x.holes.map((h) => new THREE.Path(v(h)));
      return s;
    });
    const g = new THREE.ExtrudeGeometry(shapes, { depth:c.alto, bevelEnabled:false });
    vol += volumen(g);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color:c.color, roughness:0.6 }));
    m.position.z = c.z; m.userData.archivo = c.archivo; m.userData.color = c.color;
    grupo.add(m);
  }
  return vol;
}

/* ---------- precio con los costos de Admin ---------- */
let plan = { porPlaca:1, cambios:0, nColores:1 };
function precio(volMm3, cant) {
  const C = COSTOS, cambios = plan.cambios * Math.ceil(cant / plan.porPlaca);
  const pieza = volMm3 / 1000 * C.densidad * C.relleno / 100;
  const g = pieza + cambios * C.cambioG / cant, horas = pieza / C.gHora + cambios * C.cambioMin / 60 / cant;
  const r = window.Cot.calcular({ cant, h:horas, m:0, g, mat:'pla', ext:0, dis:0, prep:C.prepMin, post:C.acabadoMin, nivel:'rec' });
  return { g, horas, costo:r.costo, total:r.total };
}

let volActual = 0, actual = null;
const f1 = (n) => n.toLocaleString('es-VE', { maximumFractionDigits:0 });
const f2 = (n) => n.toLocaleString('es-VE', { minimumFractionDigits:2, maximumFractionDigits:2 });
function pintarPrecio() {
  const hay = volActual > 0;
  ['m3d-enviar','m3d-descargar','m3d-guardar'].forEach((id) => {
    const b = $(id);
    if (b) { b.disabled = !hay; b.classList.toggle('opacity-40', !hay); }
  });
  if (!hay) {
    if ($('m3d-precio')) $('m3d-precio').textContent = '—';
    if ($('m3d-precio-bs')) $('m3d-precio-bs').textContent = '';
    if ($('m3d-peso')) $('m3d-peso').textContent = '';
    actual = null;
    return;
  }
  const cant = P.cant, r = precio(volActual, cant), tasa = getTasa();
  actual = r;
  $('m3d-precio').textContent = '$' + f2(r.total);
  $('m3d-precio-bs').textContent = tasa ? `Bs. ${f2(r.total * tasa)}` : '';
  const g = r.g * cant, min = Math.round(r.horas * cant * 60);
  $('m3d-peso').textContent = `Unos ${f1(Math.max(1, g))} g · ${min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60) + ' min' : min + ' min'} · ${plan.porPlaca === 1 ? 'cabe 1' : 'caben ' + plan.porPlaca} por placa${plan.nColores > 1 ? ' · ' + plan.nColores + ' colores' : ''}`;
}

let primera = true;
async function rehacer() {
  if (!$('m3d-editor') || $('m3d-editor').classList.contains('hidden')) return;
  const fuente = P.tipo === 'logo' ? P.logo || window.LOGO_LAN : P.tipo === 'llavero' ? P.logo : null;
  if (fuente && !window.Logo.listo(fuente)) {
    $('m3d-avisos').innerHTML = aviso('ok', 'Leyendo el logo…');
    try { await window.Logo.preparar(fuente); } catch (e) { mallas([]); volActual = 0; $('m3d-medidas').textContent = ''; $('m3d-avisos').innerHTML = aviso('ojo', e.message); pintar3D(); pintarPrecio(); return; }
    primera = true;
  }
  const r = construir(P);
  const av = $('m3d-avisos');
  if (r.vacio) {
    mallas([]); volActual = 0; $('m3d-medidas').textContent = '';
    av.innerHTML = aviso('ojo', r.vacio);
  } else {
    volActual = mallas(r.capas);
    plan = r;
    const [w, h, z] = r.medidas;
    $('m3d-medidas').textContent = `${f1(w)} × ${f1(h)} × ${z.toLocaleString('es-VE', { maximumFractionDigits:1 })} mm`;
    av.innerHTML = r.avisos.map((a) => aviso(...a)).join('');
    const tam = Math.max(w, h);
    if (primera || Math.abs(tam - tamPrevio) > tamPrevio * 0.06) { medirVista(); encuadrar(primera); tamPrevio = tam; primera = false; }
  }
  pintarPrecio(); ajustarVista(); pintar3D();
}
const aviso = (tipo, txt) => `<li class="flex gap-2 text-[13px] rounded-xl px-3 py-2 border ${tipo === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}"><i class="fa-solid ${tipo === 'ok' ? 'fa-circle-check' : 'fa-triangle-exclamation'} mt-0.5"></i><span>${esc(txt)}</span></li>`;
let espera;
const cambio = (ms = 0) => { clearTimeout(espera); espera = setTimeout(rehacer, ms); };

/* ---------- controles ---------- */
let grupoActivo = 'letra';
function opciones(cont, lista, elegido, alElegir) {
  cont.innerHTML = '';
  lista.forEach(([valor, html, etiqueta]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'opcion'; b.innerHTML = html; b.setAttribute('aria-pressed', String(valor === elegido));
    if (etiqueta) b.setAttribute('aria-label', etiqueta);
    b.onclick = () => { alElegir(valor); pintarControles(); cambio(); };
    cont.appendChild(b);
  });
}
function colores(cont, elegido, alElegir) {
  const x = cont.scrollLeft;
  cont.innerHTML = '';
  COLORES.forEach(([n, hex], i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'color'; b.innerHTML = `<span style="background:${hex}"></span>`; b.title = n; b.setAttribute('aria-label', n); b.setAttribute('aria-pressed', String(i === elegido));
    b.onclick = () => { alElegir(i); pintarControles(); cambio(); };
    cont.appendChild(b);
  });
  cont.scrollLeft = x;
}
function muestraLetra(id) {
  const paths = contornosTexto('Ana', id), b = caja(paths);
  const d = paths.map((p) => 'M' + p.map((q) => `${(q.X / SC - b.x0).toFixed(2)},${(b.y1 - q.Y / SC).toFixed(2)}`).join('L') + 'Z').join('');
  return `<svg viewBox="-1 -1 ${b.w + 2} ${b.h + 2}" class="mx-auto h-5 max-w-full" aria-hidden="true"><path d="${d}" fill="#2c2c2c"/></svg><span class="block text-[13px]">${NOMBRES_LETRA[id]}</span>`;
}
const muestras = Object.fromEntries(Object.keys(NOMBRES_LETRA).map((id) => [id, muestraLetra(id)]));

function pintarControles() {
  const t = PLANTILLAS[P.tipo], esLogo = P.tipo === 'logo';
  $('m3d-titulo').textContent = t.n;
  $('m3d-g-texto').classList.toggle('hidden', esLogo);
  const llavero = P.tipo === 'llavero';
  $('m3d-ll-poner').classList.toggle('hidden', !llavero || !!P.logo);
  $('m3d-ll-quitar').classList.toggle('hidden', !llavero || !P.logo);
  $('m3d-texto').placeholder = llavero && P.logo ? 'Nombre (opcional)' : 'Escribe el texto';
  $('m3d-g-logo').classList.toggle('hidden', !esLogo);
  $('m3d-logo-nombre').textContent = P.logoNombre || 'Subir tu logo';
  $('m3d-etq-c2').textContent = esLogo ? 'Relieve' : llavero && P.logo ? 'Nombre' : 'Letras';
  $('m3d-fila-originales').classList.toggle('hidden', !(esLogo || (llavero && P.logo)));
  $('m3d-originales').checked = P.originales;
  if (esLogo && grupoActivo === 'letra') grupoActivo = 'tamano';
  const chips = [['letra','Letra'],['tamano','Tamaño'],['color','Color'],['extra', { llavero:'Agujero', letrero:'Colgar', topper:'Palitos', logo:'Base' }[P.tipo]],['mas','Más']].filter((c) => !(esLogo && c[0] === 'letra'));
  $('m3d-chips').style.gridTemplateColumns = `repeat(${chips.length},minmax(0,1fr))`;
  $('m3d-chips').innerHTML = '';
  chips.forEach(([id, n]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'opcion !px-1'; b.textContent = n; b.setAttribute('aria-pressed', String(id === grupoActivo));
    b.onclick = () => { grupoActivo = id; pintarControles(); };
    $('m3d-chips').appendChild(b);
  });
  document.querySelectorAll('#module-modelador .m3d-grupo').forEach((g) => {
    g.classList.toggle('activo', g.dataset.g === grupoActivo);
    if (g.dataset.g === 'letra') g.classList.toggle('lg:!hidden', esLogo);
  });
  if (matchMedia('(max-width:1023px)').matches) $('m3d-det-mas').open = true;

  opciones($('m3d-letras'), Object.keys(NOMBRES_LETRA).map((id) => [id, muestras[id], NOMBRES_LETRA[id]]), P.letra, (v) => P.letra = v);
  opciones($('m3d-tamanos'), ['Pequeño','Mediano','Grande'].map((n, i) => [i, `${n}<span class="block text-[13px] text-gray-600 font-normal">${t.anchos[i]} mm</span>`]), P.ancho ? -1 : P.tam, (v) => { P.tam = v; P.ancho = ''; const i = $('m3d-m-ancho'); if (i) i.value = ''; });
  opciones($('m3d-ncolores'), [[1,'Un color'],[2,'Dos colores']], P.nc, (v) => { P.nc = v; if (v === 2 && P.c1 === P.c2) P.c2 = P.c1 === 1 ? 0 : 1; });
  $('m3d-etq-c1').textContent = P.nc === 2 ? 'Base' : 'Color de la pieza';
  $('m3d-fila-c2').classList.toggle('hidden', P.nc !== 2);
  colores($('m3d-color1'), P.c1, (i) => P.c1 = i);
  colores($('m3d-color2'), esLogo && P.originales ? -1 : P.c2, (i) => { P.c2 = i; if (esLogo) P.originales = false; });
  $('m3d-etq-extra').textContent = t.extra[0];
  opciones($('m3d-extra'), t.extra[1], P.extra, (v) => P.extra = v);
  ajustarVista();
}

function ajustarVista() {
  if (!vista) return;
  if (!matchMedia('(max-width:1023px)').matches) { vista.style.height = ''; return; }
  if (!vista.offsetParent) return;
  const arriba = vista.getBoundingClientRect().top;
  const av = $('m3d-avisos')?.offsetHeight || 0;
  const barraH = $('m3d-barra')?.offsetHeight || 0;
  vista.style.height = Math.max(140, innerHeight - arriba - barraH - 6 - (av ? av + 8 : 0)) + 'px';
}
addEventListener('resize', ajustarVista);

function pintarMas() {
  const t = PLANTILLAS[P.tipo];
  const campo = (id, n, ph, txt = false) => `<div class="${txt ? 'col-span-2' : ''}"><label class="etq" for="m3d-m-${id}">${n}</label><input id="m3d-m-${id}" data-k="${id}" class="campo" ${txt ? 'maxlength="30"' : 'inputmode="decimal"'} value="${esc(P[id])}" placeholder="${ph}"></div>`;
  $('m3d-mas').innerHTML = campo('ancho', 'Largo (mm)', t.anchos[P.tam]) + campo('grosor', 'Grosor (mm)', t.grosor) + campo('relieve', 'Relieve (mm)', t.relieve) +
    (P.tipo === 'letrero' ? campo('borde', 'Margen (mm)', t.borde) + campo('linea2', 'Segunda línea', 'Opcional', true) +
      `<label class="col-span-2 flex items-center gap-2 min-h-[44px] text-sm"><input id="m3d-m-marco" type="checkbox" class="w-5 h-5" ${P.marco ? 'checked' : ''}> Marco alrededor</label>`
      : campo('borde', 'Borde (mm)', t.borde)) +
    (P.tipo === 'logo' ? `<label class="col-span-2 flex items-center gap-2 min-h-[44px] text-sm"><input id="m3d-m-agujero" type="checkbox" class="w-5 h-5" ${P.agujero ? 'checked' : ''}> Con agujero para llavero</label>` : '');
  $('m3d-mas').querySelectorAll('input[data-k]').forEach((i) => i.oninput = () => { P[i.dataset.k] = i.value; if (i.dataset.k === 'ancho') pintarControles(); cambio(250); });
  const m = $('m3d-m-marco'); if (m) m.onchange = () => { P.marco = m.checked; cambio(); };
  const a = $('m3d-m-agujero'); if (a) a.onchange = () => { P.agujero = a.checked; primera = true; cambio(); };
}

function abrirEditor(params) {
  P = JSON.parse(JSON.stringify(params));
  grupoActivo = P.tipo === 'logo' ? 'tamano' : 'letra';
  $('m3d-inicio').classList.add('hidden');
  $('m3d-svg').classList.add('hidden');
  $('m3d-editor').classList.remove('hidden');
  $('m3d-texto').value = P.texto;
  $('m3d-cant').value = P.cant;
  $('m3d-det-mas').open = false;
  primera = true;
  scrollTo(0, 0);
  pintarMas();
  pintarControles();
  rehacer();
  requestAnimationFrame(() => { ajustarVista(); medirVista(); encuadrar(true); });
}

function abrirInicio() {
  $('m3d-svg').classList.add('hidden');
  $('m3d-editor').classList.add('hidden');
  $('m3d-inicio').classList.remove('hidden');
  pintarGuardados();
  scrollTo(0, 0);
}

function pintarGuardados() {
  $('m3d-guardados').innerHTML = guardados.length ? guardados.map((d) => `<li class="flex flex-wrap items-center gap-2 py-2" data-id="${d.id}">
    <div class="basis-full sm:basis-0 flex-1 min-w-[160px]"><p class="text-sm font-semibold break-words">${esc(d.nombre)}</p><p class="text-[13px] text-gray-600">${esc(PLANTILLAS[d.p.tipo].n)} · ${esc(d.cliente)}</p></div>
    <button class="btn btn-2" data-a="abrir">Abrir</button><button class="btn btn-2" data-a="duplicar">Duplicar</button>
    <button class="btn btn-2 w-11 !px-0" data-a="borrar" aria-label="Borrar ${esc(d.nombre)}"><i class="fa-solid fa-trash"></i></button></li>`).join('')
    : '<li class="py-3 text-sm text-gray-600">Aún no hay diseños. Elige una plantilla arriba y toca «Guardar diseño».</li>';
}

$('m3d-guardados').onclick = (e) => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = Number(b.closest('li').dataset.id), i = guardados.findIndex((d) => d.id === id), d = guardados[i];
  if (!d) return;
  if (b.dataset.a === 'abrir') return abrirEditor(d.p);
  if (b.dataset.a === 'duplicar') { guardados.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(d)), id:Date.now(), nombre:d.nombre + ' (copia)' }); persistir(); return pintarGuardados(); }
  dialogo('Borrar diseño', `<p>¿Borrar «${esc(d.nombre)}»?</p>`, 'Borrar', () => { guardados.splice(i, 1); persistir(); pintarGuardados(); });
};

function dialogo(titulo, html, accion, alAceptar) {
  $('dlg-3d-titulo').textContent = titulo;
  $('dlg-3d-cuerpo').innerHTML = html;
  $('dlg-3d-pie').innerHTML = accion ? '<button class="btn btn-2" data-cerrar>Cancelar</button><button class="btn btn-1" id="dlg-3d-ok"></button>' : '<button class="btn btn-1" data-cerrar>Entendido</button>';
  if (accion) { $('dlg-3d-ok').textContent = accion; $('dlg-3d-ok').onclick = () => { $('dlg-3d').close(); alAceptar(); }; }
  $('dlg-3d').showModal();
}
$('dlg-3d').addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]') || e.target === $('dlg-3d')) $('dlg-3d').close(); });

const nombrePieza = () => P.tipo === 'logo' ? (P.logoNombre || 'Lan Estudio').replace(/\.\w+$/, '') : P.texto.trim() || (P.logoNombre || '').replace(/\.\w+$/, '');

$('m3d-enviar').onclick = () => {
  if (!actual || !actual.total) return;
  const coloresTxt = (P.tipo === 'logo' || (P.tipo === 'llavero' && P.logo)) && P.nc === 2 && P.originales
    ? 'colores del logo'
    : COLORES[P.c1][0] + (P.nc === 2 ? ' y ' + COLORES[P.c2][0] : '');
  const desc = `Impresión 3D: ${PLANTILLAS[P.tipo].n} «${nombrePieza()}» (${$('m3d-medidas').textContent} · ${coloresTxt})`;
  if (typeof window.agregarItemDesde3D === 'function') {
    window.agregarItemDesde3D({
      tipo: 'Modelado 3D',
      nombre: desc,
      cant: P.cant,
      costoTotal: actual.costo,
      precioTotal: actual.total,
      cerrarCalc: false
    });
  }
  if (typeof window.switchTab === 'function') window.switchTab('cotizador');
};

$('m3d-descargar').onclick = async () => {
  const base = (PLANTILLAS[P.tipo].n.split(' ')[0] + '-' + nombrePieza()).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pieza-3d';
  const grupos = new Map();
  for (const m of grupo.children) {
    const suelta = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const pos = Float32Array.from(suelta.getAttribute('position').array);
    for (let i = 2; i < pos.length; i += 3) pos[i] += m.position.z;
    const clave = m.userData.color;
    if (!grupos.has(clave)) grupos.set(clave, { n:m.userData.archivo, l:[] });
    grupos.get(clave).l.push(pos);
  }
  const pts = [...grupos].map(([color, { n, l }]) => ({ nombre:grupos.size === 1 ? 'pieza' : n, color, listas:l }));
  const pieza = base + '.3mf';
  try {
    let archivo = window.Cot.tresmf(pts, base, COSTOS.cama), nombre = pieza;
    if (window.Cot.enVisor) { archivo = window.Cot.zip([[pieza, new Uint8Array(await archivo.arrayBuffer())]]); nombre = base + '.zip'; }
    if (await window.Cot.bajar(nombre, archivo)) {
      dialogo('Archivo listo', `<p>Se descargó <b class="break-all">${esc(nombre)}</b>.</p><p>La pieza va armada${pts.length > 1 ? `, con ${pts.length} colores separados` : ''}. Ábrela en Flash Studio, elige tus filamentos y revisa las medidas antes de imprimir.</p>`);
    }
  } catch (e) { dialogo('No se pudo descargar', `<p>${esc(e.message)}</p>`); }
};

$('m3d-guardar').onclick = () => {
  const clientesDB = typeof window.getClientesLAN === 'function' ? window.getClientesLAN() : [];
  const nombres = ['Cliente General', ...new Set(clientesDB.map((c) => c.nombre).filter(Boolean))];
  const opts = nombres.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  dialogo('Guardar diseño', `<label class="etq" for="m3d-n-dis">Nombre del diseño</label><input id="m3d-n-dis" class="campo" maxlength="40" value="${esc(PLANTILLAS[P.tipo].n.split(' ')[0] + ' ' + nombrePieza())}"><label class="etq mt-2" for="m3d-n-cli">Cliente</label><select id="m3d-n-cli" class="campo">${opts}</select>`, 'Guardar', () => {
    guardados.unshift({ id:Date.now(), nombre:$('m3d-n-dis').value.trim() || 'Sin nombre', cliente:$('m3d-n-cli').value, p:JSON.parse(JSON.stringify(P)) });
    persistir();
    dialogo('Diseño guardado', '<p>Lo encuentras en «Diseños guardados», tocando «Cambiar».</p>');
  });
};

$('m3d-originales').onchange = (e) => { P.originales = e.target.checked; pintarControles(); cambio(); };
$('m3d-texto').oninput = (e) => { P.texto = e.target.value; cambio(250); };
const ponerCant = (n) => { P.cant = Math.max(1, Math.min(999, Math.round(n) || 1)); $('m3d-cant').value = P.cant; pintarPrecio(); };
$('m3d-menos').onclick = () => ponerCant(P.cant - 1);
$('m3d-mas-uno').onclick = () => ponerCant(P.cant + 1);
$('m3d-cant').onchange = (e) => ponerCant(Number(e.target.value));
$('m3d-centrar').onclick = () => encuadrar(true);
$('m3d-volver').onclick = abrirInicio;
$('m3d-volver-movil').onclick = abrirInicio;
$('m3d-reiniciar').onclick = () => dialogo('Volver a empezar', '<p>Se borran tus cambios y vuelven los diseños de ejemplo.</p>', 'Volver a empezar', () => { guardados = DEMO(); persistir(); pintarGuardados(); });

async function tomarArchivo(e) {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return null;
  if (f.size > 12e6) { dialogo('Archivo muy grande', '<p>Usa una imagen de menos de 12 MB.</p>'); return null; }
  try {
    const src = await window.Logo.reducir(await window.Logo.archivoASrc(f));
    await window.Logo.preparar(src);
    return { src, nombre:f.name };
  } catch (err) {
    dialogo('No pudimos usar ese archivo', `<p>${esc(err.message)}</p><p>Prueba con un PNG o JPG del logo sobre fondo blanco o transparente.</p>`);
    return null;
  }
}
function ponerLogo(l) { P.logo = l.src; P.logoNombre = l.nombre; P.originales = true; primera = true; pintarControles(); cambio(); }
$('m3d-logo-archivo').onchange = async (e) => { const l = await tomarArchivo(e); if (l) ponerLogo(l); };
$('m3d-ll-archivo').onchange = async (e) => {
  const l = await tomarArchivo(e);
  if (!l) return;
  if (P.texto === PLANTILLAS.llavero.texto) { P.texto = ''; $('m3d-texto').value = ''; }
  ponerLogo(l);
};
$('m3d-ll-quitar').onclick = () => { P.logo = null; P.logoNombre = ''; primera = true; pintarControles(); cambio(); };

/* conversor a SVG */
let conv = null;
function pintarSVG() {
  ['m3d-svg-bajar', 'm3d-svg-llavero', 'm3d-svg-relieve'].forEach((id) => {
    const b = $(id);
    if (b) { b.disabled = !conv; b.classList.toggle('opacity-40', !conv); }
  });
  if (!conv) return;
  const res = window.Logo.listo(conv.src);
  conv.svg = window.Logo.aSVG(res);
  $('m3d-svg-antes').src = conv.src;
  $('m3d-svg-despues').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(conv.svg);
  $('m3d-svg-colores').innerHTML = res.capas.map((c) => `<span class="flex items-center gap-1 bg-white border border-[#e8dbd3] rounded-lg px-2 py-1"><span class="w-4 h-4 rounded border border-gray-300" style="background:${c.color}"></span>${c.color.toUpperCase()}</span>`).join('');
  $('m3d-svg-estado').textContent = res.foto ? 'Parece una foto: el resultado tendrá muchos trozos. Funciona mejor un logo de colores planos.' : `${conv.nombre}: ${res.capas.length} ${res.capas.length === 1 ? 'color' : 'colores'}. Revisa que se vea igual.`;
}
async function abrirSVG() {
  $('m3d-inicio').classList.add('hidden');
  $('m3d-editor').classList.add('hidden');
  $('m3d-svg').classList.remove('hidden');
  scrollTo(0, 0);
  if (!conv) {
    $('m3d-svg-estado').textContent = 'Leyendo el logo…';
    await window.Logo.preparar(window.LOGO_LAN);
    conv = { src:window.LOGO_LAN, nombre:'Lan Estudio (ejemplo)' };
  }
  pintarSVG();
}
$('m3d-ir-svg').onclick = abrirSVG;
$('m3d-svg-volver').onclick = () => abrirInicio();
$('m3d-svg-archivo').onchange = async (e) => { $('m3d-svg-estado').textContent = 'Convirtiendo…'; const l = await tomarArchivo(e); if (l) conv = l; pintarSVG(); };
const limpio = (s) => s.replace(/\.\w+$/, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'logo';
$('m3d-svg-bajar').onclick = async () => {
  const nombre = limpio(conv.nombre.replace(' (ejemplo)', '')) + '.svg';
  try {
    if (await window.Cot.bajar(nombre, new Blob([conv.svg], { type:'image/svg+xml' }))) {
      dialogo('SVG listo', `<p>Se descargó <b class="break-all">${esc(nombre)}</b>.</p>`);
    }
  } catch (err) { dialogo('No se pudo descargar', `<p>${esc(err.message)}</p>`); }
};
const usarEn = (tipo) => { $('m3d-svg').classList.add('hidden'); abrirEditor(nuevo(tipo, { logo:conv.src, logoNombre:conv.nombre.replace(' (ejemplo)', ''), texto:'' })); };
$('m3d-svg-llavero').onclick = () => usarEn('llavero');
$('m3d-svg-relieve').onclick = () => usarEn('logo');

$('m3d-plantillas').innerHTML = Object.entries(PLANTILLAS).map(([id, t]) => `<button class="tarjeta p-3 flex flex-col items-center gap-2 hover:border-[#9a6f5a] min-h-[140px]" data-t="${id}"><svg viewBox="0 0 120 80" class="w-full max-w-[200px]" aria-hidden="true">${t.dib}</svg><span class="text-sm font-bold text-center">${t.n}</span></button>`).join('');
$('m3d-plantillas').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) abrirEditor(nuevo(b.dataset.t)); };

function onTabShow() {
  if (!$('m3d-editor').classList.contains('hidden')) {
    requestAnimationFrame(() => { ajustarVista(); medirVista(); encuadrar(false); pintarPrecio(); });
  } else if ($('m3d-svg').classList.contains('hidden')) {
    abrirInicio();
  }
}

pintarGuardados();
window.Lan3D = { onTabShow, pintarPrecio, rehacer, abrirInicio, abrirEditor, abrirSVG, construir, nuevo, precio };
