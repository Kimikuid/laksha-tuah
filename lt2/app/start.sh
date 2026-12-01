#!/data/data/com.termux/files/usr/bin/bash
set -e
APP=/sdcard/Scripts/lt/app
TOOLS=/data/data/com.termux/files/usr/tmp/opencode
PORT=5178

if curl -s --max-time 2 -o /dev/null "http://127.0.0.1:$PORT/"; then
  echo "Server sudah jalan: http://localhost:$PORT/"
  exit 0
fi

termux-wake-lock

if [ ! -f "$TOOLS/mcp-server-manager.js" ] || [ ! -f "$TOOLS/mcp-call.js" ] || [ ! -f "$TOOLS/autojs-server.js" ]; then
  echo "Helper AutoJS6 MCP tidak ditemukan di $TOOLS"
  exit 1
fi

node "$TOOLS/mcp-server-manager.js"

for i in $(seq 1 20); do
  sleep 1
  if curl -s --max-time 2 -o /dev/null "http://127.0.0.1:$PORT/"; then
    echo "Server siap: http://localhost:$PORT/"
    exit 0
  fi
done

echo "Gagal start server. Cek pairing MCP AutoJS6 / log script AutoJS6."
exit 1
