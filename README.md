# IP-Watcher

Расширение для VS Code, которое предупреждает о смене внешнего IP-адреса. Помогает избежать блокировки аккаунта рабочей системой при переключении VPN между узлами.

## Установка на Windows

Скачайте актуальный файл расширения `.vsix` из последнего релиза.

### PowerShell

```powershell
$asset = (Invoke-RestMethod "https://api.github.com/repos/theodorez3non/IP-Watcher/releases/latest").assets |
    Where-Object { $_.name -like "*.vsix" } |
    Select-Object -First 1

Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $asset.name
```

### curl

В командной строке `cmd` или PowerShell:

```powershell
$asset = (Invoke-RestMethod "https://api.github.com/repos/theodorez3non/IP-Watcher/releases/latest").assets |
    Where-Object { $_.name -like "*.vsix" } |
    Select-Object -First 1

curl.exe -L -o "ip-watcher.vsix" $asset.browser_download_url
```

> Ключ `-L` обязателен: GitHub перенаправляет запрос на другой сервер при скачивании файла.

## Установка расширения в VS Code

После скачивания файла `.vsix` выполните:

```cmd
code --install-extension ip-watcher.vsix --force
```

Если команда `code` недоступна, установите её через VS Code:  
**Command Palette → Shell Command: Install 'code' command in PATH**.

## Примечание

Скрипты автоматически берут файл `.vsix` из последнего релиза, поэтому номер версии указывать не нужно.
