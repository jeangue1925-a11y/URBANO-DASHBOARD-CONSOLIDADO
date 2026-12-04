// ============================================================
// CONFIGURACIÓN DE FUENTES — Urbano Envíos Dashboard
// ============================================================
// Las tres pestañas se leen directamente del Google Sheets "Consolidado personal":
// https://docs.google.com/spreadsheets/d/1ReAIw6DsYvmyTEAnqHmYYlD3_h88fmvDhsbAvvLY7iE/edit
// Requisito: el archivo debe estar compartido como
// "Cualquier persona con el enlace puede ver" (no hace falta publicarlo en la web).
// "fila" es la fila donde están los encabezados de cada pestaña.
// ============================================================

const SHEET_ID = "1ReAIw6DsYvmyTEAnqHmYYlD3_h88fmvDhsbAvvLY7iE";
const SHEET_URL = "https://docs.google.com/spreadsheets/d/" + SHEET_ID + "/edit";
const hojaCSV = (nombre, fila) =>
  "https://docs.google.com/spreadsheets/d/" + SHEET_ID + "/gviz/tq?tqx=out:csv&headers=1" +
  "&sheet=" + encodeURIComponent(nombre) + "&range=" + encodeURIComponent("A" + fila + ":AZ");

const FUENTES = {
  actividades: { url: hojaCSV("Consolidado actividades", 5), nombre: "Consolidado actividades" },
  compromisos: { url: hojaCSV("Consolidado compromisos", 4), nombre: "Consolidado compromisos" },
  asignacion:  { url: hojaCSV("Asignacion de clientes", 2),  nombre: "Asignacion de clientes" }
};

// ============================================================
// CARGA DE ACTAS → GOOGLE SHEETS
// Pega aquí la URL de la "Aplicación web" del script de Google
// (Extensiones → Apps Script → Implementar → Nueva implementación).
// Termina en /exec. Mientras diga PEGAR_AQUI, el botón "Cargar acta"
// leerá los archivos pero no podrá guardarlos.
// ============================================================
const URL_CARGA_ACTAS = "PEGAR_AQUI_LA_URL_DEL_SCRIPT";

// ============================================================
// PARSER CSV ROBUSTO
// Maneja: comillas dobles, comas dentro de campos citados,
// saltos de línea dentro de campos citados, comillas escapadas ("")
// ============================================================
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const c = text[i];

    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    } else {
      if (c === '"') { inQuotes = true; i++; continue; }
      if (c === ',') { row.push(field); field = ""; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += c; i++; continue;
    }
  }
  // último campo/fila
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// ============================================================
// FETCH con timeout y manejo de error legible
// ============================================================
async function fetchCSV(url, timeoutMs = 12000) {
  if (!url || url.startsWith("⚠️")) {
    throw new Error("URL no configurada todavía");
  }
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      mode: "cors",
      credentials: "omit",
      redirect: "follow"
    });
    clearTimeout(t);
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const text = await resp.text();
    if (!text || text.length < 5) throw new Error("Respuesta vacía");
    return parseCSV(text);
  } catch (e) {
    clearTimeout(t);
    throw e;
  }
}

// ============================================================
// Utilidades de normalización compartidas
// ============================================================
