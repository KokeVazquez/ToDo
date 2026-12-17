import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TABLA_TAREAS } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const CACHE_KEY = "todo_work_cache_v3";
const THEME_KEY = "todo_work_theme_v1";
const CATS_KEY = "todo_work_categories_v1";

const DEFAULT_CATEGORIAS = [
  { name: "Trabajo", color: "#388BFD" },
  { name: "Urgente", color: "#F85149" },
  { name: "Seguimiento", color: "#F59E0B" },
  { name: "Personal", color: "#3FB950" },
];

const NOMBRE_MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const AVISO_LABELS = {
  none: "",
  aviso_0: "A la hora",
  aviso_5: "5m antes",
  aviso_15: "15m antes",
  aviso_30: "30m antes",
};

let tareas = [];
let categorias = [];
let fechaSeleccionada = hoyIso();
let calAnio = new Date().getFullYear();
let calMes = new Date().getMonth();
let modoVista = "hora";
let categoriaFiltro = "Todas";
const avisosEnviados = new Set();

// DOM
const lblFechaHoy = document.getElementById("lbl-fecha-hoy");
const lblProgresoPct = document.getElementById("lbl-progreso-pct");
const progressFill = document.getElementById("progress-fill");
const syncDot = document.getElementById("sync-status");

const panelAtrasadas = document.getElementById("panel-atrasadas");
const cntAtrasadas = document.getElementById("cnt-atrasadas");
const listAtrasadas = document.getElementById("list-atrasadas");
const emptyAtrasadas = document.getElementById("empty-atrasadas");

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
const inpAviso = document.getElementById("inp-aviso");
const dayGroups = document.getElementById("day-groups");
const emptyDay = document.getElementById("empty-day");

const btnOpenSettings = document.getElementById("btn-open-settings");
const btnCloseSettings = document.getElementById("btn-close-settings");
const settingsBackdrop = document.getElementById("settings-backdrop");
const btnNotifPerm = document.getElementById("btn-notif-perm");
const btnClearDone = document.getElementById("btn-clear-done");

const catPillsEl = document.getElementById("cat-pills");
const catBackdrop = document.getElementById("cat-backdrop");
const btnCloseCat = document.getElementById("btn-close-cat");
const catForm = document.getElementById("cat-form");
const inpCatNombre = document.getElementById("inp-cat-nombre");
const inpCatColor = document.getElementById("inp-cat-color");
const catManageList = document.getElementById("cat-manage-list");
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

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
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
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
}

function sonarChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Audio no disponible
  }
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

  const hora = inpHora.value || "";
  const aviso = hora ? inpAviso.value : "none";

  const nueva = {
    titulo,
    fecha: fechaSeleccionada,
    hora,
    prioridad: aviso,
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
    showToast("✓ Recordatorio agregado");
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
    showToast("🗑 Eliminada");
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

function renderAtrasadas() {
  const atrasadas = tareas
    .filter(esAtrasada)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || "99:99").localeCompare(b.hora || "99:99"));

  panelAtrasadas.hidden = atrasadas.length === 0;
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
  const offset = (primerDia.getDay() + 6) % 7;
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

function hexToRgba(hex, alpha) {
  const clean = (hex || "#388BFD").replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 56;
  const g = parseInt(clean.slice(2, 4), 16) || 139;
  const b = parseInt(clean.slice(4, 6), 16) || 253;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function cargarCategorias() {
  try {
    const raw = localStorage.getItem(CATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        categorias = parsed;
        return;
      }
    }
  } catch {
    // Ignorar
  }
  categorias = [...DEFAULT_CATEGORIAS];
}

function guardarCategorias() {
  try {
    localStorage.setItem(CATS_KEY, JSON.stringify(categorias));
  } catch {
    // Ignorar
  }
}

function eliminarCategoria(nombre) {
  if (categorias.length <= 1) {
    showToast("Debe quedar al menos 1 categoría", true);
    return;
  }
  if (!confirm(`¿Eliminar la categoría "${nombre}"?`)) return;
  categorias = categorias.filter((c) => c.name !== nombre);
  if (categoriaFiltro === nombre) categoriaFiltro = "Todas";
  guardarCategorias();
  renderCategorias();
  renderAgendaDia();
  showToast(`🗑 Categoría "${nombre}" eliminada`);
}
function getCategoriaColor(nombre) {
  const found = categorias.find((c) => c.name.toLowerCase() === (nombre || "").toLowerCase());
  return found ? found.color : "#388BFD";
}

