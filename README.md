# 40hertzSys

Bot de WhatsApp para **stickers con sonido**, conversión de stickers, **descarga de música** y control de acceso.
Se vincula con **código de emparejamiento** (sin QR) y funciona en **Termux** (Android) y **Ubuntu**.

> Versión actual: **2.0.6** · Node.js 20 o superior

## Características

- Stickers desde imágenes y videos, ajustados a **1:1 (512×512)** sin recortar.
- **Stickers con sonido** (función nueva de WhatsApp), con respaldo automático a sticker + audio.
- Conversión de sticker a imagen o video.
- Descarga de música por nombre o enlace.
- Bloqueo de números o menciones, temporal o permanente.
- Cada sticker lleva el nombre del bot y el de quien lo pidió.
- Sesión guardada localmente; no hace falta volver a vincular.

## Requisitos

| Herramienta | Para qué |
|---|---|
| Node.js 20+ | Ejecutar el bot |
| ffmpeg | Crear y convertir stickers y audio |
| git | Instalar y actualizar |
| yt-dlp | Solo para `/musica` |

## Instalación en Termux

Instala Termux desde **F-Droid** o desde su GitHub (la versión de Play Store está desactualizada).

```bash
pkg update -y && pkg upgrade -y
pkg install -y git
git clone https://github.com/Ale12345689271/40hertzSys.git
cd 40hertz
bash install.sh
npm start
```
## Licencia


MIT. Ver `LICENSE`.
