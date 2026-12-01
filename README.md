# IP-Watcher

Предупреждает о смене внешнего IP-адреса, чтобы рабочая система не заблокировала аккаунт при скачке VPN между узлами.

- [extension/](extension/README.md) — расширение VS Code (готово).
- Программа для Windows в трее — этап 2, пока не начат.

## Релизы

Готовый `.vsix` публикуется в [Releases](https://github.com/theodorez3non/IP-Watcher/releases) через GitHub Actions ([release.yml](.github/workflows/release.yml)): проверка типов, тесты, сборка и упаковка, затем релиз с файлом `ip-watcher-<версия>.vsix`.

- Тегом: `git tag v0.2.0 && git push origin v0.2.0`
- Вручную: Actions → Release → Run workflow, указать версию (`0.2.0`)

Версия расширения берётся из тега, менять `package.json` не нужно. Установка: скачать `.vsix` из релиза и выполнить `code --install-extension ip-watcher-0.2.0.vsix --force`.
