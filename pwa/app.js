import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TABLA_TAREAS } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const CACHE_KEY = "todo_work_cache_v2";
const THEME_KEY = "todo_work_theme_v1";

const NOMBRE_MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

let tareas = [];
let fechaSeleccionada = hoyIso();
let calAnio = new Date().getFullYear();
let calMes = new Date().getMonth(); // 0..11
let modoVista = "hora"; // "hora" | "categoria"
let categoriaFiltro = "Todas";
const avisosEnviados = new Set();

// DOM
const lblFechaHoy = document.getElementById("lbl-fecha-hoy");
const lblProgresoPct = document.getElementById("lbl-progreso-pct");
const progressFill = document.getElementById("progress-fill");
const syncDot = document.getElementById("sync-status");

const cntAtrasadas = document.getElementById("cnt-atrasadas");
const listAtrasadas = document.getElementById("list-atrasadas");
const emptyAtrasadas = document.getElementById("empty-atrasadas");

const cntPrioritarias = document.getElementById("cnt-prioritarias");
const listPrioritarias = document.getElementById("list-prioritarias");
const emptyPrioritarias = document.getElementById("empty-prioritarias");

const btnPrevMes = document.getElementById("btn-prev-mes");
const btnNextMes = document.getElementById("btn-next-mes");
const btnIrHoy = document.getElementById("btn-ir-hoy");
const lblMesAno = document.getElementById("lbl-mes-ano");
const calGrid = document.getElementById("cal-grid");
const lblDiaResumen = document.getElementById("lbl-dia-resumen");

const lblDiaSel = document.getElementById("lbl-dia-seleccionado");
const lblDiaSub = document.getElementById("lbl-dia-sub");
const taskForm = document.getElementById("task-form");
const inpTitulo = document.getElementById("inp-titulo");
const inpHora = document.getElementById("inp-hora");
const inpCategoria = document.getElementById("inp-categoria");
const inpPrioridad = document.getElementById("inp-prioridad");
const dayGroups = document.getElementById("day-groups");
const emptyDay = document.getElementById("empty-day");

const btnOpenSettings = document.getElementById("btn-open-settings");
const btnCloseSettings = document.getElementById("btn-close-settings");
const settingsBackdrop = document.getElementById("settings-backdrop");
const btnNotifPerm = document.getElementById("btn-notif-perm");
const btnClearDone = document.getElementById("btn-clear-done");
const toastEl = document.getElementById("toast");

let toastTimer = null;

