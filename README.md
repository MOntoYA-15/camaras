# 🎥 DVR Viewer — Centro de Vigilancia Web

Sistema web completo para visualizar cámaras en vivo y grabaciones de tus DVRs:
- **Epcom** LB7TURBOKIT4P/1TB
- **Dahua** DH-XVR1B08-I  
- **AVR** 7904T-NH

---

## 🔐 Credenciales de Acceso

| Campo | Valor |
|-------|-------|
| Usuario | `admin` |
| Contraseña | `b@ch1_2` |

---

## 📋 Requisitos Previos

### 1. Node.js (v16 o superior)
Descarga desde: https://nodejs.org

Verifica la instalación:
```bash
node --version
npm --version
```

### 2. FFmpeg (OBLIGATORIO para streaming)
FFmpeg convierte las señales RTSP de tus DVRs a formato web.

**Windows:**
```
1. Descarga desde: https://ffmpeg.org/download.html
2. Elige "Windows builds from gyan.dev"
3. Descarga la versión "release full"
4. Extrae el ZIP
5. Copia ffmpeg.exe a: C:\Windows\System32\
   (o agrégalo al PATH del sistema)
6. Verifica: abre CMD y escribe: ffmpeg -version
```

**macOS:**
```bash
brew install ffmpeg
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt update && sudo apt install -y ffmpeg
```

**Linux (CentOS/RHEL):**
```bash
sudo yum install -y epel-release && sudo yum install -y ffmpeg
```

Verifica FFmpeg:
```bash
ffmpeg -version
```

---

## 🚀 Instalación y Ejecución

### Paso 1: Clonar/Descargar el proyecto
```bash
git clone https://github.com/TU_USUARIO/dvr-viewer.git
cd dvr-viewer
```

### Paso 2: Instalar dependencias
```bash
npm install
```

### Paso 3: Configurar variables de entorno
```bash
# Windows
copy .env.example .env

# Linux/macOS
cp .env.example .env
```

Edita el archivo `.env` si deseas cambiar el puerto u otras opciones.

### Paso 4: Iniciar el servidor
```bash
npm start
```

O para desarrollo con auto-reinicio:
```bash
npm run dev
```

### Paso 5: Acceder al sistema
Abre tu navegador y ve a:
```
http://localhost:3000
```

Ingresa con: usuario `admin` / contraseña `b@ch1_2`

---

## ⚙️ Configuración de los DVRs

### Método 1: Desde la interfaz web
1. Inicia sesión en el sistema
2. Ve a **"Configuración"** en el menú lateral
3. Edita cada DVR con:
   - La IP real de tu DVR en tu red local
   - Las credenciales del DVR (usuario y contraseña del DVR, no del sistema)
   - El número de canales activos

### Método 2: Editando el archivo directamente
Edita `config/dvrs.json` con las IPs y contraseñas reales de tus DVRs.

### Cómo encontrar la IP de tu DVR
- Revisa la pantalla del DVR en el menú de configuración de red
- O en tu router: busca dispositivos conectados
- O usa un escáner de red como **Advanced IP Scanner** (Windows)

---

## 📡 URLs RTSP por Marca

El sistema genera estas URLs automáticamente:

### Epcom / Hikvision
```
rtsp://USUARIO:CONTRASEÑA@IP:554/Streaming/Channels/101
rtsp://USUARIO:CONTRASEÑA@IP:554/Streaming/Channels/201  (canal 2)
```

### Dahua
```
rtsp://USUARIO:CONTRASEÑA@IP:554/cam/realmonitor?channel=1&subtype=0
```

### AVR / Genérico
```
rtsp://USUARIO:CONTRASEÑA@IP:554/ch01
```

> **Nota:** Si tu DVR genérico usa una URL diferente, contacta al soporte técnico del fabricante o revisa el manual.

---

## 🎬 Funcionalidades

### ◉ En Vivo
- Visualización simultánea de múltiples cámaras
- Layouts: 1, 4, 9 o 16 cámaras en pantalla
- Filtro por DVR
- Iniciar/detener streams individuales o todos
- Pantalla completa por cámara
- Captura de pantalla (snapshot)
- Reconexión automática

### ⏺ Grabaciones
- Selecciona DVR, canal y rango de fecha/hora
- Genera URL RTSP de reproducción automáticamente
- Reproduce grabaciones directamente en el navegador
- Compatible con los 3 tipos de DVR

