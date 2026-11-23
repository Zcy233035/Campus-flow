#!/bin/zsh
set -e
cd -- "${0:A:h}"
if ! command -v node >/dev/null 2>&1; then
  print '需要安装 Node.js 22 或更新版本。'
  read '?按回车退出…'
  exit 1
fi
print '打开 http://127.0.0.1:8890 使用模拟器。密钥填写在本目录 .env 中；修改后需重启。'
node --env-file-if-exists=.env server.mjs
