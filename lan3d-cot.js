// Motor de cotización 3D, lector de laminador (.gcode / .3mf), exportador .3mf y parámetros Admin 3D
(() => {
  const $ = (id) => document.getElementById(id);
  const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const numComa = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const f2 = (n) => Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const FABRICA = {
    pla: 25, petg: 28, tpu: 38, placf: 35, petgcf: 40,
    cambioG: 0.4, cambioMin: 1, capa: 0.2,
    vatios: 150, desgaste: 0.5, kwh: 0.1, hora: 4,
    fallos: 8, generales: 5, ganancia: 50, minHora: 3, urgencia: 30, redondeo: 0.5,
    cama: 220, gHora: 12, relleno: 75, densidad: 1.24, prepMin: 10, acabadoMin: 3
  };
  const guardadoLocal = leer('lan-3d-costos') || leer('lan-ej-costos') || {};
  const COSTOS = Object.assign({}, FABRICA, guardadoLocal);
  const MATERIALES = [['pla', 'PLA'], ['petg', 'PETG'], ['tpu', 'TPU 95A'], ['placf', 'PLA-CF'], ['petgcf', 'PETG-CF']];
  const redondear = (x) => (COSTOS.redondeo > 0 ? Math.ceil(x / COSTOS.redondeo - 1e-9) * COSTOS.redondeo : Math.round(x * 100) / 100);

  function calcular(p) {
    const C = COSTOS;
    const cant = Math.max(1, Math.round(numComa(p.cant)) || 1);
    const horas = numComa(p.h) + numComa(p.m) / 60;
    const g = numComa(p.g);
    const material = g / 1000 * C[p.mat] * cant;
    const maquina = horas * C.desgaste * cant;
    const luz = C.vatios / 1000 * horas * C.kwh * cant;
    const fallos = C.fallos / 100 * (material + maquina + luz);
    const tiempo = (numComa(p.dis) + numComa(p.prep) + numComa(p.post) * cant) / 60 * C.hora;
    const extras = numComa(p.ext) * cant;
    const sub = material + maquina + luz + fallos + tiempo + extras;
    const generales = sub * C.generales / 100;
    const costo = sub + generales;
    const gan = costo * C.ganancia / 100;
    const ajuste = p.minOn ? Math.max(0, C.minHora * horas * cant - (material + maquina + luz + fallos) * (1 + C.ganancia / 100)) : 0;
    const rec = costo + gan + ajuste;
    const niveles = { min: Math.max(costo * 1.15, costo + ajuste), rec, urg: rec * (1 + C.urgencia / 100) };
    const totales = {};
    for (const k in niveles) totales[k] = costo > 0 && (g > 0 || horas > 0) ? redondear(niveles[k]) : 0;
    return { cant, horas, g, material, maquina, luz, fallos, tiempo, extras, generales, costo, ajuste, totales, total: totales[p.nivel || 'rec'] };
  }

  /* ---------- lectura de archivos del laminador ---------- */
  function parseDur(s) {
    if (!s) return null;
    let h = 0, ok = false;
    const re = /(\d+(?:\.\d+)?)\s*(d|h|m|s)/gi;
    let m;
    while ((m = re.exec(s))) {
      ok = true;
      const v = +m[1];
      const u = m[2].toLowerCase();
      h += u === 'd' ? v * 24 : u === 'h' ? v : u === 'm' ? v / 60 : v / 3600;
    }
    return ok ? h : null;
  }

  function parseGcode(t) {
    let grams = null, hours = null, types = [], per = [];
    let m = t.match(/;\s*total filament weight \[g\]\s*[:=]\s*([\d.]+)/i);
    if (m) grams = +m[1];
    m = t.match(/;\s*filament used \[g\]\s*=\s*([\d.,\s]+)/i);
    if (m) {
      per = m[1].split(',').map((x) => +x.trim()).filter((x) => isFinite(x));
      if (grams == null) grams = per.reduce((a, b) => a + b, 0);
    }
    m = t.match(/;\s*total estimated time:\s*([^;\n]+)/i)
      || t.match(/;\s*estimated printing time(?: \(normal mode\))?\s*=\s*([^\n]+)/i)
      || t.match(/;\s*model printing time:\s*([^;\n]+)/i);
    if (m) hours = parseDur(m[1]);
    if (hours == null) { m = t.match(/;TIME:(\d+)/); if (m) hours = +m[1] / 3600; }
    if (grams == null) { m = t.match(/;Filament used:\s*([\d.]+)m/i); if (m) grams = +m[1] * 2.98; }
    m = t.match(/;\s*filament_type\s*=\s*([^\n]+)/i);
    if (m) types = m[1].split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    return { grams, hours, types, per };
  }

  async function unzip(buf, want) {
    const dv = new DataView(buf);
    let e = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    }
    if (e < 0) throw new Error('zip');
    const n = dv.getUint16(e + 10, true);
    let o = dv.getUint32(e + 16, true);
    const dec = new TextDecoder();
    const out = {};
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(o, true) !== 0x02014b50) break;
      const meth = dv.getUint16(o + 10, true);
      const cs = dv.getUint32(o + 20, true);
      const nl = dv.getUint16(o + 28, true);
      const xl = dv.getUint16(o + 30, true);
      const cl = dv.getUint16(o + 32, true);
      const lo = dv.getUint32(o + 42, true);
      const name = dec.decode(new Uint8Array(buf, o + 46, nl));
      o += 46 + nl + xl + cl;
      if (!want(name)) continue;
      const lnl = dv.getUint16(lo + 26, true);
      const lxl = dv.getUint16(lo + 28, true);
      const data = new Uint8Array(buf, lo + 30 + lnl + lxl, cs);
      out[name] = meth === 0
        ? dec.decode(data)
        : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return out;
  }

  async function leerLaminado(file) {
    const nm = file.name.toLowerCase();
    let r = null;
    if (nm.endsWith('.bgcode')) throw new Error('Los .bgcode no se pueden leer. Exporta en .gcode normal.');
    if (nm.endsWith('.3mf')) {
      const files = await unzip(await file.arrayBuffer(), (n) => /slice_info\.config$/i.test(n) || /\.gcode$/i.test(n));
      const si = Object.keys(files).find((n) => /slice_info\.config$/i.test(n));
      if (si) {
        const x = new DOMParser().parseFromString(files[si], 'text/xml');
        let s = 0, g = 0;
        const ty = {};
        x.querySelectorAll('plate').forEach((pl) => {
          pl.querySelectorAll(':scope>metadata').forEach((md) => {
            const k = md.getAttribute('key'), v = +md.getAttribute('value');
            if (k === 'prediction' && isFinite(v)) s += v;
            if (k === 'weight' && isFinite(v)) g += v;
          });
          pl.querySelectorAll('filament').forEach((fi) => {
            const t = fi.getAttribute('type') || '', u = +(fi.getAttribute('used_g') || 0);
            if (u > 0) ty[t] = (ty[t] || 0) + u;
          });
        });
        if (s > 0 || g > 0) r = { grams: g || null, hours: s ? s / 3600 : null, types: Object.keys(ty) };
      }
      if (!r) {
        const gk = Object.keys(files).find((n) => /\.gcode$/i.test(n));
        if (gk) r = parseGcode(files[gk]);
      }
      if (!r) throw new Error('Este .3mf no está laminado. En el laminador usa "Exportar archivo de placa laminada".');
    } else {
      const head = await file.slice(0, 400000).text();
      const tail = file.size > 400000 ? await file.slice(file.size - 400000).text() : '';
      r = parseGcode(head + '\n' + tail);
    }
    if (r.grams == null && r.hours == null) throw new Error('No encontré peso ni tiempo en ese archivo. Escríbelos a mano.');
    return r;
  }

  /* ---------- tasa BCV desde el sistema principal ---------- */
  const tasa = () => {
    if (typeof window.getTasaBCV === 'function') return numComa(window.getTasaBCV());
    return numComa($('bcv-rate-input')?.value);
  };

  /* ---------- formulario Cotizador -> Impresión 3D ---------- */
  const F = { nombre: 'Soporte de cámara', cant: '1', h: '6', m: '0', g: '120', mat: 'pla', ext: '0', dis: '0', prep: '10', post: '10', minOn: false, nivel: 'rec' };

  function pintarCalculo() {
    const resEl = $('i3d-resultado');
    if (!resEl) return;
    const r = calcular(F);
    const filas = [
      ['Material', r.material],
      ['Desgaste de máquina', r.maquina],
      ['Luz', r.luz],
      ['Margen por fallos', r.fallos],
      ['Tu tiempo', r.tiempo],
      ['Extras', r.extras],
      ['Gastos generales', r.generales]
    ].filter((x) => x[1] > 0).map(([n, v]) => `<div class="flex justify-between"><span class="text-gray-600">${n}</span><span>$${f2(v)}</span></div>`).join('');

    const tBCV = tasa();
    resEl.innerHTML = r.total
      ? `${filas}<div class="flex justify-between border-t border-[#e8dbd3] pt-1 font-semibold"><span>Costo</span><span>$${f2(r.costo)}</span></div><div class="flex justify-between text-base font-bold text-[#b88a73]"><span>Precio</span><span>$${f2(r.total)}</span></div>${tBCV ? `<p class="text-right text-[12px] text-gray-600">Bs. ${f2(r.total * tBCV)}</p>` : ''}`
      : '<p class="text-gray-600">Escribe el peso o las horas, o sube el archivo del laminador.</p>';

    document.querySelectorAll('#calc-impresion3d [data-nivel]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.nivel === F.nivel));
      const sp = b.querySelector('span');
      if (sp) sp.textContent = r.totales[b.dataset.nivel] ? '$' + f2(r.totales[b.dataset.nivel]) : '—';
    });
    const btnAdd = $('i3d-agregar');
    if (btnAdd) {
      btnAdd.disabled = !r.total;
      btnAdd.classList.toggle('opacity-40', !r.total);
    }
  }

  const pintarForm = () => {
    for (const k in F) {
      const e = $('i3d-' + k);
      if (e) {
        if (e.type === 'checkbox') e.checked = F[k];
        else e.value = F[k];
      }
    }
    pintarCalculo();
  };

  async function usarArchivo(file) {
    const aviso = $('i3d-archivo-estado');
    if (aviso) aviso.textContent = 'Leyendo ' + file.name + '…';
    try {
      const r = await leerLaminado(file);
      if (r.hours != null) { const min = Math.round(r.hours * 60); F.h = String(Math.floor(min / 60)); F.m = String(min % 60); }
      if (r.grams != null) F.g = String(Math.round(r.grams * 100) / 100);
      const t = (r.types[0] || '').toUpperCase();
      const m = MATERIALES.find(([, n]) => n.toUpperCase() === t) || MATERIALES.find(([, n]) => t && n.toUpperCase().startsWith(t));
      if (m) F.mat = m[0];
      F.nombre = file.name.replace(/\.(gcode\.3mf|gcode|gco|3mf)$/i, '').replace(/[_-]+/g, ' ');
      if (aviso) aviso.textContent = `Leído ${file.name}. Revisa que esté bien.`;
      pintarForm();
    } catch (e) {
      if (aviso) aviso.textContent = e.message === 'zip' ? 'No pude abrir el archivo. ¿Es un .3mf válido?' : e.message;
    }
  }

  /* ---------- Admin · Impresión 3D ---------- */
  const CAMPOS = [
    ['pla', 'PLA ($ por kilo)'],
    ['petg', 'PETG ($ por kilo)'],
    ['tpu', 'TPU 95A ($ por kilo)'],
    ['placf', 'PLA-CF ($ por kilo)'],
    ['petgcf', 'PETG-CF ($ por kilo)'],
    ['vatios', 'Consumo de la impresora (W)'],
    ['desgaste', 'Desgaste ($ por hora)'],
    ['kwh', 'Luz ($ por kWh)'],
    ['hora', 'Hora de trabajo ($)'],
    ['fallos', 'Margen por fallos (%)'],
    ['generales', 'Gastos generales (%)'],
    ['ganancia', 'Ganancia (%)'],
    ['minHora', 'Mínimo por hora de máquina ($)'],
    ['urgencia', 'Recargo por urgencia (%)'],
    ['redondeo', 'Redondear a ($)'],
    ['cama', 'Tamaño de la cama (mm)'],
    ['gHora', 'Gramos que imprime por hora'],
    ['relleno', 'Relleno para estimar (%)'],
    ['cambioG', 'Purga por cambio de color (g)'],
    ['cambioMin', 'Minutos por cambio de color'],
    ['capa', 'Altura de capa (mm)']
  ];

  function guardarCostos() {
    escribir('lan-3d-costos', COSTOS);
    try {
      if (typeof db !== 'undefined' && typeof usuarioRol !== 'undefined' && usuarioRol === 'admin') {
        db.collection('config').doc('impresion3d').set({ ...COSTOS, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
      }
    } catch (e) {}
  }

  async function cargarCostosCloud() {
    try {
      if (typeof db === 'undefined') return;
      const doc = await db.collection('config').doc('impresion3d').get();
      if (doc.exists) {
        const d = doc.data() || {};
        for (const [k] of CAMPOS) {
          if (typeof d[k] === 'number' && isFinite(d[k])) COSTOS[k] = d[k];
        }
        if (typeof d.densidad === 'number') COSTOS.densidad = d.densidad;
        if (typeof d.prepMin === 'number') COSTOS.prepMin = d.prepMin;
        if (typeof d.acabadoMin === 'number') COSTOS.acabadoMin = d.acabadoMin;
        escribir('lan-3d-costos', COSTOS);
        pintarCostos();
        pintarCalculo();
        window.Lan3D?.pintarPrecio?.();
      }
    } catch (e) {}
  }

  function pintarCostos() {
    const cont = $('adm-3d-campos');
    if (!cont) return;
    cont.innerHTML = CAMPOS.map(([k, n]) =>
      `<div><label class="etq" for="c3d-${k}">${n}</label><input id="c3d-${k}" data-c="${k}" class="campo" inputmode="decimal" value="${COSTOS[k]}"></div>`
    ).join('');
  }

  /* ---------- descarga .3mf / .zip ---------- */
  const TABLA = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (d) => {
    let c = 0xffffffff;
    for (let i = 0; i < d.length; i++) c = TABLA[(c ^ d[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  function zip(archivos) {
    const partes = [], dir = [];
    let pos = 0;
    const cab = (campos) => {
      const b = new DataView(new ArrayBuffer(campos.reduce((s, c) => s + c[0], 0)));
      let o = 0;
      for (const [n, v] of campos) {
        if (n === 2) b.setUint16(o, v, true);
        else b.setUint32(o, v, true);
        o += n;
      }
      return new Uint8Array(b.buffer);
    };
    for (const [nombre, datos] of archivos) {
      const n = new TextEncoder().encode(nombre), crc = crc32(datos);
      const local = cab([[4, 0x04034b50], [2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5a21], [4, crc], [4, datos.length], [4, datos.length], [2, n.length], [2, 0]]);
      partes.push(local, n, datos);
      dir.push(cab([[4, 0x02014b50], [2, 20], [2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5a21], [4, crc], [4, datos.length], [4, datos.length], [2, n.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n);
      pos += local.length + n.length + datos.length;
    }
    const largoDir = dir.reduce((s, x) => s + x.length, 0);
    const fin = cab([[4, 0x06054b50], [2, 0], [2, 0], [2, archivos.length], [2, archivos.length], [4, largoDir], [4, pos], [2, 0]]);
    return new Blob([...partes, ...dir, fin], { type: 'application/zip' });
  }

  function tresmf(partes, titulo, cama) {
    const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[c]));
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of partes) for (const l of p.listas) for (let i = 0; i < l.length; i++) {
      const k = i % 3;
      if (l[i] < min[k]) min[k] = l[i];
      if (l[i] > max[k]) max[k] = l[i];
    }
    const mallas = partes.map((p, n) => {
      const indice = new Map(), vertices = [], triangulos = [];
      const punto = (l, i) => {
        const x = l[i].toFixed(4), y = l[i + 1].toFixed(4), z = l[i + 2].toFixed(4), clave = x + ' ' + y + ' ' + z;
        let v = indice.get(clave);
        if (v === undefined) { v = vertices.length; indice.set(clave, v); vertices.push(`<vertex x="${x}" y="${y}" z="${z}"/>`); }
        return v;
      };
      for (const l of p.listas) for (let i = 0; i < l.length; i += 9) {
        const a = punto(l, i), b = punto(l, i + 3), c = punto(l, i + 6);
        if (a !== b && b !== c && a !== c) triangulos.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
      }
      return `<object id="${n + 2}" type="model" name="${xml(p.nombre)}" pid="1" pindex="${n}"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangulos.join('')}</triangles></mesh></object>`;
    });
    const todo = partes.length + 2;
    const mover = [cama / 2 - (min[0] + max[0]) / 2, cama / 2 - (min[1] + max[1]) / 2, -min[2]].map((v) => v.toFixed(4)).join(' ');
    const modelo = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="es" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
      `<metadata name="Title">${xml(titulo)}</metadata><resources>` +
      `<basematerials id="1">${partes.map((p) => `<base name="${xml(p.nombre)}" displaycolor="${xml(p.color.toUpperCase())}"/>`).join('')}</basematerials>` +
      mallas.join('') +
      `<object id="${todo}" type="model" name="${xml(titulo)}"><components>${partes.map((p, n) => `<component objectid="${n + 2}"/>`).join('')}</components></object>` +
      `</resources><build><item objectid="${todo}" transform="1 0 0 0 1 0 0 0 1 ${mover}"/></build></model>`;
    const ajustes = `<?xml version="1.0" encoding="UTF-8"?>\n<config><object id="${todo}"><metadata key="name" value="${xml(titulo)}"/><metadata key="extruder" value="1"/>` +
      partes.map((p, n) => `<part id="${n + 2}" subtype="normal_part"><metadata key="name" value="${xml(p.nombre)}"/><metadata key="extruder" value="${n + 1}"/></part>`).join('') + '</object></config>';
    const tipos = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    const bytes = (s) => new TextEncoder().encode(s);
    return zip([['[Content_Types].xml', bytes(tipos)], ['_rels/.rels', bytes(rels)], ['3D/3dmodel.model', bytes(modelo)], ['Metadata/model_settings.config', bytes(ajustes)]]);
  }

  async function bajar(nombre, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  }

  let iniciado = false;
  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    const matSel = $('i3d-mat');
    if (matSel) matSel.innerHTML = MATERIALES.map(([id, n]) => `<option value="${id}">${n}</option>`).join('');
    for (const k in F) {
      const e = $('i3d-' + k);
      if (!e) continue;
      e.addEventListener('input', () => { F[k] = e.type === 'checkbox' ? e.checked : e.value; pintarCalculo(); });
      if (e.type === 'checkbox' || e.tagName === 'SELECT') {
        e.addEventListener('change', () => { F[k] = e.type === 'checkbox' ? e.checked : e.value; pintarCalculo(); });
      }
    }
    document.querySelectorAll('#calc-impresion3d [data-nivel]').forEach((b) => {
      b.onclick = () => { F.nivel = b.dataset.nivel; pintarCalculo(); };
    });
    const arch = $('i3d-archivo');
    if (arch) arch.onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) usarArchivo(f); };
    const ej = $('i3d-ejemplo');
    if (ej) ej.onclick = () => usarArchivo(new File(['; total estimated time: 2h 41m 10s\n; total filament weight [g] : 54.3\n; filament_type = PETG\nG28\n'], 'maceta-de-prueba.gcode'));
    const add = $('i3d-agregar');
    if (add) {
      add.onclick = () => {
        const r = calcular(F);
        if (!r.total) return;
        const hInt = Math.floor(r.horas);
        const mInt = Math.round((r.horas % 1) * 60);
        const matNombre = (MATERIALES.find((m) => m[0] === F.mat) || ['', 'PLA'])[1];
        const desc = `Impresión 3D: ${F.nombre.trim() || 'Pieza'} (${f2(r.g)} g · ${hInt}h ${mInt}m · ${matNombre})`;
        if (typeof window.agregarItemDesde3D === 'function') {
          window.agregarItemDesde3D({
            tipo: 'Impresión 3D',
            nombre: desc,
            cant: r.cant,
            costoTotal: r.costo,
            precioTotal: r.total,
            cerrarCalc: true
          });
        }
      };
    }

    pintarCostos();
    const admCampos = $('adm-3d-campos');
    if (admCampos) {
      admCampos.addEventListener('input', (e) => {
        const k = e.target.dataset.c;
        if (!k) return;
        const n = numComa(e.target.value);
        if (!n && !['redondeo', 'fallos', 'generales', 'ganancia', 'urgencia', 'minHora'].includes(k)) return;
        COSTOS[k] = n;
        guardarCostos();
        pintarCalculo();
        window.Lan3D?.pintarPrecio?.();
        window.Lan3D?.rehacer?.();
      });
    }
    const fab = $('adm-3d-fabrica');
    if (fab) {
      fab.onclick = () => {
        Object.assign(COSTOS, FABRICA);
        guardarCostos();
        pintarCostos();
        pintarCalculo();
        window.Lan3D?.pintarPrecio?.();
        window.Lan3D?.rehacer?.();
        if (typeof window.mostrarNotificacion === 'function') window.mostrarNotificacion('Parámetros 3D restaurados.');
      };
    }
    pintarForm();
  }

  window.Cot = { COSTOS, calcular, redondear, iniciar, pintarCalculo, pintarCostos, cargarCostosCloud, zip, tresmf, enVisor: false, bajar, leerLaminado };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
