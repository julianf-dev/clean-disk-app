# Jul-Disk

Aplicación de escritorio ligera y de alto rendimiento para analizar el uso del disco, visualizar categorías de almacenamiento y limpiar archivos pesados, dependencias de proyectos y cachés del sistema de forma segura.

Construida con **Rust + Tauri v2** en el backend y **React + TypeScript** en la interfaz.

---

## Características principales

- **Mapa de bloques del disco (Waffle Grid)**: visualización proporcional del espacio ocupado por categoría (`Vídeo y audio`, `Desarrollo`, `Imágenes`, `Apps`, `Descargas`, `Datos de apps`, `Documentos`, `Modelos IA`, `Otros`) junto con espacio del sistema y espacio libre.
- **5 pestañas especializadas**:
  - **Grandes (`1`)**: top 200 de los archivos más pesados usando un *min-heap* acotado en memoria.
  - **Carpetas (`2`)**: explorador jerárquico por tamaño con navegación por subcarpetas.
  - **Proyectos (`3`)**: detección automática de artefactos limpiables (`node_modules`, `target` de Rust/Java, `.venv`, `.next`, `.nuxt`, `dist`, `__pycache__`).
  - **Limpieza (`4`)**: análisis de cachés de sistema y desarrollo (`%TEMP%`, `npm`, `pip`, `pnpm`, `Yarn`, `Cargo`, `Gradle`, `uv`, `VS Code`, `Chrome`, `Edge`).
  - **Apps (`5`)**: listado de aplicaciones instaladas en Windows desde el Registro.
- **Bajo consumo de RAM**: escáner iterativo en Rust sin colas paralelas pesadas, omisión de *junctions* / enlaces simbólicos de Windows y liberación de *working set* al finalizar.
- **Borrado seguro con barra de progreso**: envía archivos, carpetas o cachés a la Papelera de reciclaje omitiendo archivos bloqueados en uso y mostrando el progreso en tiempo real.
- **Navegación orientada a teclado**: filtro rápido, ordenamiento por tamaño/nombre/fecha y agrupación por categoría.

---

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `1` – `5` | Cambiar entre pestañas |
| `↑` / `↓` | Mover selección en la lista |
| `Espacio` | Marcar o desmarcar elemento para papelera |
| `Enter` | Abrir carpeta o mostrar en el Explorador |
| `Backspace` / `Supr` | Enviar elementos marcados a la Papelera |
| `/` | Abrir filtro rápido |
| `s` | Cambiar orden (`tamaño` / `nombre` / `fecha`) |
| `c` | Agrupar archivos por categoría |
| `?` | Mostrar ayuda de atajos |

---

## Requisitos

- **Node.js** (v18 o superior) y **npm**
- **Rust** (`rustup` + `cargo`)
- En Windows: **Microsoft Visual Studio C++ Build Tools** y **WebView2** (incluido en Windows 10/11)

---

## Instalación y uso

```bash
# Clonar el repositorio
git clone https://github.com/julianf-dev/clean-disk-app.git
cd clean-disk-app

# Instalar dependencias del frontend
npm install

# Ejecutar en modo desarrollo
npm run tauri dev

# Compilar ejecutable independiente (release)
npm run tauri build
```

El ejecutable final se genera en `src-tauri/target/release/jul-disk.exe` con toda la interfaz embebida.

---

## Estructura del proyecto

```text
├── src/                  # Frontend en React + TypeScript
│   ├── components/       # Mapa de bloques (WaffleMap)
│   ├── App.tsx           # Lógica principal, pestañas y atajos
│   ├── styles.css        # Estilos oscuros
│   └── types.ts          # Tipos compartidos con Rust
├── src-tauri/            # Backend en Rust (Tauri v2)
│   ├── src/
│   │   ├── scanner.rs    # Escáner iterativo de disco y categorías
│   │   ├── cleanup.rs    # Detectores de cachés y apps instaladas
│   │   ├── commands.rs   # Comandos IPC, papelera y eventos
│   │   └── models.rs     # Estructuras serializables
│   ├── icons/            # Iconos de la aplicación (.ico / .png)
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
└── vite.config.ts
```
