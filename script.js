"use strict";

// -----------------------------------------------------------------------------
// Configuración y utilidades
// -----------------------------------------------------------------------------

const API_URL = "https://jsonplaceholder.typicode.com/todos";
const STORAGE_KEY = "studyflow_tareas_v1";
const PRIORIDAD_VALOR = { alta: 3, media: 2, baja: 1 };

// Devuelve una promesa que se resuelve sola pasados los milisegundos indicados.
// Se usa para simular el tiempo de espera de un guardado real (ver guardarDesdeFormulario).
const esperar = (milisegundos) => new Promise((resolve) => setTimeout(resolve, milisegundos));

// Genera un identificador único para cada tarea nueva.
// Usa crypto.randomUUID() si el navegador lo soporta; si no, arma un id alternativo
// combinando la fecha actual con un número aleatorio (fallback para navegadores viejos).
const generarId = () => {
    if (globalThis.crypto?.randomUUID) {
        return globalThis.crypto.randomUUID();
    }

    return `tarea-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

// Convierte cualquier valor de fecha recibido (string, Date, etc.) a formato ISO estándar.
// Si la fecha no es válida o no llega ningún valor, devuelve null en vez de lanzar un error.
const normalizarFecha = (valor) => {
    if (!valor) return null;

    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
};

// Reemplaza caracteres especiales de HTML (&, <, >, ', ") por sus entidades equivalentes.
// Es una medida de seguridad contra XSS: evita que el texto que escribe el usuario
// (por ejemplo la descripción de una tarea) se interprete como HTML al insertarlo en el DOM.
const escaparHTML = (valor) => String(valor).replace(/[&<>'"]/g, (caracter) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#039;",
    "\"": "&quot;"
}[caracter]));

// Recibe una fecha en formato ISO y la muestra en formato legible para Chile
// (ej: "16 ago 2026, 14:30"). Si no hay fecha, avisa que no tiene fecha límite.
const formatearFecha = (fechaISO) => {
    if (!fechaISO) return "Sin fecha límite";

    return new Intl.DateTimeFormat("es-CL", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(new Date(fechaISO));
};

// Convierte una fecha ISO (guardada en UTC) al formato que necesita un input
// datetime-local (yyyy-MM-ddTHH:mm), ajustando la zona horaria del usuario.
// Se usa al abrir el formulario en modo edición, para precargar la fecha límite.
const convertirAFechaLocal = (fechaISO) => {
    if (!fechaISO) return "";

    const fecha = new Date(fechaISO);
    const desfase = fecha.getTimezoneOffset() * 60_000;
    return new Date(fecha.getTime() - desfase).toISOString().slice(0, 16);
};

// Arma un texto con la cantidad y la palabra en singular o plural según corresponda.
// Ej: textoCantidad(1, "tarea") -> "1 tarea" / textoCantidad(3, "tarea") -> "3 tareas".
const textoCantidad = (cantidad, singular, plural = `${singular}s`) => (
    `${cantidad} ${cantidad === 1 ? singular : plural}`
);

// -----------------------------------------------------------------------------
// Programación orientada a objetos
// -----------------------------------------------------------------------------

/**
 * Representa una única tarea académica (trabajo, prueba, proyecto, etc.).
 * Encapsula tanto los datos de la tarea como el comportamiento asociado a ella
 * (cambiar estado, actualizarse, saber si está vencida, exportarse a JSON).
 */
class Tarea {
    // El constructor recibe un objeto con valores por defecto para cada propiedad,
    // así se puede crear una tarea pasando solo la descripción (ej: new Tarea({ descripcion: "..." }))
    // y el resto de los campos se completan automáticamente.
    constructor({
        id = generarId(),
        descripcion = "",
        categoria = "Estudio",
        prioridad = "media",
        estado = "pendiente",
        fechaCreacion = new Date().toISOString(),
        fechaLimite = null,
        origen = "local",
        sincronizada = false
    } = {}) {
        this.id = String(id);
        this.descripcion = String(descripcion).trim();
        this.categoria = String(categoria || "Estudio");
        this.prioridad = ["alta", "media", "baja"].includes(prioridad) ? prioridad : "media";
        this.estado = estado === "completada" || estado === true ? "completada" : "pendiente";
        this.fechaCreacion = normalizarFecha(fechaCreacion) || new Date().toISOString();
        this.fechaLimite = normalizarFecha(fechaLimite);
        this.origen = origen === "api" ? "api" : "local";
        this.sincronizada = Boolean(sincronizada);
    }

    cambiarEstado() {
        this.estado = this.estado === "pendiente" ? "completada" : "pendiente";
        // Un cambio local deja pendiente una nueva sincronización con la API.
        this.sincronizada = false;
        return this.estado;
    }

    eliminar(coleccion = []) {
        // La tarea define cómo retirarse de una colección; el gestor persiste el resultado.
        if (!Array.isArray(coleccion)) return [];
        return coleccion.filter((tarea) => String(tarea?.id) !== this.id);
    }

    actualizar(cambios = {}) {
        // Spread permite combinar los datos actuales con los cambios recibidos.
        const datosActualizados = { ...this.toJSON(), ...cambios };
        this.descripcion = String(datosActualizados.descripcion).trim();
        this.categoria = String(datosActualizados.categoria || "Estudio");
        this.prioridad = ["alta", "media", "baja"].includes(datosActualizados.prioridad)
            ? datosActualizados.prioridad
            : "media";
        this.fechaLimite = normalizarFecha(datosActualizados.fechaLimite);
        this.sincronizada = false;
        return this;
    }

    // Una tarea está vencida solo si sigue pendiente, tiene fecha límite
    // y esa fecha ya pasó respecto al momento actual (o al que se le indique).
    estaVencida(ahora = Date.now()) {
        return this.estado === "pendiente"
            && Boolean(this.fechaLimite)
            && new Date(this.fechaLimite).getTime() < ahora;
    }

    // Devuelve una versión "plana" de la tarea (objeto sin métodos), lista para
    // guardarse en localStorage o enviarse a la API mediante JSON.stringify.
    toJSON() {
        const {
            id, descripcion, categoria, prioridad, estado,
            fechaCreacion, fechaLimite, origen, sincronizada
        } = this;

        return {
            id, descripcion, categoria, prioridad, estado,
            fechaCreacion, fechaLimite, origen, sincronizada
        };
    }
}

/**
 * Administra la colección completa de tareas: agregar, editar, eliminar,
 * buscar, calcular estadísticas, y comunicarse con localStorage y la API.
 * Es la única clase que sabe "dónde" viven los datos; el resto del código
 * le pide las cosas a través de sus métodos en vez de tocar localStorage directamente.
 */
class GestorTareas {
    constructor(claveStorage) {
        this.claveStorage = claveStorage;
        this.migracionPendiente = false;
        this.tareas = this.cargarLocalStorage();

        // Si al cargar se detectó que existían tareas guardadas con la clave antigua
        // ("tareas"), se vuelven a guardar ya con la clave nueva de StudyFlow.
        if (this.migracionPendiente) {
            this.guardarLocalStorage();
        }
    }

    // Lee las tareas guardadas en localStorage y las reconstruye como instancias
    // de la clase Tarea. También contempla el caso de datos guardados con la
    // estructura antigua (solo texto) entregada por la docente, para no perderlos.
    cargarLocalStorage() {
        try {
            const datosStudyFlow = localStorage.getItem(this.claveStorage);
            const datosEstructuraBase = localStorage.getItem("tareas");
            const datosCrudos = datosStudyFlow ?? datosEstructuraBase;

            if (!datosCrudos) return [];
            this.migracionPendiente = datosStudyFlow === null && datosEstructuraBase !== null;

            const datos = JSON.parse(datosCrudos);
            if (!Array.isArray(datos)) return [];

            return datos
                .map((dato) => typeof dato === "string" ? { descripcion: dato } : dato)
                .filter((dato) => dato?.descripcion)
                .map((dato) => new Tarea(dato));
        } catch (error) {
            this.registrarActividad("No fue posible leer localStorage:", error.message);
            return [];
        }
    }

    // Convierte todas las tareas actuales a JSON y las persiste en localStorage.
    // Se llama después de cada operación que modifica la colección (agregar, editar, eliminar, etc.).
    guardarLocalStorage() {
        try {
            const datos = this.tareas.map((tarea) => tarea.toJSON());
            localStorage.setItem(this.claveStorage, JSON.stringify(datos));
        } catch (error) {
            this.registrarActividad("No fue posible guardar en localStorage:", error.message);
            throw error;
        }
    }

    // Agrega una tarea nueva al principio de la lista (para que aparezca primero)
    // y guarda el cambio inmediatamente. Acepta tanto un objeto plano como una instancia de Tarea.
    agregarTarea(datos) {
        const tarea = datos instanceof Tarea ? datos : new Tarea(datos);
        this.tareas = [tarea, ...this.tareas];
        this.guardarLocalStorage();
        this.registrarActividad("Tarea agregada:", tarea.descripcion);
        return tarea;
    }

    // El parámetro rest permite recibir cualquier cantidad de tareas importadas.
    agregarVarias(...nuevasTareas) {
        const idsExistentes = new Set(this.tareas.map(({ id }) => id));
        const tareasSinDuplicar = nuevasTareas.filter(({ id }) => !idsExistentes.has(id));

        this.tareas = [...tareasSinDuplicar, ...this.tareas];
        this.guardarLocalStorage();
        return tareasSinDuplicar.length;
    }

    // Busca una tarea por su id dentro de la colección actual.
    buscarPorId(id) {
        return this.tareas.find((tarea) => tarea.id === String(id));
    }

    // Busca la tarea, le pide a ella misma que se actualice con los nuevos datos
    // (delegando la lógica de validación a Tarea.actualizar) y persiste el cambio.
    actualizarTarea(id, cambios) {
        const tarea = this.buscarPorId(id);
        if (!tarea) throw new Error("La tarea que intentas editar no existe.");

        tarea.actualizar(cambios);
        this.guardarLocalStorage();
        return tarea;
    }

    // Alterna el estado de una tarea entre "pendiente" y "completada".
    cambiarEstado(id) {
        const tarea = this.buscarPorId(id);
        if (!tarea) throw new Error("La tarea seleccionada no existe.");

        tarea.cambiarEstado();
        this.guardarLocalStorage();
        return tarea;
    }

    // Elimina una tarea puntual de la colección. Devuelve true/false según si
    // encontró y eliminó la tarea, para que quien llame sepa si debe actualizar la interfaz.
    eliminarTarea(id) {
        const tarea = this.buscarPorId(id);
        if (!tarea) return false;

        this.tareas = tarea.eliminar(this.tareas);
        this.guardarLocalStorage();
        return true;
    }

    // Elimina todas las tareas marcadas como completadas de una sola vez
    // (usado por el botón "Eliminar completadas"). Devuelve cuántas se eliminaron.
    eliminarCompletadas() {
        const cantidadInicial = this.tareas.length;
        this.tareas = this.tareas.filter(({ estado }) => estado !== "completada");
        const eliminadas = cantidadInicial - this.tareas.length;

        if (eliminadas > 0) this.guardarLocalStorage();
        return eliminadas;
    }

    // Calcula las estadísticas que se muestran en el panel "Resumen del semestre":
    // total de tareas, pendientes, completadas y vencidas.
    obtenerResumen() {
        const total = this.tareas.length;
        const completadas = this.tareas.filter(({ estado }) => estado === "completada").length;
        const pendientes = total - completadas;
        const vencidas = this.tareas.filter((tarea) => tarea.estaVencida()).length;

        return { total, pendientes, completadas, vencidas };
    }

    // Marca una tarea como sincronizada con la API tras un envío POST exitoso.
    marcarSincronizada(id) {
        const tarea = this.buscarPorId(id);
        if (!tarea) return;

        tarea.sincronizada = true;
        this.guardarLocalStorage();
    }

    // Pide "limite" tareas de ejemplo a JSONPlaceholder (petición GET) y las
    // transforma en instancias de Tarea con categoría "Importada", listas para
    // sumarse a la agenda local. Si la API falla, propaga el error para que
    // quien la llamó pueda mostrar una notificación.
    async obtenerTareasDesdeAPI(limite = 5) {
        try {
            const respuesta = await fetch(`${API_URL}?_limit=${limite}`);
            if (!respuesta.ok) {
                throw new Error(`La API respondió con el estado ${respuesta.status}.`);
            }

            const datos = await respuesta.json();
            if (!Array.isArray(datos)) {
                throw new Error("La API devolvió un formato de datos inesperado.");
            }

            // slice garantiza el límite incluso si el servidor ignora el parámetro _limit.
            return datos.slice(0, limite).map(({ id, title, completed }, indice) => new Tarea({
                id: `api-${id}`,
                descripcion: title,
                categoria: "Importada",
                prioridad: ["baja", "media", "alta"][indice % 3],
                estado: completed ? "completada" : "pendiente",
                origen: "api",
                sincronizada: true
            }));
        } catch (error) {
            this.registrarActividad("Error al recuperar tareas desde la API:", error.message);
            throw error;
        }
    }

    // Envía una tarea local a JSONPlaceholder mediante POST, a modo demostrativo
    // (la API no guarda el dato de forma permanente, pero responde como si lo hiciera).
    async guardarTareaEnAPI(tarea) {
        try {
            // Destructuring selecciona únicamente los datos que necesita la API.
            const { descripcion, estado } = tarea;
            const respuesta = await fetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json; charset=UTF-8" },
                body: JSON.stringify({
                    title: descripcion,
                    completed: estado === "completada",
                    userId: 1
                })
            });

            if (!respuesta.ok) {
                throw new Error(`La API respondió con el estado ${respuesta.status}.`);
            }

            return await respuesta.json();
        } catch (error) {
            this.registrarActividad("Error al guardar una tarea en la API:", error.message);
            throw error;
        }
    }

    // Centraliza los mensajes de log de la aplicación con un prefijo común,
    // para poder identificarlos fácilmente en la consola del navegador.
    registrarActividad(...mensajes) {
        console.info("[StudyFlow]", ...mensajes);
    }
}

// -----------------------------------------------------------------------------
// Referencias del DOM y estado de la interfaz
// -----------------------------------------------------------------------------

const elementos = {
    form: document.getElementById("formTarea"),
    descripcion: document.getElementById("descripcion"),
    categoria: document.getElementById("categoria"),
    prioridad: document.getElementById("prioridad"),
    fechaLimite: document.getElementById("fechaLimite"),
    btnGuardar: document.getElementById("btnGuardar"),
    textoBtnGuardar: document.getElementById("textoBtnGuardar"),
    iconoGuardar: document.getElementById("iconoGuardar"),
    spinnerGuardar: document.getElementById("spinnerGuardar"),
    btnCancelarEdicion: document.getElementById("btnCancelarEdicion"),
    estadoFormulario: document.getElementById("estadoFormulario"),
    contadorCaracteres: document.getElementById("contadorCaracteres"),
    lista: document.getElementById("listaTareas"),
    estadoVacio: document.getElementById("estadoVacio"),
    tituloEstadoVacio: document.getElementById("tituloEstadoVacio"),
    textoEstadoVacio: document.getElementById("textoEstadoVacio"),
    buscador: document.getElementById("buscador"),
    filtroEstado: document.getElementById("filtroEstado"),
    filtroCategoria: document.getElementById("filtroCategoria"),
    ordenTareas: document.getElementById("ordenTareas"),
    conteoResultados: document.getElementById("conteoResultados"),
    totalTareas: document.getElementById("totalTareas"),
    tareasPendientes: document.getElementById("tareasPendientes"),
    tareasCompletadas: document.getElementById("tareasCompletadas"),
    tareasVencidas: document.getElementById("tareasVencidas"),
    textoProgreso: document.getElementById("textoProgreso"),
    progresoSemestre: document.getElementById("progresoSemestre"),
    barraProgreso: document.getElementById("barraProgreso"),
    btnImportarApi: document.getElementById("btnImportarApi"),
    textoImportarApi: document.getElementById("textoImportarApi"),
    spinnerApi: document.getElementById("spinnerApi"),
    btnEliminarCompletadas: document.getElementById("btnEliminarCompletadas"),
    estadoApi: document.getElementById("estadoApi"),
    textoEstadoApi: document.getElementById("textoEstadoApi"),
    notificaciones: document.getElementById("notificaciones")
};

const gestor = new GestorTareas(STORAGE_KEY);
let idEnEdicion = null;
let firmaVencidasRenderizada = "";

const filtros = {
    texto: "",
    estado: "todas",
    categoria: "todas",
    orden: "fechaLimite"
};

// -----------------------------------------------------------------------------
// Renderizado y presentación
// -----------------------------------------------------------------------------

// Aplica sobre gestor.tareas los filtros activos (texto, categoría, estado)
// y el criterio de orden elegido por el usuario. Devuelve solo la lista que
// realmente debe mostrarse en pantalla, sin tocar los datos originales.
const obtenerTareasVisibles = () => {
    const busqueda = filtros.texto.toLocaleLowerCase("es");

    return gestor.tareas
        .filter((tarea) => {
            const coincideTexto = `${tarea.descripcion} ${tarea.categoria}`
                .toLocaleLowerCase("es")
                .includes(busqueda);
            const coincideCategoria = filtros.categoria === "todas"
                || tarea.categoria === filtros.categoria;
            const coincideEstado = filtros.estado === "todas"
                || tarea.estado === filtros.estado
                || (filtros.estado === "vencida" && tarea.estaVencida());

            return coincideTexto && coincideCategoria && coincideEstado;
        })
        .sort((tareaA, tareaB) => {
            if (filtros.orden === "recientes") {
                return new Date(tareaB.fechaCreacion) - new Date(tareaA.fechaCreacion);
            }

            if (filtros.orden === "prioridad") {
                return PRIORIDAD_VALOR[tareaB.prioridad] - PRIORIDAD_VALOR[tareaA.prioridad];
            }

            const fechaA = tareaA.fechaLimite ? new Date(tareaA.fechaLimite).getTime() : Infinity;
            const fechaB = tareaB.fechaLimite ? new Date(tareaB.fechaLimite).getTime() : Infinity;
            return fechaA - fechaB;
        });
};

// Traduce el estado interno de una tarea (pendiente/completada + vencida o no)
// al texto y la clase CSS que se deben mostrar en su badge de estado.
const obtenerEstadoVisual = (tarea) => {
    if (tarea.estado === "completada") {
        return { texto: "Completada", clase: "completed" };
    }

    if (tarea.estaVencida()) {
        return { texto: "Vencida", clase: "overdue" };
    }

    return { texto: "Pendiente", clase: "pending" };
};

// Genera el HTML (template literal) de la tarjeta de una tarea individual.
// Todo texto que viene del usuario pasa por escaparHTML() antes de insertarse,
// para evitar inyección de HTML/scripts.
const crearHTMLTarea = (tarea) => {
    const { texto: textoEstado, clase: claseEstado } = obtenerEstadoVisual(tarea);
    const completada = tarea.estado === "completada";
    const vencida = tarea.estaVencida();
    const clases = [
        "task-card",
        `task-card--${tarea.prioridad}`,
        completada ? "task-card--completada" : "",
        vencida ? "task-card--vencida" : ""
    ].filter(Boolean).join(" ");

    const distintivoAPI = tarea.origen === "api"
        ? '<span class="badge-soft badge-soft--api">Importada API</span>'
        : tarea.sincronizada
            ? '<span class="badge-soft badge-soft--api">API ✓</span>'
            : "";

    return `
        <article class="${clases}" data-task-id="${escaparHTML(tarea.id)}">
            <button type="button"
                class="task-check ${completada ? "task-check--checked" : ""}"
                data-accion="estado" data-id="${escaparHTML(tarea.id)}"
                aria-pressed="${completada}"
                aria-label="${completada ? "Marcar como pendiente" : "Marcar como completada"}">
                ✓
            </button>

            <div class="task-card__body">
                <div class="task-card__topline">
                    <span class="badge-soft badge-soft--${claseEstado}">${textoEstado}</span>
                    ${distintivoAPI}
                </div>
                <h3 class="task-card__title">${escaparHTML(tarea.descripcion)}</h3>
                <div class="task-card__meta">
                    <span><i class="priority-dot priority-dot--${tarea.prioridad}" aria-hidden="true"></i>
                        Prioridad ${tarea.prioridad}</span>
                    <span aria-label="Categoría">▣ ${escaparHTML(tarea.categoria)}</span>
                    <span aria-label="Fecha límite">◷ ${formatearFecha(tarea.fechaLimite)}</span>
                    <span class="countdown" data-cuenta-regresiva
                        data-fecha-limite="${tarea.fechaLimite || ""}"
                        data-estado="${tarea.estado}"></span>
                </div>
            </div>

            <div class="task-card__actions" role="group" aria-label="Acciones de la tarea">
                <button type="button" class="icon-button" data-accion="api"
                    data-id="${escaparHTML(tarea.id)}"
                    title="${tarea.sincronizada ? "Tarea sincronizada" : "Enviar tarea a la API"}"
                    aria-label="${tarea.sincronizada ? "Tarea sincronizada con la API" : "Enviar tarea a la API"}"
                    ${tarea.sincronizada ? "disabled" : ""}>☁</button>
                <button type="button" class="icon-button" data-accion="editar"
                    data-id="${escaparHTML(tarea.id)}" title="Editar tarea"
                    aria-label="Editar tarea">✎</button>
                <button type="button" class="icon-button icon-button--danger" data-accion="eliminar"
                    data-id="${escaparHTML(tarea.id)}" title="Eliminar tarea"
                    aria-label="Eliminar tarea">×</button>
            </div>
        </article>
    `;
};

// Refresca las tarjetas de estadísticas y la barra de progreso del panel superior
// con los números actuales devueltos por gestor.obtenerResumen().
const actualizarResumen = () => {
    const { total, pendientes, completadas, vencidas } = gestor.obtenerResumen();
    const porcentaje = total === 0 ? 0 : Math.round((completadas / total) * 100);

    elementos.totalTareas.textContent = total;
    elementos.tareasPendientes.textContent = pendientes;
    elementos.tareasCompletadas.textContent = completadas;
    elementos.tareasVencidas.textContent = vencidas;
    elementos.barraProgreso.style.width = `${porcentaje}%`;
    elementos.progresoSemestre.setAttribute("aria-valuenow", porcentaje);
    elementos.textoProgreso.textContent = total === 0
        ? "Aún no hay tareas registradas."
        : `${porcentaje}% completado · ${textoCantidad(pendientes, "tarea pendiente", "tareas pendientes")}`;
};

// Calcula, a partir de una fecha límite, el texto de cuenta regresiva
// (días/horas/minutos restantes o tiempo vencido) que se muestra en cada tarjeta.
const calcularCuentaRegresiva = (fechaLimite, estado) => {
    if (estado === "completada") {
        return { texto: "Objetivo completado", clase: "countdown--success" };
    }

    if (!fechaLimite) {
        return { texto: "Sin cuenta regresiva", clase: "" };
    }

    const diferencia = new Date(fechaLimite).getTime() - Date.now();
    const vencida = diferencia < 0;
    let restante = Math.abs(diferencia);
    const dias = Math.floor(restante / 86_400_000);
    restante %= 86_400_000;
    const horas = Math.floor(restante / 3_600_000);
    restante %= 3_600_000;
    const minutos = Math.floor(restante / 60_000);
    const segundos = Math.floor((restante % 60_000) / 1_000);

    let tiempo;
    if (dias > 0) tiempo = `${dias}d ${horas}h`;
    else if (horas > 0) tiempo = `${horas}h ${minutos}m`;
    else tiempo = `${minutos}m ${segundos}s`;

    return vencida
        ? { texto: `Vencida hace ${tiempo}`, clase: "countdown--danger" }
        : { texto: `Quedan ${tiempo}`, clase: "" };
};

// Recorre todos los elementos de cuenta regresiva ya renderizados en pantalla
// y actualiza su texto cada segundo, sin necesidad de volver a dibujar toda la lista.
const actualizarCuentasRegresivas = () => {
    document.querySelectorAll("[data-cuenta-regresiva]").forEach((elemento) => {
        const { texto, clase } = calcularCuentaRegresiva(
            elemento.dataset.fechaLimite,
            elemento.dataset.estado
        );

        elemento.textContent = texto;
        elemento.classList.remove("countdown--danger", "countdown--success");
        if (clase) elemento.classList.add(clase);
    });

    actualizarResumen();
};

// Genera una "firma" (string) con los ids de las tareas actualmente vencidas.
// Sirve para detectar, dentro del setInterval, cuándo una tarea acaba de vencer
// y así decidir si hace falta redibujar toda la lista o solo el contador.
const obtenerFirmaVencidas = () => gestor.tareas
    .filter((tarea) => tarea.estaVencida())
    .map(({ id }) => id)
    .sort()
    .join("|");

// Vuelve a dibujar por completo la lista de tareas visibles: arma el HTML de
// cada tarjeta, actualiza el contador de resultados y decide si mostrar el
// estado vacío (sin tareas o sin coincidencias de búsqueda).
const mostrarTareas = () => {
    const tareasVisibles = obtenerTareasVisibles();
    elementos.lista.innerHTML = tareasVisibles.map(crearHTMLTarea).join("");
    elementos.conteoResultados.textContent = textoCantidad(
        tareasVisibles.length,
        "tarea",
        "tareas"
    );

    elementos.estadoVacio.hidden = tareasVisibles.length > 0;

    if (gestor.tareas.length > 0 && tareasVisibles.length === 0) {
        elementos.tituloEstadoVacio.textContent = "No encontramos coincidencias";
        elementos.textoEstadoVacio.textContent = "Prueba con otro texto o cambia los filtros seleccionados.";
    } else {
        elementos.tituloEstadoVacio.textContent = "Tu agenda está despejada";
        elementos.textoEstadoVacio.textContent = "Agrega tu primera tarea o importa ejemplos desde la API.";
    }

    firmaVencidasRenderizada = obtenerFirmaVencidas();
    actualizarCuentasRegresivas();
};

// Función que ejecuta el setInterval cada segundo. Si detecta que alguna
// tarea acaba de vencerse, redibuja toda la lista; si no, solo refresca los
// contadores de tiempo restante (más liviano que redibujar todo).
const actualizarInterfazTemporal = () => {
    const firmaVencidasActual = obtenerFirmaVencidas();

    // Al vencer una tarea se renuevan también su tarjeta, filtros y distintivos.
    if (firmaVencidasActual !== firmaVencidasRenderizada) {
        mostrarTareas();
        return;
    }

    actualizarCuentasRegresivas();
};

// Crea y muestra una notificación flotante (toast) con un título y un mensaje.
// Se construye con document.createElement en vez de innerHTML para no tener
// que escapar manualmente el texto. Se autoelimina a los 4.5 segundos.
const mostrarNotificacion = (titulo, mensaje, tipo = "info") => {
    const aviso = document.createElement("div");
    const iconos = { success: "✓", error: "!", info: "i" };
    aviso.className = `notice notice--${tipo}`;
    aviso.setAttribute("role", tipo === "error" ? "alert" : "status");

    const icono = document.createElement("span");
    icono.className = "notice__icon";
    icono.setAttribute("aria-hidden", "true");
    icono.textContent = iconos[tipo] || iconos.info;

    const contenido = document.createElement("div");
    contenido.className = "notice__content";
    const textoTitulo = document.createElement("strong");
    textoTitulo.textContent = titulo;
    const textoMensaje = document.createElement("span");
    textoMensaje.textContent = mensaje;
    contenido.append(textoTitulo, textoMensaje);

    const cerrar = document.createElement("button");
    cerrar.type = "button";
    cerrar.className = "notice__close";
    cerrar.setAttribute("aria-label", "Cerrar notificación");
    cerrar.textContent = "×";
    cerrar.addEventListener("click", () => aviso.remove());

    aviso.append(icono, contenido, cerrar);
    elementos.notificaciones.append(aviso);

    setTimeout(() => aviso.remove(), 4_500);
};

// Actualiza el indicador de estado de conexión con la API que aparece
// en la barra superior (ej: "Conectando con API", "API conectada", "Error de conexión").
const actualizarEstadoAPI = (texto, tipo = "neutral") => {
    elementos.textoEstadoApi.textContent = texto;
    elementos.estadoApi.className = `status-chip status-chip--${tipo}`;
};

// -----------------------------------------------------------------------------
// Formulario y acciones de usuario
// -----------------------------------------------------------------------------

// Impide elegir una fecha límite anterior al momento actual, fijando el
// atributo "min" del input datetime-local a la fecha y hora de ahora.
const establecerFechaMinima = () => {
    const ahora = new Date();
    ahora.setMinutes(ahora.getMinutes() - ahora.getTimezoneOffset());
    elementos.fechaLimite.min = ahora.toISOString().slice(0, 16);
};

// Muestra un mensaje de estado debajo del formulario (ej: "Guardando cambios...",
// "La tarea se guardó correctamente."), con un color según el tipo (éxito, error, neutral).
const cambiarEstadoFormulario = (texto, tipo = "neutral") => {
    elementos.estadoFormulario.textContent = texto;
    elementos.estadoFormulario.className = "form-status mb-0 mt-3";
    if (tipo !== "neutral") elementos.estadoFormulario.classList.add(`form-status--${tipo}`);
};

// Bloquea el botón "Guardar" y muestra un spinner mientras se está procesando
// el guardado (evita que el usuario haga doble clic y duplique la tarea).
const establecerFormularioOcupado = (ocupado) => {
    elementos.btnGuardar.disabled = ocupado;
    elementos.spinnerGuardar.classList.toggle("d-none", !ocupado);
    elementos.iconoGuardar.classList.toggle("d-none", ocupado);
};

// Valida en vivo que la descripción tenga al menos 3 caracteres, usando la
// API nativa de validación de formularios (setCustomValidity) en vez de un if manual.
const validarDescripcion = () => {
    const descripcion = elementos.descripcion.value.trim();
    elementos.descripcion.setCustomValidity(
        descripcion.length >= 3 ? "" : "Escribe una descripción de al menos 3 caracteres."
    );
};

// Vuelve el formulario a su estado inicial: limpia los campos, saca el modo
// edición, restaura el botón a "Agregar tarea" y oculta el botón "Cancelar edición".
const limpiarFormulario = () => {
    idEnEdicion = null;
    elementos.form.reset();
    elementos.descripcion.setCustomValidity("");
    elementos.form.classList.remove("was-validated");
    elementos.categoria.value = "Estudio";
    elementos.prioridad.value = "media";
    elementos.textoBtnGuardar.textContent = "Agregar tarea";
    elementos.iconoGuardar.textContent = "＋";
    elementos.btnCancelarEdicion.classList.add("d-none");
    elementos.contadorCaracteres.textContent = "0/100";
    cambiarEstadoFormulario("Completa los datos para comenzar.");
    establecerFechaMinima();
};

// Carga los datos de una tarea existente en el formulario para editarla:
// guarda su id en idEnEdicion, rellena los campos y cambia el botón a "Actualizar tarea".
const prepararEdicion = (id) => {
    const tarea = gestor.buscarPorId(id);
    if (!tarea) return;

    idEnEdicion = tarea.id;
    elementos.descripcion.value = tarea.descripcion;
    elementos.categoria.value = tarea.categoria === "Importada" ? "Estudio" : tarea.categoria;
    elementos.prioridad.value = tarea.prioridad;
    elementos.fechaLimite.min = "";
    elementos.fechaLimite.value = convertirAFechaLocal(tarea.fechaLimite);
    elementos.textoBtnGuardar.textContent = "Actualizar tarea";
    elementos.iconoGuardar.textContent = "✓";
    elementos.btnCancelarEdicion.classList.remove("d-none");
    elementos.contadorCaracteres.textContent = `${tarea.descripcion.length}/100`;
    cambiarEstadoFormulario("Editando una tarea existente.");
    elementos.descripcion.focus();
    elementos.form.scrollIntoView({ behavior: "smooth", block: "center" });
};

// Maneja el submit del formulario: valida los campos, simula una demora de guardado
// (esperar 650ms), crea o actualiza la tarea según corresponda (idEnEdicion) y,
// dos segundos después, dispara una notificación confirmando el guardado.
const guardarDesdeFormulario = async (evento) => {
    evento.preventDefault();
    elementos.form.classList.add("was-validated");
    validarDescripcion();

    if (!elementos.form.checkValidity()) {
        cambiarEstadoFormulario("Revisa los campos marcados antes de continuar.", "error");
        return;
    }

    const datos = {
        descripcion: elementos.descripcion.value.trim(),
        categoria: elementos.categoria.value,
        prioridad: elementos.prioridad.value,
        fechaLimite: normalizarFecha(elementos.fechaLimite.value)
    };
    const eraEdicion = Boolean(idEnEdicion);
    const idEditado = idEnEdicion;

    establecerFormularioOcupado(true);
    cambiarEstadoFormulario("Guardando cambios...");

    try {
        // Retardo asíncrono solicitado en la pauta para simular procesamiento.
        await esperar(650);

        const tarea = eraEdicion
            ? gestor.actualizarTarea(idEditado, datos)
            : gestor.agregarTarea(datos);

        mostrarTareas();
        limpiarFormulario();
        cambiarEstadoFormulario(
            eraEdicion ? "La tarea se actualizó correctamente." : "La tarea se guardó correctamente.",
            "success"
        );

        // Notificación diferida exactamente dos segundos después de guardar.
        setTimeout(() => {
            mostrarNotificacion(
                eraEdicion ? "Tarea actualizada" : "Nueva tarea registrada",
                `“${tarea.descripcion}” quedó guardada en StudyFlow.`,
                "success"
            );
        }, 2_000);
    } catch (error) {
        cambiarEstadoFormulario(error.message, "error");
        mostrarNotificacion("No pudimos guardar", error.message, "error");
    } finally {
        establecerFormularioOcupado(false);
    }
};

// Envía una tarea puntual a la API (botón con forma de nube ☁) y actualiza
// su estado visual mientras dura la petición.
const sincronizarTarea = async (id, boton) => {
    const tarea = gestor.buscarPorId(id);
    if (!tarea) return;

    boton.disabled = true;
    boton.textContent = "…";
    actualizarEstadoAPI("Conectando con API", "loading");

    try {
        const respuesta = await gestor.guardarTareaEnAPI(tarea);
        gestor.marcarSincronizada(tarea.id);
        actualizarEstadoAPI("API conectada", "success");
        mostrarTareas();
        mostrarNotificacion(
            "Sincronización demostrativa",
            `La API recibió la tarea con el identificador ${respuesta.id}.`,
            "success"
        );
    } catch (error) {
        boton.disabled = false;
        boton.textContent = "☁";
        actualizarEstadoAPI("Error de conexión", "error");
        mostrarNotificacion("No fue posible sincronizar", error.message, "error");
    }
};

// Importa 5 tareas de ejemplo desde JSONPlaceholder y las agrega a la agenda,
// evitando duplicados si ya se habían importado antes (ver agregarVarias).
const importarTareas = async () => {
    elementos.btnImportarApi.disabled = true;
    elementos.spinnerApi.classList.remove("d-none");
    elementos.textoImportarApi.textContent = "Importando tareas...";
    actualizarEstadoAPI("Conectando con API", "loading");

    try {
        const tareasAPI = await gestor.obtenerTareasDesdeAPI(5);
        const agregadas = gestor.agregarVarias(...tareasAPI);
        mostrarTareas();
        actualizarEstadoAPI("API conectada", "success");

        mostrarNotificacion(
            agregadas > 0 ? "Importación completada" : "Sin tareas nuevas",
            agregadas > 0
                ? `Se incorporaron ${textoCantidad(agregadas, "tarea", "tareas")} desde JSONPlaceholder.`
                : "Las tareas de ejemplo ya estaban en tu agenda.",
            agregadas > 0 ? "success" : "info"
        );
    } catch (error) {
        actualizarEstadoAPI("Error de conexión", "error");
        mostrarNotificacion("No fue posible importar", error.message, "error");
    } finally {
        elementos.btnImportarApi.disabled = false;
        elementos.spinnerApi.classList.add("d-none");
        elementos.textoImportarApi.textContent = "Importar 5 tareas desde API";
    }
};

// -----------------------------------------------------------------------------
// Eventos del DOM: submit, click, input, keyup, change y mouseover
// -----------------------------------------------------------------------------

// submit: al enviar el formulario, se crea o actualiza la tarea.
elementos.form.addEventListener("submit", guardarDesdeFormulario);
// click: cancela la edición en curso y vuelve el formulario a "Agregar tarea".
elementos.btnCancelarEdicion.addEventListener("click", limpiarFormulario);

// Actualiza el contador "x/100" mientras el usuario escribe la descripción.
const actualizarContadorCaracteres = () => {
    elementos.contadorCaracteres.textContent = `${elementos.descripcion.value.length}/100`;
    validarDescripcion();
};

// Actualiza el filtro de texto solo si el valor realmente cambió,
// para no volver a renderizar la lista de forma innecesaria.
const actualizarBusqueda = (evento) => {
    const nuevoTexto = evento.currentTarget.value.trim();
    if (nuevoTexto === filtros.texto) return;

    filtros.texto = nuevoTexto;
    mostrarTareas();
};

// input cubre escritura, pegado y borrado nativo; keyup se conserva por la pauta.
elementos.descripcion.addEventListener("input", actualizarContadorCaracteres);
elementos.descripcion.addEventListener("keyup", actualizarContadorCaracteres);
elementos.buscador.addEventListener("input", actualizarBusqueda);
elementos.buscador.addEventListener("keyup", actualizarBusqueda);

// change: cada selector de filtro/orden actualiza el objeto "filtros" y
// vuelve a renderizar la lista aplicando el nuevo criterio.
elementos.filtroEstado.addEventListener("change", (evento) => {
    filtros.estado = evento.currentTarget.value;
    mostrarTareas();
});

elementos.filtroCategoria.addEventListener("change", (evento) => {
    filtros.categoria = evento.currentTarget.value;
    mostrarTareas();
});

elementos.ordenTareas.addEventListener("change", (evento) => {
    filtros.orden = evento.currentTarget.value;
    mostrarTareas();
});

// click con delegación de eventos: en vez de agregar un listener a cada
// botón de cada tarjeta, se escucha el click en el contenedor de la lista
// y se identifica la acción (estado/editar/eliminar/api) por data-accion.
elementos.lista.addEventListener("click", async (evento) => {
    const boton = evento.target.closest("button[data-accion]");
    if (!boton) return;

    const { accion, id } = boton.dataset;

    if (accion === "estado") {
        const tarea = gestor.cambiarEstado(id);
        mostrarTareas();
        mostrarNotificacion(
            tarea.estado === "completada" ? "¡Objetivo completado!" : "Tarea reabierta",
            tarea.descripcion,
            tarea.estado === "completada" ? "success" : "info"
        );
    }

    if (accion === "editar") prepararEdicion(id);

    if (accion === "eliminar") {
        const tarea = gestor.buscarPorId(id);
        const confirmar = window.confirm(`¿Eliminar la tarea “${tarea?.descripcion || "seleccionada"}”?`);

        if (confirmar && gestor.eliminarTarea(id)) {
            if (idEnEdicion === id) limpiarFormulario();
            mostrarTareas();
            mostrarNotificacion("Tarea eliminada", "La agenda se actualizó correctamente.", "info");
        }
    }

    if (accion === "api") await sincronizarTarea(id, boton);
});

// mouseover se implementa explícitamente como solicita la pauta.
elementos.lista.addEventListener("mouseover", (evento) => {
    const tarjeta = evento.target.closest(".task-card");
    if (tarjeta && !tarjeta.contains(evento.relatedTarget)) {
        tarjeta.classList.add("task-card--hover");
    }
});

elementos.lista.addEventListener("mouseout", (evento) => {
    const tarjeta = evento.target.closest(".task-card");
    if (tarjeta && !tarjeta.contains(evento.relatedTarget)) {
        tarjeta.classList.remove("task-card--hover");
    }
});

// click: dispara la importación de tareas de ejemplo desde la API.
elementos.btnImportarApi.addEventListener("click", importarTareas);

// click: pide confirmación y elimina todas las tareas completadas de una vez.
elementos.btnEliminarCompletadas.addEventListener("click", () => {
    const completadas = gestor.obtenerResumen().completadas;

    if (completadas === 0) {
        mostrarNotificacion("Nada que eliminar", "No tienes tareas completadas.", "info");
        return;
    }

    if (window.confirm(`¿Eliminar ${textoCantidad(completadas, "tarea completada", "tareas completadas")}?`)) {
        const idEditadoAntesDeEliminar = idEnEdicion;
        const eliminadas = gestor.eliminarCompletadas();
        if (idEditadoAntesDeEliminar && !gestor.buscarPorId(idEditadoAntesDeEliminar)) {
            limpiarFormulario();
        }
        mostrarTareas();
        mostrarNotificacion(
            "Agenda ordenada",
            `Se eliminaron ${textoCantidad(eliminadas, "tarea", "tareas")}.`,
            "success"
        );
    }
});

// setInterval mantiene las cuentas regresivas activas sin recargar la página.
const intervaloCuentaRegresiva = setInterval(actualizarInterfazTemporal, 1_000);
window.addEventListener("beforeunload", () => clearInterval(intervaloCuentaRegresiva));

// Exposición controlada para la demostración y ejemplos de instanciación en consola.
window.StudyFlow = { Tarea, GestorTareas, gestor };

establecerFechaMinima();
mostrarTareas();
gestor.registrarActividad("Aplicación iniciada con", gestor.tareas.length, "tareas.");