function renderCategorias() {
  // 1. Píldoras de filtro + botón +
  catPillsEl.innerHTML = "";
  const btnTodas = document.createElement("button");
  btnTodas.type = "button";
  btnTodas.className = `cat-pill${categoriaFiltro === "Todas" ? " active" : ""}`;
  btnTodas.textContent = "Todas";
  btnTodas.addEventListener("click", () => {
    categoriaFiltro = "Todas";
    renderCategorias();
    renderAgendaDia();
  });
  catPillsEl.appendChild(btnTodas);

  for (const cat of categorias) {
    const btn = document.createElement("button");
    btn.type = "button";
    const isActive = categoriaFiltro === cat.name;
    btn.className = `cat-pill${isActive ? " active" : ""}`;
    btn.textContent = cat.name;
    btn.title = "Clic para filtrar · Clic derecho o mantén presionado para eliminar";
    btn.style.color = cat.color;
    btn.style.borderColor = isActive ? cat.color : hexToRgba(cat.color, 0.5);
    btn.style.backgroundColor = isActive ? hexToRgba(cat.color, 0.18) : "";

    let holdTimer = null;
    let didHold = false;
    btn.addEventListener("pointerdown", () => {
      didHold = false;
      holdTimer = setTimeout(() => {
        didHold = true;
        eliminarCategoria(cat.name);
      }, 550);
    });
    const cancelHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
    };
    btn.addEventListener("pointerup", cancelHold);
    btn.addEventListener("pointerleave", cancelHold);
    btn.addEventListener("pointercancel", cancelHold);
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      cancelHold();
      eliminarCategoria(cat.name);
    });
    btn.addEventListener("click", () => {
      if (didHold) return;
      categoriaFiltro = cat.name;
      renderCategorias();
      renderAgendaDia();
    });
    catPillsEl.appendChild(btn);
  }

  const btnAddCat = document.createElement("button");
  btnAddCat.type = "button";
  btnAddCat.className = "cat-pill-add";
  btnAddCat.title = "Agregar o editar categorías";
  btnAddCat.textContent = "+";
  btnAddCat.addEventListener("click", () => {
    catBackdrop.hidden = false;
    inpCatNombre.focus();
  });
  catPillsEl.appendChild(btnAddCat);

  // 2. Select del formulario
  const prevVal = inpCategoria.value;
  inpCategoria.innerHTML = "";
  for (const cat of categorias) {
    const opt = document.createElement("option");
    opt.value = cat.name;
    opt.textContent = cat.name;
    inpCategoria.appendChild(opt);
  }
  if (categorias.some((c) => c.name === prevVal)) {
    inpCategoria.value = prevVal;
  }

  // 3. Lista dentro del modal de categorías
  catManageList.innerHTML = "";
  for (const cat of categorias) {
    const li = document.createElement("li");
    li.className = "cat-manage-item";
    li.innerHTML = `
      <span class="cat-manage-left">
        <span class="cat-manage-dot" style="background:${cat.color}"></span>
        <span>${cat.name}</span>
      </span>
    `;
    if (categorias.length > 1) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "cat-manage-del";
      del.textContent = "✕";
      del.title = "Eliminar categoría";
      del.addEventListener("click", () => {
        categorias = categorias.filter((c) => c.name !== cat.name);
        if (categoriaFiltro === cat.name) categoriaFiltro = "Todas";
        guardarCategorias();
        renderCategorias();
        renderAgendaDia();
      });
      li.appendChild(del);
    }
    catManageList.appendChild(li);
  }
}

async function cambiarCategoriaTarea(id, nuevaCat) {
  const t = tareas.find((x) => x.id === id);
  if (!t || t.etiqueta === nuevaCat) return;
  const prevCat = t.etiqueta;
  t.etiqueta = nuevaCat;
  renderAgendaDia();

  setSyncState("syncing", "Moviendo...");
  try {
    const { error } = await supabase
      .from(TABLA_TAREAS)
      .update({ etiqueta: nuevaCat })
      .eq("id", id);

    if (error) throw error;
    guardarCache();
    setSyncState("synced", "Sincronizado");
    showToast(`Movida a ${nuevaCat} ✓`);
  } catch (err) {
    console.error(err);
    t.etiqueta = prevCat;
    renderAgendaDia();
    setSyncState("offline", "Error al mover");
    showToast("✕ Error al cambiar categoría", true);
  }
}

