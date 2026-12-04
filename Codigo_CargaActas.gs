/**
 * URBANO · Carga de actas y compromisos desde el Dashboard Comercial
 * Pegar en: Google Sheets (Consolidado Personal) → Extensiones → Apps Script
 *
 * Recibe las actas leídas en el sitio y:
 *   1) agrega cada acta como fila nueva en "Consolidado actividades"
 *   2) agrega sus compromisos como filas nuevas en "Consolidado compromisos"
 * Evita duplicados y deja un registro en la hoja "Registro de cargas".
 * No envía correos.
 */
const HOJA_ACTAS = 'Consolidado actividades';
const HOJA_COMP = 'Consolidado compromisos';
const HOJA_REGISTRO = 'Registro de cargas';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const datos = JSON.parse(e.postData.contents);
    if (datos.accion !== 'agregarActas') return salida({ ok: false, error: 'Solicitud no válida' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const r1 = agregarFilas(ss, HOJA_ACTAS, 'CODIGO', datos.actas || [],
      a => clave([a['CLIENTE/SHIPPER'], fechaTxt(a['FECHA']), String(a['HORA'] || '').replace(/[^0-9]/g, '').slice(0, 4)]),
      f => clave([f['CLIENTE/SHIPPER'], fechaTxt(f['FECHA']), String(f['HORA'] || '').replace(/[^0-9]/g, '').slice(0, 4)]));

    const r2 = agregarFilas(ss, HOJA_COMP, 'TIPO DE COMPROMISO', datos.compromisos || [],
      c => clave([c['SHIPPER'], fechaTxt(c['FECHA DE EMISION']), String(c['GESTION REQUERIDA'] || '').slice(0, 60)]),
      f => clave([f['SHIPPER'], fechaTxt(f['FECHA DE EMISION']), String(f['GESTION REQUERIDA'] || '').slice(0, 60)]));

    registrar(ss, r1.agregadas, r1.duplicadas.length, r2.agregadas, r2.duplicadas.length, datos.origen || '');
    return salida({ ok: true, agregadas: r1.agregadas, duplicadas: r1.duplicadas, compAgregados: r2.agregadas, compDuplicados: r2.duplicadas });
  } catch (err) {
    return salida({ ok: false, error: String(err) });
  } finally { lock.releaseLock(); }
}

function doGet() { return salida({ ok: true, mensaje: 'Servicio de carga de actas y compromisos activo' }); }

/** Agrega filas debajo de la última fila con datos, ubicando cada valor por el nombre de su columna. */
function agregarFilas(ss, nombreHoja, colClave, filas, claveNueva, claveExistente) {
  const res = { agregadas: 0, duplicadas: [] };
  if (!filas.length) return res;
  const hoja = ss.getSheetByName(nombreHoja);
  if (!hoja) throw new Error('No existe la hoja "' + nombreHoja + '"');
  const nCol = hoja.getLastColumn();
  const cab = hoja.getRange(1, 1, 10, nCol).getDisplayValues();
  const filaCab = cab.findIndex(f => f.some(c => norm(c) === norm(colClave)));
  if (filaCab < 0) throw new Error('No encontré los encabezados de "' + nombreHoja + '"');
  const enc = cab[filaCab].map(norm);
  const primera = filaCab + 2, ult = Math.max(hoja.getLastRow(), primera - 1);

  // existentes (para no duplicar) y última fila con datos reales
  const existentes = new Set(); let fila = primera - 1;
  if (ult >= primera) {
    hoja.getRange(primera, 1, ult - primera + 1, nCol).getDisplayValues().forEach((v, k) => {
      const obj = {}; enc.forEach((h, i) => obj[h] = v[i]);
      const llena = colsClave(nombreHoja).some(h => String(obj[norm(h)] || '').trim());
      if (llena) { fila = primera + k; existentes.add(claveExistente(objNorm(obj))); }
    });
  }

  filas.forEach((f, i) => {
    const k = claveNueva(f);
    if (existentes.has(k)) { res.duplicadas.push({ i: i }); return; }
    existentes.add(k); fila++;
    const rango = hoja.getRange(fila, 1, 1, nCol), valores = rango.getValues()[0], formulas = rango.getFormulas()[0];
    Object.keys(f).forEach(n => {
      const c = enc.indexOf(norm(n)); if (c < 0 || formulas[c]) return;   // no pisa columnas con fórmulas
      let v = f[n]; const d = aFecha(v); if (d && /FECHA/.test(norm(n))) v = d;
      valores[c] = v;
    });
    // conserva fórmulas existentes en la fila
    rango.setValues([valores.map((v, c) => formulas[c] ? formulas[c] : v)]);
    res.agregadas++;
  });
  return res;
}
function colsClave(nombreHoja) { return nombreHoja === HOJA_COMP ? ['SHIPPER', 'GESTION REQUERIDA'] : ['CLIENTE/SHIPPER']; }
function objNorm(o) { // claves en el formato de las filas que envía el sitio
  return { 'CLIENTE/SHIPPER': o['CLIENTE/SHIPPER'], 'FECHA': o['FECHA'], 'HORA': o['HORA'], 'SHIPPER': o['SHIPPER'], 'FECHA DE EMISION': o['FECHA DE EMISION'], 'GESTION REQUERIDA': o['GESTION REQUERIDA'] };
}
function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[´'’`]/g, '').replace(/\s+/g, ' ').trim().toUpperCase(); }
function clave(partes) { return partes.map(norm).join('|'); }
function fechaTxt(v) { // unifica 2026-09-14 · 14/09/2026 · 14/9/2026 → 14/9/2026
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return Number(m[3]) + '/' + Number(m[2]) + '/' + m[1];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return Number(m[1]) + '/' + Number(m[2]) + '/' + m[3];
  return s;
}
function aFecha(v) { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; }
function registrar(ss, a, ad, c, cd, origen) {
  let h = ss.getSheetByName(HOJA_REGISTRO);
  if (!h) { h = ss.insertSheet(HOJA_REGISTRO); h.appendRow(['Fecha y hora', 'Actas agregadas', 'Actas duplicadas omitidas', 'Compromisos agregados', 'Compromisos duplicados omitidos', 'Navegador']); }
  h.appendRow([new Date(), a, ad, c, cd, origen]);
}
function salida(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
