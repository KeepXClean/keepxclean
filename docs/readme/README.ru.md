<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Локальное расширение для очистки ленты и ответов в X (Twitter) от спама и информационного шума</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Установить-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=ru"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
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
    <a href="./README.es.md">Español</a> ·
    <a href="./README.pt.md">Português</a> ·
    <a href="./README.fr.md">Français</a> ·
    <a href="./README.de.md">Deutsch</a> ·
    <strong>Русский</strong>
  </p>
</div>

---

**KeepXClean** локально обрабатывает поток GraphQL в X (`x.com`) быстрее **1 мс** — объединяя защиту от спама, ботов и двойников, **Post X-Ray с локальным радаром сигналов 48 ч** и **Quick Peek по правому клику с плавающим Split-Theatre видео (0 мс)** при неизменных 2 разрешениях (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/?lang=ru#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="Демо-GIF KeepXClean v0.7: Quick Peek по правому клику, плавающее видео 0 мс и режим Split-Theatre" />
  </a>
  <p><a href="https://keepxclean.com/?lang=ru#video"><strong>▶ Смотреть полное 42-секундное промо-видео на keepxclean.com</strong></a></p>

</div>

## Ключевые возможности

- **Quick Peek 2.5 — Полный кокпит X, экспорт `.md`, защита от AI-шаблонов и очистка UI (`v0.8.0` – `v0.9.0`)**: Нативные действия X (Ответить, Репост, Лайк, Закладка, Цитировать, Подписаться), листание `J`/`K` и полный ридер X Articles, а также **Примечания сообщества** (с авто-вето в радаре сигналов), опросы и карточки ссылок без лишних запросов. Добавлены скорость видео `0.75×–2×`, одноклавишные шорткаты (`L/B/T/R/C/S/W/M/F/?`), скачивание `.md` с YAML Frontmatter и дайджест 48 ч, локальная защита от шаблонных ИИ-ответов (включена в строгом режиме) и опциональная очистка левого меню, вкладки «Вы читаете» и чистых репостов.
- **Quick Peek по Правому Клику, Плавающее Видео `0.0 мс` и Split-Theatre (`v0.7.0` – `v0.7.1`)**: Правый клик по любому посту или свёрнутой полосе (`Shift+ПКМ` сохраняет системное меню) открывает пост на месте с 4K Lightbox, очищенными ответами и копированием треда в 1 клик без потери позиции ленты. При прокрутке комментариев тот же узел `<video>` без разрыва (`0.0 мс`) уходит влево с разворачиванием **Split-Theatre** во всю высоту, полным экраном, закрытием по правому клику на медиа и защитой ленты от прокликивания и случайного включения звука.
- **Post X-Ray по Клику, Локальный Радар 48 ч и Очистка Ленты (`v0.6.0` – `v0.7.0`)**: Оставляет обычные посты на `0px` (`signals_only` по умолчанию), подсвечивая `🚀 Rising Hit`, `💎 High-Save` и `🎯 High views · Low replies` с диагностикой скорости/сохранений, раскрытием реферальных ссылок `?ref=`, проверкой региона и переименований и локальным архивом 48 ч. Также блокирует `< 5с` ботов-снайперов, межтредовую копипасту, вырезает `"Discover more"` / `"Кого читать"` / баннеры Premium и без конфликтов работает с **uBlock Origin Lite**.
- **Локальный движок (`< 1 мс`) и самодиагностика парсинга**: Анализирует в памяти ответы GraphQL от X без единого нового разрешения (`storage` + `alarms`), без входа в аккаунт и с локальной самодиагностикой GraphQL (обезличенная диагностическая сводка, автовосстановление, ноль телеметрии).
- **Рентген-HUD, Глобальный радар двойников и точность (`v0.5.0`)**: Добавляет **X-Ray HUD во всплывающей карточке** без лишних запросов, локальную историю смены `@ника`, **глобальный радар двойников** (гомоглифы + 64-битный `dHash` аватара + защита честных пародий) и **личный кибер-блокнот меток за 2 с**, а также перехватывает **мелкие личные Blue-аккаунты для фарма охватов**, **повторяющиеся ответы**, **защищает ветки обсуждений и треды**, использует **окно Snowflake по реальному времени**, **защищает `@grok`, организации и осмысленные цитаты (`QT`)**, **`crowdBlock` с защитой от накруток**, **проверку X Cards**, **пакеты на 10 языках (45 правил)**, **`+ слово-исключение`** и **временное скрытие (`24h` / `7d` / `30d`)**.
- **7 режимов разделов (`Для вас`, `Вы читаете`, `Списки`, `Сообщества`, `Обзор`, `Ответы`, `Поиск`) + Безопасный режим Закладок и Уведомлений**: Независимые режимы, исправление `/quotes`, сохранность Закладок и Уведомлений (удаляется только реклама) и быстрые действия из раскрытой плашки.
- **Локальная песочница правил, 3 режима синхронизации с X, аналитика и синхронизация**: **Проверка правил за `< 1 мс`**, отбор **вероятных ложных срабатываний**, **3 режима синхронизации с X (`Только локально` / `Игнорировать в X` / `Заблокировать в X`)**, **локальный PNG-отчёт на Canvas 2D** (без PII), **окно отмены 4,5 с** и **необязательная синхронизация `chrome.storage.sync`** (выключена по умолчанию).
- **10 языков интерфейса и Chrome / Firefox MV3**: Русский, английский, китайский (упр./трад.), японский, корейский, испанский, португальский, французский и немецкий.

## Установка

### Вариант 1: Chrome Web Store (Рекомендуется)

Установите в 1 клик из [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) (поддерживаются Chrome, Edge, Brave, Arc и другие настольные браузеры на Chromium).

### Вариант 2: Ручная установка (`.zip`)

1. Скачайте свежий архив `keepxcleanextension-*-chrome.zip` из [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) и распакуйте его.
2. Откройте `chrome://extensions` и включите **Режим разработчика**.
3. Нажмите **Загрузить распакованное расширение** и выберите папку.

## Конфиденциальность и безопасность

- KeepXClean не запрашивает пароли и личные сообщения. Cookie X читаются локально для определения аккаунта и выполнения действий, запрошенных пользователем. Cookie сеанса и значения авторизации используются только для запросов к X и не отправляются на серверы KeepXClean. Необязательные отчёты сообщества описаны в политике конфиденциальности.
- **Opt-In по умолчанию и локальные списки**: При чистой установке `syncNativeXBlock`, `enableCrowdReport` и опциональная синхронизация (`chrome.storage.sync`) **выключены**; локальные чёрные списки и журналы не синхронизируются, а самодиагностика парсинга работает строго локально без PII и телеметрии.
- **Ноль телеметрии**: Никаких сторонних аналитических SDK и рекламных трекеров.
- Подробнее в официальной [**Политике конфиденциальности**](https://keepxclean.com/privacy/).

## Структура репозитория и разработка

```text
packages/shared/   Детерминированный движок правил, парсер GraphQL X, пакеты на 10 языках (45 правил), валидатор офлайн-пакетов и i18n
apps/extension/    Браузерное расширение WXT (Manifest V3 — Chrome и Firefox), интерфейс Shadow DOM, PNG-отчёт Canvas 2D и фоновые задачи
apps/server/       API на Cloudflare Workers, агрегация D1, кэш снимков и CLI cloud-rules
apps/web/          Официальный сайт и интерактивная песочница (keepxclean.com)
tests/e2e/         5-уровневый набор E2E и нагрузочных тестов
tests/browser-e2e/ Реальный E2E-набор расширения MV3 в Chromium
```

Требуются **Node.js ≥ 20** и **pnpm**:

```bash
pnpm install
pnpm dev:ext      # Запуск расширения в режиме разработки
pnpm lint         # Проверка ESLint по всему рабочему пространству
pnpm typecheck    # Проверка типов TypeScript
pnpm test         # Запуск модульных и интеграционных тестов
pnpm test:e2e     # Запуск 5-уровневых E2E-тестов
pnpm build        # Сборка для продакшена
pnpm test:browser # Запуск реальных E2E-тестов в Chromium MV3
```

История релизов — в [CHANGELOG.md](../../CHANGELOG.md). Инструкции по самостоятельному развертыванию и CI/CD вынесены в [docs/DEPLOYMENT.md](../DEPLOYMENT.md).

## Автор и лицензия

- **Автор**: X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **Лицензия**: Распространяется по [лицензии MIT](../../LICENSE). Независимый проект с открытым исходным кодом, не связанный с X Corp.