function crearElementoTarea(t) {
  const catColor = getCategoriaColor(t.etiqueta);
  const li = document.createElement("li");
  li.className = `task-item${t.completada ? " done" : ""}`;
  li.style.borderColor = hexToRgba(catColor, 0.65);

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
  main.appendChild(title);

  // Solo mostrar hora y aviso si tiene hora asignada (sin etiquetas redundantes)
  if (t.hora) {
    const timeRow = document.createElement("div");
    timeRow.className = "task-time-row";
    const avisoTxt = AVISO_LABELS[t.prioridad] ? ` · 🔔 ${AVISO_LABELS[t.prioridad]}` : "";
    timeRow.textContent = `🕒 ${t.hora}${avisoTxt}`;
    main.appendChild(timeRow);
  }

  const selCat = document.createElement("select");
  selCat.className = "task-cat-select";
  selCat.title = "Cambiar categoría";
  selCat.style.color = catColor;
  selCat.style.borderColor = hexToRgba(catColor, 0.45);
  for (const cat of categorias) {
    const opt = document.createElement("option");
    opt.value = cat.name;
    opt.textContent = cat.name;
    selCat.appendChild(opt);
  }
  if (!categorias.some((c) => c.name === t.etiqueta)) {
    const extraOpt = document.createElement("option");
    extraOpt.value = t.etiqueta;
    extraOpt.textContent = t.etiqueta;
    selCat.appendChild(extraOpt);
  }
  selCat.value = t.etiqueta;
  selCat.addEventListener("change", () => cambiarCategoriaTarea(t.id, selCat.value));

  const del = document.createElement("button");
  del.type = "button";
  del.className = "task-del";
  del.textContent = "✕";
  del.title = "Eliminar";
  del.addEventListener("click", () => eliminarTarea(t.id));

  li.append(chk, main, selCat, del);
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

  const ordenadas = [...delDia].sort((a, b) => {
    if (a.completada !== b.completada) return a.completada ? 1 : -1;
    const ha = a.hora || "99:99";
    const hb = b.hora || "99:99";
    return ha.localeCompare(hb);
  });

  const grupos = new Map();
  if (modoVista === "hora") {
    for (const t of ordenadas) {
      const clave = t.hora ? `🕒 ${t.hora}` : "📌 Sin hora";
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push(t);
    }
  } else {
    const vistasCats = new Set();
    for (const cat of categorias) {
      const items = ordenadas.filter((t) => t.etiqueta === cat.name);
      if (items.length) {
        grupos.set(cat.name, items);
        vistasCats.add(cat.name);
      }
    }
    const extras = ordenadas.filter((t) => !vistasCats.has(t.etiqueta));
    if (extras.length) {
      for (const t of extras) {
        const key = t.etiqueta || "Otras";
        if (!grupos.has(key)) grupos.set(key, []);
        grupos.get(key).push(t);
      }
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
  renderAtrasadas();
  renderCalendario();
  renderAgendaDia();
}

// Sistema de notificaciones programadas (A la hora / 5 / 15 / 30 min antes)
function revisarAvisos() {
  const hoy = hoyIso();
  const nowMin = toMinutes(horaActualHHMM());

  for (const t of tareas) {
    if (t.completada || t.fecha !== hoy || !t.hora) continue;
    const aviso = t.prioridad || "aviso_0";
    if (!aviso.startsWith("aviso_")) continue;

    const anticipacion = parseInt(aviso.replace("aviso_", ""), 10);
    if (Number.isNaN(anticipacion)) continue;

    const targetMin = toMinutes(t.hora) - anticipacion;
    const key = `${t.id}_${hoy}_${t.hora}_${anticipacion}`;
    if (nowMin === targetMin && !avisosEnviados.has(key)) {
      avisosEnviados.add(key);
      const detalle = anticipacion === 0 ? `Ahora (${t.hora})` : `En ${anticipacion} min (${t.hora})`;
      sonarChime();
      showToast(`⏰ ${detalle}: ${t.titulo}`);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`Recordatorio · ${t.etiqueta}`, {
          body: `${detalle} — ${t.titulo}`,
        });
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

// Eventos de modal categorías
btnCloseCat.addEventListener("click", () => {
  catBackdrop.hidden = true;
});
catBackdrop.addEventListener("click", (e) => {
  if (e.target === catBackdrop) catBackdrop.hidden = true;
});

document.querySelectorAll(".cat-swatch").forEach((sw) => {
  sw.addEventListener("click", () => {
    document.querySelectorAll(".cat-swatch").forEach((s) => s.classList.remove("active"));
    sw.classList.add("active");
    inpCatColor.value = sw.dataset.color;
  });
});

catForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const nombre = inpCatNombre.value.trim();
  const color = inpCatColor.value || "#388BFD";
  if (!nombre) return;

  const existente = categorias.find((c) => c.name.toLowerCase() === nombre.toLowerCase());
  if (existente) {
    existente.color = color;
  } else {
    categorias.push({ name: nombre, color });
  }
  guardarCategorias();
  renderCategorias();
  inpCategoria.value = existente ? existente.name : nombre;
  renderAgendaDia();
  inpCatNombre.value = "";
  catBackdrop.hidden = true;
  showToast(`✓ Categoría "${nombre}" guardada`);
});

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
cargarCategorias();
renderCategorias();
cargarCache();
renderAll();
sincronizar();
setInterval(revisarAvisos, 15000);
