<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Extensión local-first de alto valor para filtrar el timeline y las respuestas en X (Twitter)</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Añadir_a_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=es"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <a href="./README.zh-TW.md">繁體中文</a> ·
    <a href="./README.ja.md">日本語</a> ·
    <a href="./README.ko.md">한국어</a> ·
    <strong>Español</strong> ·
    <a href="./README.pt.md">Português</a> ·
    <a href="./README.fr.md">Français</a> ·
    <a href="./README.de.md">Deutsch</a> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** analiza localmente las respuestas GraphQL de X (`x.com`) en menos de **1 ms** — combinando filtro de spam, bots e imitadores, **Post X-Ray con radar local de señales 48h**, y **Quick Peek con clic derecho + vídeo flotante Split-Theatre a 0ms** con solo 2 permisos (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/?lang=es#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="Demostración GIF de KeepXClean v0.7: Quick Peek con clic derecho, vídeo flotante 0ms y modo Split-Theatre" />
  </a>
  <p><a href="https://keepxclean.com/?lang=es#video"><strong>▶ Ver el video promocional completo de 42 segundos en keepxclean.com</strong></a></p>

</div>

## Características Principales

- **Quick Peek 2.5 — Cabina Completa para X, Exportación `.md`, Escudo AI-Slop y Limpieza UI (`v0.8.0` – `v0.9.0`)**: Acciones nativas de X (Responder, Repostear, Me gusta, Guardar, Citar, Seguir), navegación continua `J`/`K` y lector completo de X Articles, más **Notas de la comunidad** (con veto automático en Top Signal Radar), encuestas y tarjetas de enlace sin peticiones extra. Incluye velocidad `0.75×–2×`, atajos de una tecla (`L/B/T/R/C/S/W/M/F/?`), descarga `.md` con YAML Frontmatter y resumen 48h, defensa local anti-respuestas IA genéricas (activo por defecto en modo Estricto) y limpieza opcional de barra lateral, pestaña Siguiendo y reposts puros.
- **Quick Peek con Clic Derecho, Vídeo Flotante `0.0ms` y Split-Theatre (`v0.7.0` – `v0.7.1`)**: Haz clic derecho en cualquier publicación o barra plegada (`Shift+clic derecho` conserva el menú nativo) para leer el post completo, visor 4K original, respuestas purificadas y copiar el hilo en 1 clic sin perder tu posición. Al desplazarte por las respuestas, el mismo `<video>` flota sin corte (`0.0ms`) a la izquierda con expansión **Split-Theatre** a altura completa, pantalla completa, cierre rápido con clic derecho sobre multimedia y escudo anti-clics/silencio del feed.
- **Post X-Ray por Clic, Radar Local de Señales 48h y Limpiador GraphQL (`v0.6.0` – `v0.7.0`)**: Mantiene los posts normales en `0px` (`signals_only` por defecto) mientras destaca `🚀 Rising Hit`, `💎 High-Save` y `🎯 High views · Low replies` con diagnóstico de velocidad/guardados, detección de enlaces de afiliado `?ref=`, verificación de ubicación/renombres y caché local de 48h. También bloquea bots de respuesta `< 5s`, copypasta inter-hilos, elimina `"Discover more"` / `"A quién seguir"` / promos Premium y convive limpiamente con **uBlock Origin Lite**.
- **Motor Determinista Local (`< 1ms`) y Autodiagnóstico de Análisis**: Analiza en memoria las respuestas GraphQL que X ya envía a tu navegador con cero permisos nuevos (`storage` + `alarms`), sin inicio de sesión y con autodiagnóstico local del analizador GraphQL (copia de resumen sin datos sensibles, recuperación automática y cero telemetría).
- **HUD X-Ray, Radar Global Anti-Suplantación y Precisión (`v0.5.0`)**: Incorpora **HUD X-Ray en tarjetas emergentes** sin peticiones extra, historial local de cambios de `@usuario`, **radar global de imitadores** (homóglifos + `dHash` de avatar de 64 bits + exención de parodias declaradas) y **libreta privada de etiquetas en 2 s**, además de bloquear **granjas Blue personales de pocos seguidores**, **respuestas repetidas**, **protección de hilos/sub-respuestas**, **ventana Snowflake en tiempo real**, **protección oficial de `@grok` y organizaciones**, **citas comentadas (`QT`)**, **`crowdBlock` anti-abuso**, **X Cards**, **paquetes en 10 idiomas (45 reglas)**, **`+ palabra excluida` en línea** y **silencio temporal (`24h` / `7d` / `30d`)**.
- **7 Modos por Escena (`Para ti`, `Siguiendo`, `Listas`, `Comunidades`, `Explorar`, `Respuestas`, `Búsqueda`) + Modos Seguros en Guardados y Notificaciones**: Modos independientes por escena, corrección de `/quotes`, Guardados y Notificaciones protegidos (solo quita anuncios) y acciones directas en la barra plegada.
- **Simulador Local, Sincronización X de 3 Modos, Estadísticas y Sincronización Opcional**: **Simulador local de reglas en `< 1ms`**, filtro de **posibles falsos positivos**, **sincronización con X en 3 modos (`Solo local` / `Silenciar en X` / `Bloquear en X`)**, **informe PNG local con Canvas 2D** (sin PII), **ventana de deshacer de 4,5 s** y **`chrome.storage.sync` opcional** (desactivado por defecto).
- **10 Idiomas Nativos y Chrome / Firefox MV3**: Español, inglés, chino (simplificado/tradicional), japonés, coreano, portugués, francés, alemán y ruso.

## Instalación

### Opción 1: Chrome Web Store (Recomendado)

Instala en 1 clic desde [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) (compatible con Chrome, Edge, Brave, Arc y navegadores Chromium de escritorio).

### Opción 2: Instalación Manual (`.zip`)

1. Descarga `keepxcleanextension-*-chrome.zip` desde [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) y descomprímelo.
2. Abre `chrome://extensions` y activa el **Modo de desarrollador**.
3. Haz clic en **Cargar extensión descomprimida** y selecciona la carpeta.

## Privacidad y Seguridad

- KeepXClean no solicita contraseñas ni mensajes privados. Lee cookies de X localmente para identificar la cuenta y realizar operaciones solicitadas por el usuario. Las cookies de sesión y los valores de autorización se usan solo con X y nunca se envían a los servidores de KeepXClean. La política de privacidad detalla los informes comunitarios opcionales.
- **Valores Opt-In y Listas Locales**: En instalaciones nuevas, `syncNativeXBlock`, `enableCrowdReport` y la sincronización opcional (`chrome.storage.sync`) vienen **desactivados**; la sincronización excluye listas negras locales y registros, y el autodiagnóstico no envía telemetría ni PII.
- **Cero Telemetría**: Sin SDKs analíticos de terceros ni rastreadores publicitarios.
- Consulta la [**Política de Privacidad**](https://keepxclean.com/privacy/) oficial.

## Estructura y Desarrollo Local

```text
packages/shared/   Motor determinista, parser GraphQL de X, paquetes públicos en 10 idiomas (45 reglas), validador offline e i18n
apps/extension/    Extensión WXT (Manifest V3 — Chrome y Firefox), interfaz Shadow DOM, informe Canvas 2D y tareas en segundo plano
apps/server/       API en Cloudflare Workers, agregación D1, caché de instantáneas y CLI cloud-rules
apps/web/          Sitio oficial y simulador interactivo (keepxclean.com)
tests/e2e/         Suite de verificación E2E de 5 niveles
tests/browser-e2e/ Suite E2E real con extensión MV3 en Chromium
```

Requiere **Node.js ≥ 20** y **pnpm**:

```bash
pnpm install
pnpm dev:ext      # Modo desarrollo de la extensión
pnpm lint         # Análisis ESLint en todo el workspace
pnpm typecheck    # Verificación de tipos TypeScript
pnpm test         # Pruebas unitarias e integración
pnpm test:e2e     # Pruebas E2E de 5 niveles
pnpm build        # Compilación de producción
pnpm test:browser # Pruebas E2E reales en Chromium MV3
```

Consulta el historial de versiones en [CHANGELOG.md](../../CHANGELOG.md). Para despliegue propio y CI/CD, consulta [docs/DEPLOYMENT.md](../DEPLOYMENT.md).

## Autor y Licencia

- **Autor**: X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **Licencia**: Publicado bajo la [Licencia MIT](../../LICENSE). Proyecto independiente de código abierto, no afiliado a X Corp.
