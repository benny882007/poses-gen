# Размещение Pose Studio за Nginx

Pose Studio — статическое браузерное приложение. Nginx раздаёт HTML и JavaScript-файлы; Python-сервер, reverse proxy, backend, Node.js и npm на production-хосте не нужны.

## 1. Состав каталога публикации

Не публикуйте весь Git checkout. Создайте отдельный каталог, содержащий только runtime-файлы:

\`\`\`sh
sudo install -d -m 0755 /var/www/pose-studio
sudo install -m 0644 index.html model-data.js model-lib.js \
  anatomy-model.js anatomy-solver.js legacy-anatomy-converter.js \
  anatomy-operations.js anatomy-workspace.js project-storage.js \
  anatomy-document.js history.js body-shape-profile.js \
  body-surface-geometry.js body-torso-geometry.js \
  body-surface-renderer.js ui.js /var/www/pose-studio/
\`\`\`

Этот список соответствует браузерным модулям приложения. Не копируйте в web-root \`.git\`, \`.github\`, \`tests\`, \`node_modules\`, \`package*.json\`, \`server.py\`, документацию или локальные конфигурации.

Проверяйте список при добавлении новых runtime imports: каждый локальный импорт из \`index.html\`/ \`ui.js\` должен присутствовать в каталоге публикации.

## 2. Вариант A — подкаталог сайта

Для адреса \`https://example.com/pose-studio/\` используйте \`nginx-pose-studio-subpath.conf.example\`.

1. Скопируйте конфигурацию в \`/etc/nginx/sites-available/pose-studio\`.
2. Замените \`example.com\` на имя сайта и путь \`/var/www/pose-studio/\` на фактический каталог.
3. Подключите файл через \`sites-enabled\` либо перенесите location-блоки в существующий HTTPS server block.
4. Для production используйте уже настроенный HTTPS server block и сертификат; пример намеренно не создаёт и не меняет TLS-конфигурацию.
5. Проверьте конфигурацию и перечитайте её:

\`\`\`sh
sudo nginx -t
sudo systemctl reload nginx
\`\`\`

Путь без завершающего слеша перенаправляется на \`/pose-studio/\`. Это важно: относительные ES module imports должны разрешаться внутри каталога приложения.

Не добавляйте `try_files $request_filename =404` в этот `location` с `alias`: такая комбинация может возвращать `404` даже для существующих файлов. Шаблон намеренно разрешает файлы напрямую через `alias`; отсутствующие файлы Nginx и так возвращает как `404`. После изменения проверяйте не только `nginx -t`, но и реальные GET-запросы к `/pose-studio/`, `ui.js` и заведомо отсутствующему файлу.

## 3. Вариант B — Pose Studio в корне сайта

Для адреса \`https://example.com/\` используйте \`nginx-pose-studio-root.conf.example\`. Он предполагает, что каталог приложения является document root сайта. Не используйте его, если в корне уже размещён другой сайт: в таком случае выбирайте вариант A.

## 4. MIME-типы и кэширование

Убедитесь, что в контексте \`http\` Nginx подключён стандартный файл \`mime.types\` (обычно \`include /etc/nginx/mime.types;\`). JavaScript-модули должны отдаваться как \`application/javascript\` или \`text/javascript\`, а не как \`text/plain\`/ \`application/octet-stream\`. С \`X-Content-Type-Options: nosniff\` неверный MIME приведёт к блокировке модулей браузером.

Конфигурации задают \`Cache-Control: no-cache\`: браузер может хранить файлы, но должен проверять актуальность при повторном обращении. Имена файлов пока не содержат content hash, поэтому длительный \`immutable\` cache здесь не подходит.

## 5. Проверка после публикации

Для подкаталога:

\`\`\`sh
curl -I https://example.com/pose-studio/
curl -I https://example.com/pose-studio/ui.js
curl -I https://example.com/pose-studio/project-storage.js
curl -I https://example.com/pose-studio/anatomy-document.js
curl -I https://example.com/pose-studio/body-shape-profile.js
curl -I https://example.com/pose-studio/body-surface-geometry.js
curl -I https://example.com/pose-studio/body-torso-geometry.js
curl -I https://example.com/pose-studio/body-surface-renderer.js
\`\`\`

Проверьте:
- HTML возвращает 200;
- JS-модули возвращают 200 и корректный JavaScript Content-Type;
- ответы содержат \`X-Content-Type-Options: nosniff\` и \`Cache-Control: no-cache\`;
- \`/pose-studio\` перенаправляется на \`/pose-studio/\`;
- приложение открывается без ошибок загрузки модулей в DevTools.

Затем измените тестовую анатомию, дождитесь сообщения о локальном сохранении, перезагрузите страницу и убедитесь, что изменение восстановилось. IndexedDB будет отдельной для каждого origin: \`http://localhost\`, \`https://example.com\` и \`https://example.com/pose-studio/\` — разные origin/хранилища в зависимости от схемы и host (путь сам по себе origin не меняет). При переходе с localhost на production используйте JSON export/import.

## 6. Ограничения автономности

После первой загрузки браузер хранит рабочие данные в IndexedDB и продолжает выполнять редактор локально. Но это не полноценное offline-first приложение: при очистке кэша/данных сайта IndexedDB может быть удалена; при первом открытии или после обновления файлов браузеру нужен доступ к Nginx. Для надёжного переноса и резервирования используйте JSON export.

Конфигурация CSP разрешает только same-origin scripts/connections, встроенные стили, а также data/blob изображения, необходимые для UI и локального экспорта. Внешние CDN и сторонние runtime-зависимости не используются.
