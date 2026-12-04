// ============================================================
// CARGA DE ACTAS (Excel · PDF · PDF escaneado / foto) → Google Sheets
// Lee el archivo en el navegador, muestra una vista previa editable y
// guarda las actas como filas nuevas en "Consolidado actividades"
// a través del script de Google (URL_CARGA_ACTAS en data.js).
// ============================================================
const LIBS = Object.assign({
  xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
  pdf: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
  pdfWorker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
  ocr: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"
}, window.LIBS_LOCALES || {});
const _libs = {};
function cargarLib(url) {
  if (!_libs[url]) _libs[url] = new Promise((ok, err) => { const s = document.createElement("script"); s.src = url; s.onload = ok; s.onerror = () => err(new Error("No se pudo descargar " + url.split("/").slice(-1)[0] + " (revisa tu internet)")); document.head.appendChild(s); });
  return _libs[url];
}
const SIN_DATO = "SIN DATO";
const TEMAS_CARGA = ["Ingreso de cliente nuevo", "Ventas y cumplimiento del presupuesto", "Niveles de servicio KPI´s", "Facturación generada y pendiente - retenciones", "Cobranza - saldos de cartera", "Cobertura", "Capacitación usuarios y sistema", "Otros", "Otros 2", "Otros 3", "Otros 4", "Otros 5"];
const esEtq = c => typeof c === "string" && (c.trim().length <= 45 || c.includes(":")) && etiqueta(c);
const nrm = s => sinAcentos(String(s ?? "")).toUpperCase().replace(/[´'’`]/g, "").replace(/\s+/g, " ").trim();
// etiquetas → campo (de la más específica a la más general)
const ETIQ = [
  ["FECHA DE ENTREGA", "ent"], ["COD SHIPPER", "cod"], ["CODIGO SHIPPER", "cod"], ["CODIGO", "cod"], ["COD.", "cod"],
  ["CLIENTE/SHIPPER", "sh"], ["NOMBRE SHIPPER", "sh"], ["NOMBRE DEL CLIENTE", "sh"], ["RAZON SOCIAL", "sh"], ["SHIPPER", "sh"], ["CLIENTE", "sh"], ["EMPRESA", "sh"],
  ["FECHA DE VISITA", "f"], ["FECHA DE REUNION", "f"], ["FECHA", "f"], ["HORA", "h"], ["MODALIDAD", "mod"],
  ["PARTICIPANTES DE REUNION", "part"], ["PARTICIPANTES", "part"], ["ASISTENTES", "part"],
  ["INGRESO DE CLIENTE NUEVO", "t0"], ["VENTAS Y CUMPLIMIENTO DEL PRESUPUESTO", "t1"], ["VENTAS Y CUMPLIMIENTO", "t1"], ["NIVELES DE SERVICIO KPIS", "t2"], ["NIVELES DE SERVICIO", "t2"],
  ["FACTURACION GENERADA Y PENDIENTE - RETENCIONES", "t3"], ["FACTURACION GENERADA", "t3"], ["FACTURACION", "t3"], ["COBRANZA - SALDOS DE CARTERA", "t4"], ["COBRANZA", "t4"], ["COBERTURA", "t5"],
  ["CAPACITACION USUARIOS Y SISTEMA", "t6"], ["CAPACITACION", "t6"], ["OTROS 2", "t8"], ["OTROS 3", "t9"], ["OTROS 4", "t10"], ["OTROS 5", "t11"], ["OTROS", "t7"], ["OBSERVACIONES", "t7"], ["ACUERDOS", "t7"],
  ["RESPONSABLE", "e"], ["EJECUTIVO COMERCIAL", "e"], ["EJECUTIVO", "e"], ["ELABORADO POR", "e"], ["TIPO DE VISITA", "tipo"], ["TIPO DE REUNION", "tipo"]
];
function etiqueta(txt) { // devuelve [campo, resto] si el texto empieza con una etiqueta conocida
  const raw = String(txt ?? "").trim(), t = nrm(raw); if (!t || t.startsWith("CLIENTE NUEVO") || t.startsWith("EMPRESA SEGURA")) return null;
  for (const [lb, k] of ETIQ) {
    if (t === lb) return [k, ""];
    if (t.startsWith(lb + ":") || t.startsWith(lb + " :") || t.startsWith(lb + " ")) {
      const i = raw.indexOf(":"); const resto = i >= 0 && i <= lb.length + 2 ? raw.slice(i + 1) : raw.slice(lb.length);
      return [k, resto.replace(/^[\s:.-]+/, "").trim()];
    }
  }
  return null;
}
const MESES_N = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8, SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };
function fechaDe(v) {
  if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  if (typeof v === "number" && v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`; }
  const s = nrm(v); if (!s) return "";
  const iso = fechaISO(String(v)); if (iso) return iso;
  const m = s.match(/(\d{1,2})\s+DE\s+([A-Z]+)\s+(?:DE|DEL)\s+(\d{4})/);
  if (m && MESES_N[m[2]]) return `${m[3]}-${String(MESES_N[m[2]]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
function horaDe(v) {
  if (v instanceof Date) return `${String(v.getHours()).padStart(2, "0")}:${String(v.getMinutes()).padStart(2, "0")}`;
  if (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 24) return `${String(v).padStart(2, "0")}:00`;
  if (typeof v === "number" && v > 0) { v = v % 1; const m = Math.round(v * 1440); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; }
  const t = String(v ?? ""), m = t.match(/(\d{1,2})\s*[:hH.]\s*(\d{2})/); if (!m) return limpiaTxt(v);
  let hh = +m[1]; const pm = /p\.?\s*m\.?/i.test(t), am = /a\.?\s*m\.?/i.test(t);
  if (pm && hh < 12) hh += 12; if (am && hh === 12) hh = 0;
  return `${String(hh).padStart(2, "0")}:${m[2]}`;
}
const tipoDe = v => { const s = nrm(v); return s.includes("MANT") ? "mant" : (s.includes("NUEVO") || s.includes("PROSPEC")) ? "nuevo" : (s.includes("VARIOS") || s.includes("TEMAS")) ? "varios" : ""; };
const TIPO_TXT = { mant: "VISITA DE MANTENIMIENTO", nuevo: "CLIENTE NUEVO", varios: "ASUNTOS VARIOS" };

// ---------- COMPROMISOS ----------
const DEPTOS = ["Operaciones", "Servicio al Cliente", "Comercial", "Finanzas", "Cartera", "Sistemas", "Soporte Técnico", "Siniestros", "Shipper", "Otros"];
const nuevoComp = (o = {}) => ({ tipo: "", gest: "", obs: "", dep: "", fe: "", fc: "", est: "PENDIENTE", sol: "", ...o });
// lee una tabla de compromisos a partir de su fila de encabezados
function compsDeTabla(rows, hi) {
  const h = rows[hi].map(nrm), f = (...ks) => h.findIndex(x => ks.some(k => x.includes(k)));
  const ci = { tipo: f("TIPO DE COMPROMISO", "TIPO"), gest: f("GESTION REQUERIDA", "GESTION", "DESCRIPCION", "COMPROMISO", "ACUERDO"), obs: f("OBSERVACION"), dep: f("DEPTO", "DEPARTAMENTO", "AREA", "RESPONSABLE"),
    fe: f("FECHA DE EMISION", "EMISION"), est: f("ESTADO"), fc: f("FECHA DE CIERRE", "FECHA LIMITE", "FECHA DE FIN", "FECHA META", "FECHA COMPROMISO", "PLAZO", "FECHA"), sol: f("SOLUCION"), sh: f("SHIPPER", "CLIENTE"), e: f("EJECUTIVO"), sop: f("SOPORTE"), obs2: f("OBSERVACIONES2", "OBSERVACIONES 2") };
  if (ci.obs === ci.obs2) ci.obs = h.findIndex((x, i) => i !== ci.obs2 && x.startsWith("OBSERVACION"));
  if (ci.fc === ci.fe) ci.fc = h.findIndex((x, i) => i !== ci.fe && /CIERRE|LIMITE|FIN|META|PLAZO/.test(x));
  if (ci.gest === ci.tipo) ci.gest = h.findIndex((x, i) => i !== ci.tipo && (x.includes("GESTION") || x.includes("DESCRIPCION")));
  const out = [];
  for (let r = hi + 1; r < rows.length; r++) {
    const row = rows[r]; if (!row || row.every(x => limpiaTxt(x) === "")) { if (out.length) break; else continue; }
    { const n = row.map(nrm); if (n.includes("TIPO DE COMPROMISO") || n.some(x => x === "CLIENTE/SHIPPER")) break; }
    const llenas = row.filter(x => limpiaTxt(x) !== ""); if (llenas.length <= 2 && esEtq(llenas[0]) && String(llenas[0]).includes(":")) break;
    const g = k => ci[k] >= 0 ? row[ci[k]] : "";
    if (SIN_COMP(g("gest"))) continue;
    const t = k => VACIO(g(k)) ? "" : limpiaTxt(g(k));
    out.push(nuevoComp({ tipo: t("tipo"), gest: t("gest"), obs: t("obs"), dep: t("dep"), fe: fechaDe(g("fe")), fc: fechaDe(g("fc")),
      est: /CONCLU|CERRAD|TERMINAD|CUMPLID/.test(nrm(g("est"))) ? "CONCLUIDO" : "PENDIENTE", sol: t("sol"), sh: limpiaShipper(t("sh")), e: t("e"), sop: t("sop"), obs2: t("obs2") }));
  }
  return out;
}
const esCabComp = r => { const n = r.map(nrm); return n.some(x => x.includes("COMPROMISO")) && n.filter(x => /GESTION|DESCRIPCION|DEPTO|DEPARTAMENTO|RESPONSABLE|FECHA|ESTADO|PLAZO/.test(x)).length >= 1 && n.filter(Boolean).length >= 2; };

// campos sueltos → acta del dashboard
function armarActa(c, origen) {
  const f = fechaDe(c.f), e = exN(c.e) || (limpiaTxt(c.e) ? normEjecutivo(c.e) : "");
  const cod = limpiaTxt(c.cod).split(".")[0], shRaw = limpiaTxt(c.sh);
  const m = shRaw.match(/^(\d{3,5})\s*-\s*(.+)$/);
  const tem = TEMAS_CARGA.map((l, i) => [l, VACIO(c["t" + i]) ? "" : limpiaTxt(c["t" + i])]);
  const modo = nrm(c.mod).includes("VIRTUAL") ? "Virtual" : nrm(c.mod).includes("PRESENCIAL") ? "Presencial" : "";
  return { cod: cod || (m ? m[1] : ""), sh: m ? m[2] : shRaw, f, h: horaDe(c.h), mod: modo, part: limpiaTxt(c.part), e, tipo: tipoDe(c.tipo), tem, ent: fechaDe(c.ent), origen, comps: (c.comps || []).map(x => ({ ...x, fe: x.fe || f })) };
}

// ---------- EXCEL ----------
// valores vacíos o de relleno que dejan las fórmulas y listas del acta
const VACIO = v => { const s = nrm(v); return !s || s === "0" || /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NULL!|NUM!)/.test(s) || /^(SELECCION[AE]|ELEGIR|ELIJA|--|-)$/.test(s) || s.startsWith("SELECCIONE"); };
const SIN_COMP = v => VACIO(v) || /^(NO|N\/A|NA|NINGUNO|NINGUNA|NO APLICA|SIN COMPROMISOS?|NO HAY COMPROMISOS?|SIN DATO|-+)$/.test(nrm(v));
const val = v => VACIO(v) ? "" : v;
// lee una hoja como matriz; si una celda es fórmula sin valor guardado, sigue la referencia a la otra pestaña
function matriz(wb, nombre) {
  const ws = wb.Sheets[nombre]; if (!ws || !ws["!ref"]) return [];
  const R = XLSX.utils.decode_range(ws["!ref"]), out = [];
  const valorDe = (hoja, dir, prof = 0) => {
    const w = wb.Sheets[hoja]; const c = w && w[dir]; if (!c) return "";
    const tiene = c.t !== "z" && c.v !== undefined && c.v !== null && c.v !== "";
    if (tiene && (!c.f || !VACIO(c.v))) return c.v;
    if (!c.f || prof > 6) return tiene ? c.v : "";
    const refs = [...c.f.matchAll(/(?:'([^']+)'|([A-Za-zÁÉÍÓÚÑáéíóúñ0-9_ .]+))?!?\$?([A-Z]{1,3})\$?(\d+)/g)].filter(m => /!/.test(m[0]) || !m[1] && !m[2]);
    for (const m of refs) { const h = m[1] || (m[2] && wb.Sheets[m[2].trim()] ? m[2].trim() : hoja); const v = valorDe(h, m[3] + m[4], prof + 1); if (v !== "") return v; }
    return tiene ? c.v : "";
  };
  for (let r = R.s.r; r <= R.e.r; r++) { const fila = []; for (let c = 0; c <= R.e.c; c++) fila.push(valorDe(nombre, XLSX.utils.encode_cell({ r, c }))); out.push(fila); }
  return out;
}
// diccionario código → descripción tomado de las otras pestañas (listas desplegables)
function diccionario(wb, excluir) {
  const d = {};
  wb.SheetNames.filter(s => s !== excluir).forEach(s => matriz(wb, s).forEach(r => {
    for (let i = 0; i < r.length - 1; i++) { const k = nrm(r[i]), v = limpiaTxt(r[i + 1]); if (k && k.length <= 6 && v.length > k.length && isNaN(Number(v)) && !d[k]) d[k] = v; }
  }));
  return d;
}
const INICIALES = { AD: "Alan Dominguez", DD: "Damian Daza", OC: "Oscar Charry", CA: "Christian Albornoz", RC: "Rolando Chavez", RP: "Rossana Perez", JC: "Juan Carrasco", FF: "Felipe Flores" };
function decodificar(c, dic) {
  const dec = v => { const k = nrm(v); return dic[k] || v; };
  ["mod", "tipo", "e"].forEach(k => c[k] = dec(val(c[k])));
  const m = nrm(c.mod); c.mod = /VIRT|ONLINE|TEAMS|ZOOM|MEET|^V$/.test(m) ? "VIRTUAL" : /PRES|VISITA|OFICINA|^P$/.test(m) ? "PRESENCIAL" : c.mod;
  const t = nrm(c.tipo); c.tipo = /MANT|^VM$|^M$/.test(t) ? "MANTENIMIENTO" : /NUEVO|PROSPEC|^CN$|^N$/.test(t) ? "NUEVO" : /VARIO|TEMAS|^AV$|^TV$/.test(t) ? "VARIOS" : c.tipo;
  const e = nrm(c.e).replace(/[^A-Z]/g, ""); if (INICIALES[e]) c.e = INICIALES[e];
  return c;
}
// shipper a partir del código, usando las actas que ya tiene el dashboard
function shipperPorCodigo(cod) {
  const k = limpiaTxt(cod).split(".")[0]; if (!k || k === "0") return "";
  const todas = [...(typeof D !== "undefined" ? D.actas : []), ...(typeof HIST_ACTAS !== "undefined" ? HIST_ACTAS : [])];
  const a = todas.find(x => limpiaTxt(x.cod).split(".")[0] === k && x.sh); return a ? a.sh : "";
}
const hN = s => nrm(s).replace(/\s*\/\s*/g, "/").replace(/[.:*]/g, "").trim();
const CAB_ACT = [/^COD/, /SHIPPER|^CLIENTE$|NOMBRE DEL CLIENTE|RAZON SOCIAL/, /^FECHA$|^FECHA DE (LA )?(VISITA|REUNION)/, /^HORA/, /^MODALIDAD/, /^PARTICIPANTES|^ASISTENTES/, /^RESPONSABLE|^EJECUTIVO/, /^TIPO DE (VISITA|REUNION)/, /^COBERTURA/, /^OTROS/];
const esCabAct = r => { const n = r.map(hN); if (n.includes("TIPO DE COMPROMISO")) return false; return CAB_ACT.filter(re => n.some(x => re.test(x))).length >= 4 && n.some(x => CAB_ACT[1].test(x)); };
const esCabC = r => { const n = r.map(hN); return n.includes("TIPO DE COMPROMISO") || (n.some(x => x.startsWith("GESTION REQUERIDA")) && n.some(x => x.startsWith("ESTADO") || x.startsWith("DEPTO"))); };

async function leerExcel(file) {
  await cargarLib(LIBS.xlsx);
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false, cellFormula: true, sheetStubs: true });
  const out = [];
  // si el libro tiene la pestaña "Cuadro de actividades", solo se lee esa
  const cuadro = wb.SheetNames.filter(s => /CUADRO|ACTIVIDAD/.test(nrm(s)));
  for (const nombre of (cuadro.length ? cuadro : wb.SheetNames)) {
    const rows = matriz(wb, nombre), dic = diccionario(wb, nombre);
    const actas = [], comps = [];
    // 1) tabla con encabezados como en "Consolidado actividades"
    rows.forEach((r, hi) => {
      if (esCabAct(r)) {
        const h = r.map(hN);
        const col = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
        const map = { cod: col(/^CODIGO$/, /^COD/), sh: col(/^CLIENTE\/SHIPPER$/, /SHIPPER/, /^CLIENTE$/, /NOMBRE DEL CLIENTE|RAZON SOCIAL/), f: col(/^FECHA$/, /^FECHA DE (LA )?(VISITA|REUNION)/), h: col(/^HORA/), mod: col(/^MODALIDAD/),
          part: col(/^PARTICIPANTES|^ASISTENTES/), e: col(/^RESPONSABLE/, /^EJECUTIVO/), tipo: col(/^TIPO DE (VISITA|REUNION)/), ent: col(/^FECHA DE ENTREGA/),
          t0: col(/^INGRESO DE CLIENTE/), t1: col(/^VENTAS Y CUMPLIMIENTO/), t2: col(/^NIVELES DE SERVICIO/), t3: col(/^FACTURACION/), t4: col(/^COBRANZA/), t5: col(/^COBERTURA/), t6: col(/^CAPACITACION/),
          t7: col(/^OTROS( 1)?$/), t8: col(/^OTROS 2$/), t9: col(/^OTROS 3$/), t10: col(/^OTROS 4$/), t11: col(/^OTROS 5$/) };
        for (let k = hi + 1; k < rows.length; k++) {
          const row = rows[k]; if (esCabAct(row) || esCabC(row)) break;
          const c = {}; for (const [key, j] of Object.entries(map)) c[key] = j >= 0 ? val(row[j]) : "";
          if (!limpiaTxt(c.sh) || /^\d+$/.test(limpiaTxt(c.sh))) c.sh = shipperPorCodigo(c.cod || c.sh) || (/^\d+$/.test(limpiaTxt(c.sh)) ? "" : c.sh);
          if (!limpiaTxt(c.sh) && !c.f) { if (actas.length) break; continue; }
          if (CAB_ACT.some(re => re.test(hN(c.sh)))) continue; // segunda fila de títulos
          actas.push(armarActa(decodificar(c, dic), `${file.name} · ${nombre} · fila ${k + 1}`));
        }
      }
      if (esCabC(r)) comps.push(...compsDeTabla(rows, hi).map(x => ({ ...x, tipo: dic[nrm(x.tipo)] || x.tipo, dep: dic[nrm(x.dep)] || x.dep })));
    });
    // 2) si no hay tabla: acta con etiquetas (CLIENTE: …, FECHA: …) en filas o columnas
    if (!actas.length) {
      const c = {};
      rows.forEach((r, ri) => r.forEach((cell, ci) => {
        const et = esEtq(cell); if (!et) return;
        const [k, resto] = et; if (c[k]) return;
        let v = resto;
        if (!v) { for (let j = ci + 1; j < r.length; j++) { if (esEtq(r[j])) break; if (!VACIO(r[j])) { v = r[j]; break; } } }
        if ((v === "" || v == null) && rows[ri + 1]) { const b = rows[ri + 1][ci]; if (!VACIO(b) && !esEtq(b)) v = b; }
        if (v !== "" && v != null) c[k] = v;
      }));
      if (!limpiaTxt(c.sh) || /^\d+$/.test(limpiaTxt(c.sh))) c.sh = shipperPorCodigo(c.cod || c.sh) || c.sh;
      if (!comps.length) { const hcc = rows.findIndex(esCabComp); if (hcc >= 0) comps.push(...compsDeTabla(rows, hcc)); }
      if (c.sh || c.f) actas.push(armarActa(decodificar(c, dic), `${file.name} · ${nombre}`));
    }
    // 3) cada compromiso va con su acta (si hay una sola acta, a esa; si no, por shipper)
    comps.filter(cp => !SIN_COMP(cp.gest)).forEach(cp => {
      const a = actas.length === 1 ? actas[0] : actas.find(x => cp.sh && nrm(x.sh).includes(nrm(cp.sh).slice(0, 12)));
      if (a) a.comps.push({ ...cp, fe: cp.fe || a.f }); else PEND_C.push({ ...cp, origen: `${file.name} · ${nombre}` });
    });
    out.push(...actas);
  }
  return out;
}
// ---------- TEXTO (PDF digital u OCR) ----------
function actaDeTexto(texto, origen) {
  const c = { comps: [] }; let cur = null, enComp = false;
  texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(l => {
    const n = nrm(l);
    if (/^(ACUERDOS Y )?COMPROMISOS?\b/.test(n) && n.length < 60) { enComp = true; cur = null; return; }
    if (enComp) { const et0 = esEtq(l); if (et0 && !et0[0].startsWith("t")) { enComp = false; } else {
      if (/^(N[°ºO.]?|#|TIPO|GESTION|DESCRIPCION|RESPONSABLE|FECHA|ESTADO)\b/.test(n) && n.length < 80) return; // fila de títulos
      const g = l.replace(/^[\-•*·▪\d.)\s]+/, "").trim(); if (g.length > 3 && !SIN_COMP(g)) c.comps.push(nuevoComp({ gest: g, fc: fechaDe((l.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/) || [""])[0]) })); return; } }
    const et = etiqueta(l);
    if (et) { cur = et[0]; if (c[cur] == null) c[cur] = et[1]; else cur = null; return; }
    if (cur) c[cur] = (c[cur] ? c[cur] + (cur.startsWith("t") || cur === "part" ? " " : " ") : "") + l;
  });
  return (c.sh || c.f) ? [armarActa(c, origen)] : [];
}
async function textoPDF(file) {
  await cargarLib(LIBS.pdf); pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; const lineas = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 1); p++) { // solo la primera carilla
    const tc = await (await pdf.getPage(p)).getTextContent(); const filas = {};
    tc.items.forEach(it => { const y = Math.round(it.transform[5] / 3) * 3; (filas[y] = filas[y] || []).push([it.transform[4], it.str]); });
    Object.keys(filas).map(Number).sort((a, b) => b - a).forEach(y => lineas.push(filas[y].sort((a, b) => a[0] - b[0]).map(x => x[1]).join(" ").replace(/\s+/g, " ").trim()));
  }
  return { pdf, texto: lineas.join("\n") };
}
async function ocr(imagenes, avance) {
  await cargarLib(LIBS.ocr);
  const w = await Tesseract.createWorker("spa", 1, { logger: m => m.status === "recognizing text" && avance(`Leyendo texto (OCR)… ${Math.round(m.progress * 100)}%`) });
  let t = ""; for (const img of imagenes) t += (await w.recognize(img)).data.text + "\n"; await w.terminate(); return t;
}
async function leerArchivo(file, avance) {
  const n = file.name.toLowerCase();
  if (/\.(xlsx|xlsm|xls|csv)$/.test(n)) { avance("Leyendo Excel…"); return leerExcel(file); }
  if (n.endsWith(".pdf")) {
    avance("Leyendo PDF…"); const { pdf, texto } = await textoPDF(file);
    if (texto.replace(/\s/g, "").length > 80) return actaDeTexto(texto, file.name);
    avance("El PDF es escaneado: preparando OCR (la primera vez tarda un poco)…");
    const imgs = []; for (let p = 1; p <= 1; p++) { const pg = await pdf.getPage(p), vp = pg.getViewport({ scale: 2.2 }), cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height; await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise; imgs.push(cv); }
    return actaDeTexto(await ocr(imgs, avance), file.name + " (OCR)");
  }
  if (/\.(png|jpe?g|webp|bmp)$/.test(n)) { avance("Preparando OCR para la foto…"); return actaDeTexto(await ocr([file], avance), file.name + " (OCR)"); }
  throw new Error("Formato no soportado: usa Excel, PDF o imagen (JPG/PNG).");
}

// ---------- VENTANA DE CARGA ----------
let PEND = [], PEND_C = [];
function abrirCarga() {
  let m = document.getElementById("mCarga");
  if (!m) { m = document.createElement("div"); m.id = "mCarga"; m.className = "modal"; document.body.appendChild(m); }
  PEND = []; PEND_C = []; m.innerHTML = `<div class="mbox"><div class="mhead"><b>⬆ Cargar actas</b><span class="mx" onclick="cerrarCarga()">✕</span></div>
   <label class="drop" id="drop"><input type="file" id="fCarga" multiple accept=".xlsx,.xlsm,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp" onchange="procesarCarga(this.files)">
    <div style="font-size:30px">📄</div><b>Arrastra aquí o toca para elegir archivos</b><span>Excel (un acta o varias en filas) · PDF · PDF escaneado o foto</span></label>
   <div id="cEstado" class="cest"></div><div id="cLista"></div></div>`;
  m.classList.add("show");
  const d = m.querySelector("#drop");
  ["dragover", "dragenter"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.remove("over"); }));
  d.addEventListener("drop", e => procesarCarga(e.dataTransfer.files));
}
function cerrarCarga() { document.getElementById("mCarga")?.classList.remove("show"); }
async function procesarCarga(files) {
  const st = document.getElementById("cEstado"), av = t => st.innerHTML = `<span class="spin s"></span>${t}`;
  for (const f of files) {
    try { const r = await leerArchivo(f, av); if (!r.length) st.innerHTML = `⚠ No encontré datos de acta en <b>${esc(f.name)}</b>. Revisa que tenga el formato del acta.`; PEND.push(...r); }
    catch (e) { st.innerHTML = `⚠ ${esc(f.name)}: ${esc(e.message)}`; }
  }
  const nc = PEND.reduce((s, a) => s + a.comps.length, 0) + PEND_C.length;
  if (PEND.length || PEND_C.length) st.innerHTML = `✔ ${PEND.length} acta(s) y ${nc} compromiso(s) leídos. Revisa y corrige antes de guardar; puedes agregar compromisos a cada acta. Los campos vacíos se guardarán como <b>“${SIN_DATO}”</b>.`;
  pintarPend();
}
function pintarPend() {
  const L = document.getElementById("cLista"); if (!L) return;
  const sel = (i, k, opts, v) => `<select onchange="PEND[${i}].${k}=this.value;pintarPend()">${opts.map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${b}</option>`).join("")}</select>`;
  const inp = (i, k, v, t = "text") => `<input type="${t}" value="${esc(v)}" onchange="PEND[${i}].${k}=this.value;pintarPend()">`;
  const fal = a => ["sh", "f", "e", "tipo", "mod"].filter(k => !a[k]).length;
  L.innerHTML = PEND.map((a, i) => `<div class="pcard ${fal(a) ? "warn" : ""}"><div class="phd"><b>${esc(a.sh) || "(sin shipper)"}</b><span>${esc(a.origen)}</span><span class="mx" title="Quitar" onclick="PEND.splice(${i},1);pintarPend()">🗑</span></div>
    <div class="pg">
     <label>Código${inp(i, "cod", a.cod)}</label><label>Shipper${inp(i, "sh", a.sh)}</label>
     <label>Fecha${inp(i, "f", a.f, "date")}</label><label>Hora${inp(i, "h", a.h)}</label>
     <label>Modalidad${sel(i, "mod", [["", "— Sin dato —"], ["Presencial", "Presencial"], ["Virtual", "Virtual"]], a.mod)}</label>
     <label>Responsable${sel(i, "e", [["", "— Sin dato —"], ...EX.map(e => [e, e]), ...(a.e && !EX.includes(a.e) ? [[a.e, a.e]] : [])], a.e)}</label>
     <label>Tipo de visita${sel(i, "tipo", [["", "— Sin dato —"], ["mant", "Visita de mantenimiento"], ["nuevo", "Cliente nuevo"], ["varios", "Asuntos varios"]], a.tipo)}</label>
     <label class="w2">Participantes${inp(i, "part", a.part)}</label></div>
    <details><summary>Temas del acta (${a.tem.filter(t => t[1]).length} con contenido)</summary><div class="pg">${a.tem.map(([l, v], j) => `<label class="w2">${l}<textarea rows="2" onchange="PEND[${i}].tem[${j}][1]=this.value">${esc(v)}</textarea></label>`).join("")}</div></details>
    ${tablaComps(`PEND[${i}].comps`, a.comps, false)}
    ${fal(a) ? `<div class="pwarn">⚠ Falta: ${["sh", "f", "e", "tipo", "mod"].filter(k => !a[k]).map(k => ({ sh: "shipper", f: "fecha", e: "responsable", tipo: "tipo de visita", mod: "modalidad" }[k])).join(", ")} — se guardará como “${SIN_DATO}”.</div>` : ""}</div>`).join("")
    + (PEND_C.length ? `<div class="pcard"><div class="phd"><b>Compromisos sin acta</b><span>de hojas de compromisos</span></div>${tablaComps("PEND_C", PEND_C, true)}</div>` : "")
    + (PEND.length || PEND_C.length ? `<div class="pact"><button class="btn" onclick="cerrarCarga()">Cancelar</button><button class="btn pr" id="btnGuardar" onclick="guardarActas()">💾 Guardar ${PEND.length} acta(s) y ${PEND.reduce((s, a) => s + a.comps.length, 0) + PEND_C.length} compromiso(s)</button></div>` : "");
}
function tablaComps(ref, cs, conDatos) {
  const i2 = (j, k, v, t = "text") => `<input type="${t}" value="${esc(v || "")}" onchange="${ref}[${j}].${k}=this.value">`;
  const s2 = (j, k, opts, v) => `<select onchange="${ref}[${j}].${k}=this.value">${opts.map(o => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("")}</select>`;
  return `<div class="ctit">📌 Compromisos (${cs.length}) <button class="btn mini" onclick="${ref}.push(nuevoComp());pintarPend()">+ Agregar compromiso</button></div>` + (cs.length ? `<div class="ctab"><table><thead><tr><th>Tipo</th><th>Gestión requerida</th><th>Observaciones</th><th>Depto.</th><th>Emisión</th><th>Cierre / meta</th><th>Estado</th>${conDatos ? "<th>Shipper</th><th>Ejecutivo</th>" : ""}<th></th></tr></thead><tbody>${cs.map((c, j) => `<tr>
   <td>${i2(j, "tipo", c.tipo)}</td><td><textarea rows="2" onchange="${ref}[${j}].gest=this.value">${esc(c.gest)}</textarea></td><td><textarea rows="2" onchange="${ref}[${j}].obs=this.value">${esc(c.obs)}</textarea></td>
   <td>${s2(j, "dep", ["", ...DEPTOS, ...(c.dep && !DEPTOS.includes(c.dep) ? [c.dep] : [])], c.dep)}</td><td>${i2(j, "fe", c.fe, "date")}</td><td>${i2(j, "fc", c.fc, "date")}</td><td>${s2(j, "est", ["PENDIENTE", "CONCLUIDO"], c.est)}</td>
   ${conDatos ? `<td>${i2(j, "sh", c.sh)}</td><td>${s2(j, "e", ["", ...EX, ...(c.e && !EX.includes(c.e) ? [c.e] : [])], exN(c.e) || c.e)}</td>` : ""}<td><span class="mx" onclick="${ref}.splice(${j},1);pintarPend()">🗑</span></td></tr>`).join("")}</tbody></table></div>` : "");
}
function filaComp(c, a) { // fila para "Consolidado compromisos"
  const fe = c.fe || (a && a.f) || "", e = exN(c.e) || (a && a.e) || "", sh = c.sh || (a && a.sh) || "";
  return { "TIPO DE COMPROMISO": c.tipo || SIN_DATO, "GESTION REQUERIDA": c.gest || SIN_DATO, "OBSERVACIONES": c.obs || "", "DEPTO RESPONSABLE": c.dep || SIN_DATO, "FECHA DE EMISION": fe || SIN_DATO,
    "ESTADO": c.est || "PENDIENTE", "FECHA DE CIERRE": c.fc || "", "SOLUCION": c.sol || "", "EJECUTIVO": e ? e.split(" ")[0].toUpperCase() : SIN_DATO, "SHIPPER": sh ? sh.toUpperCase() : SIN_DATO, "SOPORTE": c.sop || "", "OBSERVACIONES2": c.obs2 || "",
    "MES": fe ? MESES_ALL[+fe.slice(5, 7) - 1].toLowerCase() : SIN_DATO };
}
function filaSheet(a) { // nombres de columna tal como están en "Consolidado actividades"
  const mes = a.f ? MESES_ALL[+a.f.slice(5, 7) - 1] : SIN_DATO;
  const fila = { "CODIGO": a.cod || "", "CLIENTE/SHIPPER": a.sh || SIN_DATO, "FECHA": a.f || SIN_DATO, "HORA": a.h || "", "MES": mes, "MODALIDAD": a.mod ? a.mod.toUpperCase() : SIN_DATO,
    "PARTICIPANTES DE REUNION": a.part || "", "RESPONSABLE": a.e || SIN_DATO, "TIPO DE VISITA": TIPO_TXT[a.tipo] || SIN_DATO, "FECHA DE ENTREGA": a.ent || "" };
  ["INGRESO DE CLIENTE NUEVO", "VENTAS Y CUMPLIMIENTO DEL PRESUPUESTO", "NIVELES DE SERVICIO KPI´S", "FACTURACIÓN GENERADA Y PENDIENTE - RETENCIONES", "COBRANZA - SALDOS DE CARTERA", "COBERTURA", "CAPACITACIÓN USUARIOS Y SISTEMA", "OTROS", "OTROS 2", "OTROS 3", "OTROS 4", "OTROS 5"].forEach((n, i) => fila[n] = a.tem[i][1] || "");
  return fila;
}
async function guardarActas() {
  const st = document.getElementById("cEstado"), btn = document.getElementById("btnGuardar");
  if (typeof URL_CARGA_ACTAS === "undefined" || !/^https:\/\/script\.google\.com\//.test(URL_CARGA_ACTAS)) {
    st.innerHTML = `⚠ Falta conectar el sitio con tu Google Sheets: pega la URL del script de Google en <b>data.js</b> (URL_CARGA_ACTAS).`; return;
  }
  btn.disabled = true; btn.innerHTML = "⏳ Guardando…";
  try {
    const r = await fetch(URL_CARGA_ACTAS, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ accion: "agregarActas", actas: PEND.map(filaSheet), compromisos: [...PEND.flatMap(a => a.comps.filter(c => !SIN_COMP(c.gest)).map(c => filaComp(c, a))), ...PEND_C.filter(c => !SIN_COMP(c.gest)).map(c => filaComp(c, null))], origen: navigator.userAgent.slice(0, 120) }) });
    const res = await r.json(); if (!res.ok) throw new Error(res.error || "error desconocido");
    const dup = new Set((res.duplicadas || []).map(x => x.i));
    PEND.forEach((a, i) => { if (dup.has(i)) return; const m = a.f ? MESES_ALL[+a.f.slice(5, 7) - 1] : ""; if (m) D.actas.push({ ...a, m, e: a.e || SIN_DATO, mod: a.mod || SIN_DATO, tipo: a.tipo || "otro", nueva: true }); });
    [...PEND.flatMap(a => a.comps.map(c => [c, a])), ...PEND_C.map(c => [c, null])].filter(([c]) => !SIN_COMP(c.gest)).forEach(([c, a]) => { const r0 = filaComp(c, a), fe = c.fe || (a && a.f) || "", m = fe ? MESES_ALL[+fe.slice(5, 7) - 1] : "";
      if (m) D.comp.push({ m, tipo: nz(r0["TIPO DE COMPROMISO"]), gest: c.gest, obs: c.obs, obs2: "", dep: nz(r0["DEPTO RESPONSABLE"]), fe, fc: c.fc, ok: r0.ESTADO === "CONCLUIDO", sol: c.sol, e: exN(r0.EJECUTIVO) || r0.EJECUTIVO, sh: r0.SHIPPER, dias: null, venc: false }); });
    st.innerHTML = `✔ Guardadas <b>${res.agregadas}</b> acta(s) en “Consolidado actividades” y <b>${res.compAgregados || 0}</b> compromiso(s) en “Consolidado compromisos”.` + (dup.size ? ` ${dup.size} no se guardaron porque ya existían (mismo shipper, fecha y hora).` : "") + ` Ya aparecen en la lista; Google actualiza la hoja publicada en unos minutos.`;
    PEND = []; PEND_C = []; document.getElementById("cLista").innerHTML = ""; if (D.meses && !D.meses.length) D.meses = [...new Set(D.actas.map(a => a.m))]; draw();
  } catch (e) { st.innerHTML = `⚠ No se pudo guardar: ${esc(e.message)}. Revisa la URL del script y que esté publicado para “Cualquier persona”.`; btn.disabled = false; btn.innerHTML = "💾 Reintentar"; }
}
