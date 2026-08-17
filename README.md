# ✦ StudyFlow · Gestor Académico ✦

### Programación avanzada en JavaScript · Proyecto final

**HTML5 · CSS3 · JavaScript · Bootstrap 5**

---

## Descripción

StudyFlow es un gestor académico que adapta la consigna TaskFlow para organizar **trabajos, pruebas, proyectos y sesiones de estudio**. Permite crear y ordenar tareas mediante categorías, prioridades, estados y fechas límite.

La aplicación fue desarrollada con **HTML5**, **CSS3**, **Bootstrap 5** y **JavaScript moderno**. Toda la lógica corre en el navegador: las tareas se conservan mediante `localStorage` y se utiliza **JSONPlaceholder** para demostrar la recuperación y el envío asíncrono de información mediante una API.

---

## Objetivos

- ✅ Crear, editar, completar y eliminar tareas
- ✅ Organizar las actividades por categoría, prioridad y fecha límite
- ✅ Buscar, filtrar y ordenar la agenda
- ✅ Conservar las tareas después de cerrar o recargar el navegador
- ✅ Trabajar con asincronía y consumir una API externa
- ✅ Aplicar programación orientada a objetos y características de ES6+

---

## Funcionalidades principales

- ✅ CRUD completo de tareas
- ✅ Categorías, prioridades, estados y fechas límite
- ✅ Búsqueda, filtros, orden y estadísticas
- ✅ Cuenta regresiva actualizada con `setInterval`
- ✅ Retardo y notificaciones mediante `setTimeout`
- ✅ Persistencia de información mediante `localStorage`
- ✅ Importación y envío demostrativo con JSONPlaceholder
- ✅ Manejo de errores mediante `try/catch`

---

## Cómo ejecutar el proyecto

1. Descarga o clona este repositorio.
2. Mantén `index.html`, `styles.css` y `script.js` en la misma carpeta.
3. Abre la carpeta en **Visual Studio Code**.
4. Ejecuta `index.html` con la extensión **Live Server**.

También es posible abrir `index.html` directamente en el navegador. Para importar o enviar tareas mediante la API se necesita conexión a Internet.

---

## Programación orientada a objetos

### Clase `Tarea`

Representa cada tarea de la aplicación. Sus propiedades principales son:

| Propiedad | Descripción |
|---|---|
| `id` | Identificador único |
| `descripcion` | Nombre de la actividad |
| `categoria` | Trabajo, Prueba, Estudio, Proyecto, Personal o Importada |
| `prioridad` | Alta, media o baja |
| `estado` | Pendiente o completada |
| `fechaCreacion` | Momento en que se creó la tarea |
| `fechaLimite` | Plazo opcional |
| `origen` / `sincronizada` | Indican su relación con la API |

Sus métodos permiten cambiar el estado, eliminar la tarea de una colección, actualizar sus datos, detectar si está vencida y generar un objeto que se pueda guardar.

### Clase `GestorTareas`

Administra la colección de tareas. Contiene métodos para agregar, editar, eliminar, buscar, cambiar estados, guardar en `localStorage`, obtener estadísticas y consumir la API.

```js
const gestor = new GestorTareas("studyflow_tareas_v1");
const tarea = new Tarea({ descripcion: "Estudiar JavaScript" });
gestor.agregarTarea(tarea);
```

---

## Características de ES6+

- `let` y `const` para declarar variables
- Arrow functions en utilidades y manejadores de eventos
- Template literals para construir las tarjetas de tareas
- Destructuring para extraer propiedades de objetos
- Spread para combinar y copiar datos
- Rest para recibir varias tareas importadas
- Clases, valores predeterminados, optional chaining y `async/await`

---

## Eventos y manipulación del DOM

La interfaz se actualiza dinámicamente sin recargar la página:

| Evento | Función |
|---|---|
| `submit` | Crea o actualiza tareas desde el formulario |
| `click` | Edita, elimina, cambia estados, importa y sincroniza |
| `keyup` | Actualiza el buscador y el contador de caracteres |
| `input` | Detecta texto pegado o eliminado mediante controles del navegador |
| `mouseover` / `mouseout` | Aplica un realce visual a las tarjetas |
| `change` | Actualiza los filtros y el orden |

La lista utiliza **delegación de eventos** para no agregar un listener diferente a cada tarjeta.

---

## Asincronía

1. Al guardar una tarea se utiliza una promesa basada en `setTimeout` para simular un proceso de 650 milisegundos.
2. Dos segundos después de guardar se muestra una notificación al usuario.
3. Un `setInterval` actualiza cada segundo la cuenta regresiva de las tareas con fecha límite.

---

## API y manejo de errores

La aplicación consume `https://jsonplaceholder.typicode.com/todos` mediante `fetch()`:

- Una petición **GET** recupera cinco tareas y las incorpora a StudyFlow.
- Una petición **POST** simula el envío de una tarea seleccionada.
- Las funciones utilizan `async/await` y bloques `try/catch`.
- Los errores de red se comunican mediante el indicador superior y las notificaciones.

> JSONPlaceholder es una API de prueba. Las solicitudes `POST` reciben una respuesta correcta, pero los cambios no se almacenan de forma permanente en el servidor. La persistencia real del proyecto se realiza mediante `localStorage`.

---

## Persistencia local

Cada operación que modifica la agenda actualiza `localStorage`. Cuando la aplicación se inicia, los objetos guardados se reconstruyen como instancias de `Tarea`.

También se incluye una compatibilidad básica para recuperar tareas de texto creadas con la estructura inicial entregada por la docente.

---

## Prueba sugerida

1. Crear una tarea con categoría, prioridad y fecha límite.
2. Esperar la notificación diferida y observar la cuenta regresiva.
3. Editar la descripción y marcar la tarea como completada.
4. Buscarla mediante el campo de búsqueda y probar los filtros.
5. Recargar la página para comprobar el funcionamiento de `localStorage`.
6. Importar tareas desde la API.
7. Enviar una tarea local mediante el botón con forma de nube.
8. Desconectar temporalmente Internet para comprobar el manejo de errores.

---

## Estructura del repositorio

```text
StudyFlow/
├── index.html
├── styles.css
├── script.js
└── README.md
```

---

## Conclusión

StudyFlow resuelve la necesidad planteada mediante una interfaz para organizar actividades académicas. En su desarrollo se aplicaron los contenidos principales del módulo: programación orientada a objetos, ES6+, eventos, manipulación del DOM, asincronía, consumo de una API y persistencia local.

Este `README.md` funciona también como el informe breve del proyecto.

---

**© 2026 StudyFlow · Bruno Simón Alejandro Bustos Palma**
