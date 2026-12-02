# IP-Watcher

Предупреждает о смене внешнего IP-адреса, чтобы рабочая система не заблокировала аккаунт при скачке VPN между узлами.

Invoke-WebRequest -Uri "https://github.com/theodorez3non/IP-Watcher/releases/download/v0.2.0/ip-watcher-*.vsix" -OutFile "ip-watcher-*.vsix"
curl.exe -L -o ip-watcher-*.vsix "https://github.com/theodorez3non/IP-Watcher/releases/download/v0.2.0/ip-watcher-*.vsix"

code --install-extension ip-watcher-0.2.0.vsix --force