function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function horaActualHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function toIsoDate(y, mZeroBased, d) {
  return `${y}-${String(mZeroBased + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parseIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function esAtrasada(t) {
  if (t.completada) return false;
  const hoy = hoyIso();
  if (t.fecha < hoy) return true;
  if (t.fecha === hoy && t.hora && t.hora < horaActualHHMM()) return true;
  return false;
}

function showToast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.style.borderColor = isError ? "var(--danger)" : "var(--border)";
  toastEl.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
}

function setSyncState(state, title) {
  syncDot.className = `sync-dot ${state}`;
  syncDot.title = title;
}

function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  localStorage.setItem(THEME_KEY, tema);
  document.querySelectorAll(".theme-dot").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themePick === tema);
  });
}

function cargarCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) tareas = parsed;
    }
  } catch {
    // Ignorar
  }
}

function guardarCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(tareas));
  } catch {
    // Ignorar
  }
}

async function sincronizar() {
  setSyncState("syncing", "Sincronizando con Supabase...");
  try {
    const { data, error } = await supabase
      .from(TABLA_TAREAS)
      .select("id, titulo, fecha, hora, prioridad, etiqueta, completada, completada_at")
      .order("fecha", { ascending: true })
      .order("hora", { ascending: true });

    if (error) throw error;
    tareas = data || [];
    guardarCache();
    setSyncState("synced", "Sincronizado con Supabase");
    renderAll();
  } catch (err) {
    console.error("Error sincronizando:", err);
    setSyncState("offline", "Sin conexión (caché local)");
  }
}

async function agregarTarea(e) {
  e.preventDefault();
  const titulo = inpTitulo.value.trim();
  if (!titulo) return;

  const nueva = {
    titulo,
    fecha: fechaSeleccionada,
    hora: inpHora.value || "",
    prioridad: inpPrioridad.value || "media",
    etiqueta: inpCategoria.value || "Trabajo",
    completada: false,
  };

  setSyncState("syncing", "Guardando...");
  try {
    const { data, error } = await supabase
      .from(TABLA_TAREAS)
      .insert(nueva)
      .select("id, titulo, fecha, hora, prioridad, etiqueta, completada, completada_at")
      .single();

    if (error) throw error;
    tareas.push(data);
    guardarCache();
    setSyncState("synced", "Sincronizado");
    inpTitulo.value = "";
    inpHora.value = "";
    renderAll();
    showToast("✓ Tarea agregada");
  } catch (err) {
    console.error(err);
    setSyncState("offline", "Error al guardar");
    showToast("✕ Error al guardar en Supabase", true);
  }
}

async function alternarTarea(id) {
  const t = tareas.find((x) => x.id === id);
  if (!t) return;
  const nuevo = !t.completada;
  const completadaAt = nuevo ? new Date().toISOString() : null;

  t.completada = nuevo;
  t.completada_at = completadaAt;
  renderAll();

  setSyncState("syncing", "Actualizando...");
  try {
    const { error } = await supabase
      .from(TABLA_TAREAS)
      .update({ completada: nuevo, completada_at: completadaAt })
      .eq("id", id);

    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
  } catch (err) {
    console.error(err);
    t.completada = !nuevo;
    renderAll();
    setSyncState("offline", "Error al actualizar");
    showToast("✕ Error al actualizar", true);
  }
}

async function moverAHoy(id) {
  const t = tareas.find((x) => x.id === id);
  if (!t) return;
  const prevFecha = t.fecha;
  const hoy = hoyIso();
  t.fecha = hoy;
  renderAll();

  setSyncState("syncing", "Reagendando...");
  try {
    const { error } = await supabase
      .from(TABLA_TAREAS)
      .update({ fecha: hoy })
      .eq("id", id);

    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
    showToast("Movida a hoy ✓");
  } catch (err) {
    console.error(err);
    t.fecha = prevFecha;
    renderAll();
    showToast("✕ Error al reagendar", true);
  }
}

async function eliminarTarea(id) {
  const prev = [...tareas];
  tareas = tareas.filter((t) => t.id !== id);
  renderAll();

  setSyncState("syncing", "Eliminando...");
  try {
    const { error } = await supabase.from(TABLA_TAREAS).delete().eq("id", id);
    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
    showToast("🗑 Tarea eliminada");
  } catch (err) {
    console.error(err);
    tareas = prev;
    renderAll();
    showToast("✕ Error al eliminar", true);
  }
}

async function limpiarCompletadas() {
  const ids = tareas.filter((t) => t.completada).map((t) => t.id);
  if (!ids.length) return showToast("No hay completadas para borrar");

  const prev = [...tareas];
  tareas = tareas.filter((t) => !t.completada);
  renderAll();

  setSyncState("syncing", "Limpiando...");
  try {
    const { error } = await supabase.from(TABLA_TAREAS).delete().in("id", ids);
    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
    showToast(`✓ ${ids.length} completadas eliminadas`);
  } catch (err) {
    console.error(err);
    tareas = prev;
    renderAll();
    showToast("✕ Error al limpiar", true);
  }
}

function renderAlertas() {
  const atrasadas = tareas
    .filter(esAtrasada)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || "99:99").localeCompare(b.hora || "99:99"));

  const prioritarias = tareas
    .filter((t) => !t.completada && t.prioridad === "alta")
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || "99:99").localeCompare(b.hora || "99:99"));

  cntAtrasadas.textContent = String(atrasadas.length);
  listAtrasadas.innerHTML = "";
  emptyAtrasadas.hidden = atrasadas.length > 0;

  for (const t of atrasadas) {
    const li = document.createElement("li");
    li.className = "alert-item";

    const chk = document.createElement("button");
    chk.type = "button";
    chk.className = "btn-mini-check";
    chk.title = "Completar";
    chk.addEventListener("click", () => alternarTarea(t.id));

    const title = document.createElement("span");
    title.className = "alert-item-title";
    title.textContent = t.titulo;

    const meta = document.createElement("span");
    meta.className = "alert-item-meta";
    meta.textContent = t.hora ? `${t.fecha.slice(5)} ${t.hora}` : t.fecha.slice(5);

    const btnHoy = document.createElement("button");
    btnHoy.type = "button";
    btnHoy.className = "btn-mini-hoy";
    btnHoy.textContent = "Hoy";
    btnHoy.title = "Mover a hoy";
    btnHoy.addEventListener("click", () => moverAHoy(t.id));

    li.append(chk, title, meta, btnHoy);
    listAtrasadas.appendChild(li);
  }

  cntPrioritarias.textContent = String(prioritarias.length);
  listPrioritarias.innerHTML = "";
  emptyPrioritarias.hidden = prioritarias.length > 0;

  for (const t of prioritarias) {
    const li = document.createElement("li");
    li.className = "alert-item";

    const chk = document.createElement("button");
    chk.type = "button";
    chk.className = "btn-mini-check";
    chk.title = "Completar";
    chk.addEventListener("click", () => alternarTarea(t.id));

    const title = document.createElement("span");
    title.className = "alert-item-title";
    title.textContent = t.titulo;
    title.style.cursor = "pointer";
    title.addEventListener("click", () => seleccionarFecha(t.fecha));

    const meta = document.createElement("span");
    meta.className = "alert-item-meta";
    meta.textContent = `${t.etiqueta}${t.hora ? ` · ${t.hora}` : ""}`;

    li.append(chk, title, meta);
    listPrioritarias.appendChild(li);
  }
}

function seleccionarFecha(iso) {
  fechaSeleccionada = iso;
  const dt = parseIso(iso);
  calAnio = dt.getFullYear();
  calMes = dt.getMonth();
  renderCalendario();
  renderAgendaDia();
}

function renderCalendario() {
  lblMesAno.textContent = `${NOMBRE_MESES[calMes]} ${calAnio}`;
  calGrid.innerHTML = "";

  const primerDia = new Date(calAnio, calMes, 1);
  const offset = (primerDia.getDay() + 6) % 7; // Lunes = 0
  const totalDias = new Date(calAnio, calMes + 1, 0).getDate();
  const hoy = hoyIso();

  for (let i = 0; i < offset; i++) {
    const empty = document.createElement("div");
    empty.className = "cal-empty";
    calGrid.appendChild(empty);
  }

  for (let d = 1; d <= totalDias; d++) {
    const iso = toIsoDate(calAnio, calMes, d);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";
    btn.textContent = String(d);

    if (iso === hoy) btn.classList.add("today");
    if (iso === fechaSeleccionada) btn.classList.add("selected");

    const delDia = tareas.filter((t) => t.fecha === iso && !t.completada);
    if (delDia.length > 0) {
      btn.classList.add("has-tasks");
      if (delDia.some(esAtrasada)) btn.classList.add("has-late");
    }

    btn.addEventListener("click", () => {
      fechaSeleccionada = iso;
      renderCalendario();
      renderAgendaDia();
    });

    calGrid.appendChild(btn);
  }

  const pendSel = tareas.filter((t) => t.fecha === fechaSeleccionada && !t.completada).length;
  lblDiaResumen.textContent = `${pendSel} pendiente${pendSel === 1 ? "" : "s"}`;
}

function crearElementoTarea(t) {
  const li = document.createElement("li");
  li.className = `task-item${t.completada ? " done" : ""}`;

  const chk = document.createElement("button");
  chk.type = "button";
  chk.className = "task-check";
  chk.textContent = t.completada ? "✓" : "";
  chk.addEventListener("click", () => alternarTarea(t.id));

  const main = document.createElement("div");
  main.className = "task-main";

  const title = document.createElement("span");
  title.className = "task-title";
  title.textContent = t.titulo;

  const meta = document.createElement("div");
  meta.className = "task-meta";
  meta.innerHTML = `
    <span class="tag">${t.hora || "Sin hora"}</span>
    <span class="tag">${t.etiqueta}</span>
    <span class="tag tag-${t.prioridad}">${t.prioridad}</span>
  `;
  main.append(title, meta);

  const del = document.createElement("button");
  del.type = "button";
  del.className = "task-del";
  del.textContent = "✕";
  del.title = "Eliminar";
  del.addEventListener("click", () => eliminarTarea(t.id));

  li.append(chk, main, del);
  return li;
}

function renderAgendaDia() {
  const dt = parseIso(fechaSeleccionada);
  const esHoy = fechaSeleccionada === hoyIso();
  const textoFecha = dt.toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  lblDiaSel.textContent = esHoy ? `Hoy · ${textoFecha}` : textoFecha;

  let delDia = tareas.filter((t) => t.fecha === fechaSeleccionada);
  if (categoriaFiltro !== "Todas") {
    delDia = delDia.filter((t) => t.etiqueta === categoriaFiltro);
  }

  const pend = delDia.filter((t) => !t.completada).length;
  lblDiaSub.textContent = `${delDia.length} tarea${delDia.length === 1 ? "" : "s"} (${pend} pendiente${pend === 1 ? "" : "s"})`;

  dayGroups.innerHTML = "";
  emptyDay.hidden = delDia.length > 0;
  if (!delDia.length) return;

  // Ordenar base: pendientes arriba, luego hora/prioridad
  const pesoPrio = { alta: 0, media: 1, baja: 2 };
  const ordenadas = [...delDia].sort((a, b) => {
    if (a.completada !== b.completada) return a.completada ? 1 : -1;
    if (modoVista === "hora") {
      const ha = a.hora || "99:99";
      const hb = b.hora || "99:99";
      if (ha !== hb) return ha.localeCompare(hb);
    }
    return (pesoPrio[a.prioridad] ?? 1) - (pesoPrio[b.prioridad] ?? 1);
  });

  const grupos = new Map();
  if (modoVista === "hora") {
    for (const t of ordenadas) {
      const clave = t.hora ? `🕒 ${t.hora}` : "📌 Sin hora asignada";
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push(t);
    }
  } else {
    const ordenCats = ["Urgente", "Trabajo", "Seguimiento", "Personal"];
    for (const cat of ordenCats) {
      const items = ordenadas.filter((t) => t.etiqueta === cat);
      if (items.length) grupos.set(`📁 ${cat}`, items);
    }
  }

  for (const [tituloGrupo, items] of grupos.entries()) {
    const block = document.createElement("div");
    block.className = "group-block";

    const heading = document.createElement("div");
    heading.className = "group-heading";
    heading.textContent = `${tituloGrupo} (${items.length})`;

    const ul = document.createElement("ul");
    ul.className = "group-list";
    for (const t of items) ul.appendChild(crearElementoTarea(t));

    block.append(heading, ul);
    dayGroups.appendChild(block);
  }
}

function renderProgresoHoy() {
  const hoy = hoyIso();
  const deHoy = tareas.filter((t) => t.fecha === hoy);
  const hechas = deHoy.filter((t) => t.completada).length;
  const pct = deHoy.length > 0 ? Math.round((hechas / deHoy.length) * 100) : 0;
  lblProgresoPct.textContent = `${pct}%`;
  progressFill.style.width = `${pct}%`;
}

function renderAll() {
  renderProgresoHoy();
  renderAlertas();
  renderCalendario();
  renderAgendaDia();
}

function revisarAvisos() {
  const hoy = hoyIso();
  const hhmm = horaActualHHMM();
  for (const t of tareas) {
    if (t.completada || t.fecha !== hoy || !t.hora) continue;
    const key = `${t.id}_${hoy}_${t.hora}`;
    if (t.hora === hhmm && !avisosEnviados.has(key)) {
      avisosEnviados.add(key);
      showToast(`⏰ ${t.titulo}`);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("ToDo Trabajo", { body: `${t.hora} — ${t.titulo}` });
      }
    }
  }
}

function actualizarBotonNotif() {
  if (!("Notification" in window)) {
    btnNotifPerm.hidden = true;
    return;
  }
  if (Notification.permission === "granted") {
    btnNotifPerm.textContent = "🔔 Avisos de escritorio activos";
  }
}

// Eventos
taskForm.addEventListener("submit", agregarTarea);

btnPrevMes.addEventListener("click", () => {
  calMes -= 1;
  if (calMes < 0) {
    calMes = 11;
    calAnio -= 1;
  }
  renderCalendario();
});

btnNextMes.addEventListener("click", () => {
  calMes += 1;
  if (calMes > 11) {
    calMes = 0;
    calAnio += 1;
  }
  renderCalendario();
});

btnIrHoy.addEventListener("click", () => seleccionarFecha(hoyIso()));

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    modoVista = btn.dataset.mode;
    renderAgendaDia();
  });
});

document.querySelectorAll(".cat-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".cat-pill").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    categoriaFiltro = btn.dataset.cat;
    renderAgendaDia();
  });
});

// Modal Ajustes
btnOpenSettings.addEventListener("click", () => {
  settingsBackdrop.hidden = false;
});
btnCloseSettings.addEventListener("click", () => {
  settingsBackdrop.hidden = true;
});
settingsBackdrop.addEventListener("click", (e) => {
  if (e.target === settingsBackdrop) settingsBackdrop.hidden = true;
});

document.querySelectorAll(".theme-dot").forEach((btn) => {
  btn.addEventListener("click", () => aplicarTema(btn.dataset.themePick));
});

btnNotifPerm.addEventListener("click", async () => {
  if (!("Notification" in window)) return;
  const perm = await Notification.requestPermission();
  actualizarBotonNotif();
  if (perm === "granted") showToast("🔔 Avisos activados");
});

btnClearDone.addEventListener("click", () => {
  limpiarCompletadas();
  settingsBackdrop.hidden = true;
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}

// Inicialización
lblFechaHoy.textContent = new Date().toLocaleDateString("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
aplicarTema(localStorage.getItem(THEME_KEY) || "dark-blue");
actualizarBotonNotif();
cargarCache();
renderAll();
sincronizar();
setInterval(revisarAvisos, 30000);
