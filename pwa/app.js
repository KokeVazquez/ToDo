import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TABLA_TAREAS } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const CACHE_KEY = "todo_work_cache_v1";
const THEME_KEY = "todo_work_theme_v1";

let tareas = [];
let vistaActual = "hoy";
let filtroTexto = "";
const avisosEnviados = new Set();

// DOM
const lblFechaHoy = document.getElementById("lbl-fecha-hoy");
const syncDot = document.getElementById("sync-status");
const lblProgresoPct = document.getElementById("lbl-progreso-pct");
const progressFill = document.getElementById("progress-fill");
const statPendientes = document.getElementById("stat-pendientes");
const statCompletadas = document.getElementById("stat-completadas");

const cntHoy = document.getElementById("cnt-hoy");
const cntProximas = document.getElementById("cnt-proximas");
const cntTodas = document.getElementById("cnt-todas");
const cntCompletadas = document.getElementById("cnt-completadas");

const taskForm = document.getElementById("task-form");
const inpTitulo = document.getElementById("inp-titulo");
const inpFecha = document.getElementById("inp-fecha");
const inpHora = document.getElementById("inp-hora");
const inpPrioridad = document.getElementById("inp-prioridad");
const inpEtiqueta = document.getElementById("inp-etiqueta");
const inpBuscar = document.getElementById("inp-buscar");
const lblViewTitle = document.getElementById("lbl-view-title");
const taskList = document.getElementById("task-list");
const emptyState = document.getElementById("empty-state");
const btnClearDone = document.getElementById("btn-clear-done");
const btnNotifPerm = document.getElementById("btn-notif-perm");
const toastEl = document.getElementById("toast");

let toastTimer = null;

function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

// Temas personalizables
function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
  localStorage.setItem(THEME_KEY, tema);
  document.querySelectorAll(".theme-dot").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themePick === tema);
  });
}

// Caché local
function cargarCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) tareas = parsed;
    }
  } catch {
    // Ignorar caché inválido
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
      .order("completada", { ascending: true })
      .order("fecha", { ascending: true })
      .order("hora", { ascending: true });

    if (error) throw error;
    tareas = data || [];
    guardarCache();
    setSyncState("synced", "Sincronizado con Supabase");
    render();
  } catch (err) {
    console.error("Error sincronizando ToDo:", err);
    setSyncState("offline", "Sin conexión (caché local)");
  }
}

async function agregarTarea(e) {
  e.preventDefault();
  const titulo = inpTitulo.value.trim();
  if (!titulo) return;

  const nueva = {
    titulo,
    fecha: inpFecha.value || hoyIso(),
    hora: inpHora.value || "",
    prioridad: inpPrioridad.value || "media",
    etiqueta: inpEtiqueta.value || "Trabajo",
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
    tareas.unshift(data);
    guardarCache();
    setSyncState("synced", "Sincronizado");

    inpTitulo.value = "";
    inpHora.value = "";
    render();
    showToast("✓ Tarea agregada");
  } catch (err) {
    console.error(err);
    setSyncState("offline", "Error al guardar");
    showToast("✕ No se pudo guardar en Supabase", true);
  }
}

async function alternarTarea(id) {
  const idx = tareas.findIndex((t) => t.id === id);
  if (idx === -1) return;
  const actual = tareas[idx];
  const nuevoEstado = !actual.completada;
  const completadaAt = nuevoEstado ? new Date().toISOString() : null;

  actual.completada = nuevoEstado;
  actual.completada_at = completadaAt;
  render();

  setSyncState("syncing", "Actualizando...");
  try {
    const { error } = await supabase
      .from(TABLA_TAREAS)
      .update({ completada: nuevoEstado, completada_at: completadaAt })
      .eq("id", id);

    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
  } catch (err) {
    console.error(err);
    actual.completada = !nuevoEstado;
    render();
    setSyncState("offline", "Error al actualizar");
    showToast("✕ Error al actualizar", true);
  }
}

async function eliminarTarea(id) {
  const prev = [...tareas];
  tareas = tareas.filter((t) => t.id !== id);
  render();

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
    render();
    setSyncState("offline", "Error al eliminar");
    showToast("✕ No se pudo eliminar", true);
  }
}

async function limpiarCompletadas() {
  const ids = tareas.filter((t) => t.completada).map((t) => t.id);
  if (!ids.length) return showToast("No hay tareas completadas");

  const prev = [...tareas];
  tareas = tareas.filter((t) => !t.completada);
  render();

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
    render();
    showToast("✕ Error al limpiar", true);
  }
}