### ⚙️ Configuración
- Agregar, editar y eliminar DVRs
- Configurar nombre, IP, puertos y credenciales
- Administrar cámaras por canal

### ◈ Estado del Sistema
- Streams activos en tiempo real
- Uso de memoria del servidor
- Tiempo de actividad del sistema

---

## 🌐 Acceso desde Otros Dispositivos en tu Red

Para acceder desde otros computadores, tablets o celulares en tu red local:

1. Encuentra la IP de tu computadora servidor:
   ```bash
   # Windows
   ipconfig
   
   # Linux/macOS
   ip addr show
   ```

2. En otros dispositivos, abre el navegador y ve a:
   ```
   http://192.168.1.XXX:3000
   ```
   (Reemplaza XXX con la IP de tu computadora)

---

## 🌍 Acceso Remoto (fuera de tu red)

Para acceder desde internet, tienes varias opciones:

### Opción A: Ngrok (fácil y rápido)
```bash
# Instala ngrok desde https://ngrok.com
ngrok http 3000
# Te dará una URL pública temporal
```

### Opción B: Port Forwarding en tu router
1. Accede a tu router (192.168.1.1 o similar)
2. Configura "Port Forwarding" o "Reenvío de puertos"
3. Puerto externo 3000 → IP de tu servidor:3000
4. Necesitarás una IP pública fija o usar un servicio DDNS

### Opción C: VPS en la nube
Sube el proyecto a un servidor VPS (DigitalOcean, Linode, AWS EC2) para acceso 24/7.

---

## 📦 Subir a GitHub

```bash
# Inicializa git (si no está inicializado)
git init
git add .
git commit -m "DVR Viewer - Sistema de vigilancia web"

# Crea un repositorio en github.com y luego:
git remote add origin https://github.com/TU_USUARIO/dvr-viewer.git
git branch -M main
git push -u origin main
```

> **Importante:** El archivo `.gitignore` excluye automáticamente `.env` y `node_modules/`
> para que tus contraseñas no queden expuestas en GitHub.

---

## 🔒 Seguridad

- Cambia la contraseña del panel en el archivo `.env`
- Nunca subas `.env` a GitHub (ya está en `.gitignore`)
- Usa HTTPS si vas a exponer el sistema a internet (configura un proxy Nginx con SSL)
- Cambia la `JWT_SECRET` en `.env` por una clave aleatoria larga

---

## 🛠️ Solución de Problemas

### "FFmpeg no encontrado"
Instala FFmpeg y asegúrate de que esté en el PATH del sistema.

### "Timeout iniciando stream"
- Verifica que la IP del DVR sea correcta
- Verifica que el DVR esté encendido y conectado a la red
- Prueba la URL RTSP con VLC: Archivo → Abrir ubicación de red

### "Token inválido"
Cierra sesión y vuelve a ingresar.

### El stream se corta frecuentemente
- Revisa la calidad de tu red local
- Reduce la resolución del stream en el DVR (substream)
- Aumenta el `hls_list_size` en server.js

### No se ven grabaciones
- El DVR debe tener disco duro con grabaciones
- Verifica el rango de fechas seleccionado
- Algunos DVRs genéricos no soportan reproducción vía RTSP con parámetros de tiempo; en ese caso accede directamente a la IP del DVR

---

## 📁 Estructura del Proyecto

```
dvr-viewer/
├── server.js          # Servidor Node.js (Express + FFmpeg)
├── package.json       # Dependencias
├── .env.example       # Plantilla de configuración
├── .gitignore         
├── README.md          
├── config/
│   └── dvrs.json      # Configuración de DVRs (editable)
├── streams/           # Segmentos HLS temporales (auto-generado)
└── public/
    ├── index.html     # Aplicación web SPA
    ├── css/
    │   └── style.css  # Estilos
    └── js/
        └── app.js     # Lógica frontend
```

---

## 📞 Tecnologías Usadas

- **Backend:** Node.js + Express
- **Streaming:** FFmpeg (RTSP → HLS)
- **Frontend:** HTML5 + CSS3 + JavaScript vanilla
- **Video:** HLS.js
- **Autenticación:** JWT (JSON Web Tokens)
- **Fuentes:** Orbitron + Rajdhani + IBM Plex Mono (Google Fonts)

---

*DVR Viewer v1.0.0 — Sistema de Vigilancia Web*