function ordenarTareas(lista) {
  const pesoPrio = { alta: 0, media: 1, baja: 2 };
  return [...lista].sort((a, b) => {
    if (a.completada !== b.completada) return a.completada ? 1 : -1;
    if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
    const pa = pesoPrio[a.prioridad] ?? 1;
    const pb = pesoPrio[b.prioridad] ?? 1;
    if (pa !== pb) return pa - pb;
    return (a.hora || "99:99").localeCompare(b.hora || "99:99");
  });
}

function formatearFechaCorta(iso) {
  if (!iso) return "";
  if (iso === hoyIso()) return "Hoy";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

function render() {
  const hoy = hoyIso();
  const tareasHoy = tareas.filter((t) => t.fecha === hoy);
  const hechasHoy = tareasHoy.filter((t) => t.completada).length;
  const totalHoy = tareasHoy.length;
  const pct = totalHoy > 0 ? Math.round((hechasHoy / totalHoy) * 100) : 0;

  lblProgresoPct.textContent = `${pct}%`;
  progressFill.style.width = `${pct}%`;
  statPendientes.textContent = String(tareasHoy.filter((t) => !t.completada).length);
  statCompletadas.textContent = String(hechasHoy);

  const listaHoy = tareas.filter((t) => t.fecha <= hoy && !t.completada);
  const listaProximas = tareas.filter((t) => t.fecha > hoy && !t.completada);
  const listaTodas = tareas.filter((t) => !t.completada);
  const listaCompletadas = tareas.filter((t) => t.completada);

  cntHoy.textContent = String(listaHoy.length);
  cntProximas.textContent = String(listaProximas.length);
  cntTodas.textContent = String(listaTodas.length);
  cntCompletadas.textContent = String(listaCompletadas.length);

  const titulos = {
    hoy: "Tareas de hoy (y vencidas)",
    proximas: "Próximas tareas",
    todas: "Todas las pendientes",
    completadas: "Historial completado",
  };
  lblViewTitle.textContent = titulos[vistaActual] || "Tareas";

  let visibles =
    vistaActual === "hoy"
      ? listaHoy
      : vistaActual === "proximas"
      ? listaProximas
      : vistaActual === "todas"
      ? listaTodas
      : listaCompletadas;

  if (filtroTexto) {
    const q = filtroTexto.toLowerCase();
    visibles = visibles.filter(
      (t) =>
        t.titulo.toLowerCase().includes(q) ||
        (t.etiqueta || "").toLowerCase().includes(q)
    );
  }

  visibles = ordenarTareas(visibles);
  taskList.innerHTML = "";
  emptyState.hidden = visibles.length > 0;

  for (const t of visibles) {
    const li = document.createElement("li");
    li.className = `task-item${t.completada ? " done" : ""}`;

    const chk = document.createElement("button");
    chk.type = "button";
    chk.className = "task-check";
    chk.setAttribute("aria-label", t.completada ? "Marcar pendiente" : "Marcar completada");
    chk.textContent = t.completada ? "✓" : "";
    chk.addEventListener("click", () => alternarTarea(t.id));

    const body = document.createElement("div");
    body.className = "task-body";

    const title = document.createElement("span");
    title.className = "task-title";
    title.textContent = t.titulo;

    const badges = document.createElement("div");
    badges.className = "task-badges";
    badges.innerHTML = `
      <span class="badge">${formatearFechaCorta(t.fecha)}${t.hora ? ` · ${t.hora}` : ""}</span>
      <span class="badge badge-prio-${t.prioridad}">${t.prioridad}</span>
      <span class="badge">${t.etiqueta}</span>
    `;
    body.append(title, badges);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "task-del";
    del.title = "Eliminar tarea";
    del.textContent = "✕";
    del.addEventListener("click", () => eliminarTarea(t.id));

    li.append(chk, body, del);
    taskList.appendChild(li);
  }
}

// Avisos mientras la app está abierta en PC
function revisarAvisos() {
  const ahora = new Date();
  const hoy = hoyIso();
  const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;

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
btnClearDone.addEventListener("click", limpiarCompletadas);
inpBuscar.addEventListener("input", (e) => {
  filtroTexto = e.target.value.trim();
  render();
});

document.querySelectorAll(".view-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".view-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    vistaActual = btn.dataset.view;
    render();
  });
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

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}

// Inicio
lblFechaHoy.textContent = new Date().toLocaleDateString("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
inpFecha.value = hoyIso();
aplicarTema(localStorage.getItem(THEME_KEY) || "dark-blue");
actualizarBotonNotif();
cargarCache();
render();
sincronizar();
setInterval(revisarAvisos, 30000);
