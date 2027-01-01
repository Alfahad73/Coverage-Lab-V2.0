#!/bin/sh
# Installs Wingbits Coverage Lab on 64-bit Linux, including Raspberry Pi OS (64-bit).
#   sh install.sh [--yes] [--service] [--network] [--receivers=ip,ip] [--language=ar] [--data=/folder]
# --service  starts it with the machine (systemd, this user only)
# --network  opens the page to other devices over HTTPS with a password
# No root is needed, and nothing is changed outside this folder except the service file.
set -eu
NODE_LINE=24
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$here"
yes=0 service=0
for a in "$@"; do
  case $a in
    --yes) yes=1 ;;
    --service) service=1 ;;
    -h | --help) sed -n '2,7s/^# \{0,1\}//p' "$0"; exit 0 ;;
  esac
done
ask() {
  [ "$yes" = 1 ] && return 0
  printf '%s [Y/n] ' "$1"
  read -r reply || reply=n
  case $reply in [Nn]*) return 1 ;; esac
}
case $(uname -s) in Linux) ;; *) echo "This script is for Linux. See docs/install." >&2; exit 1 ;; esac
# The kernel can be 64-bit under a 32-bit system (older Raspberry Pi OS), so the system itself is asked too.
case $(uname -m) in
  x86_64 | amd64) arch=x64 ;;
  aarch64 | arm64) arch=arm64 ;;
  *) echo "A 64-bit system is needed (x86_64 or arm64). This one is $(uname -m)." >&2; exit 1 ;;
esac
if [ "$(getconf LONG_BIT 2>/dev/null || echo 64)" != 64 ]; then
  echo "This system is 32-bit. Install the 64-bit Raspberry Pi OS first." >&2
  exit 1
fi
good() {
  "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null
}
if [ -x "$here/.node/bin/node" ] && good "$here/.node/bin/node"; then
  PATH="$here/.node/bin:$PATH"
elif ! { command -v node >/dev/null 2>&1 && good node && command -v npm >/dev/null 2>&1; }; then
  if ldd --version 2>&1 | grep -qi musl; then
    echo "Install Node.js 22.18 or later first (Alpine: apk add nodejs npm)." >&2
    exit 1
  fi
  ask "Node.js 22.18 or later was not found. Download Node.js $NODE_LINE from nodejs.org into this folder?" || { echo "Install Node.js 22.18 or later, then run this again." >&2; exit 1; }
  for t in curl tar gzip sha256sum; do
    command -v $t >/dev/null 2>&1 || { echo "$t is needed: install it with your package manager." >&2; exit 1; }
  done
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  base="https://nodejs.org/dist/latest-v$NODE_LINE.x"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums"
  line=$(grep -E "  node-v$NODE_LINE\.[0-9.]+-linux-$arch\.tar\.gz\$" "$tmp/sums")
  name=${line##* }
  echo "Downloading $name"
  curl -fL --progress-bar "$base/$name" -o "$tmp/$name"
  (cd "$tmp" && printf '%s\n' "$line" | sha256sum -c -)
  mkdir -p "$here/.node"
  tar -xzf "$tmp/$name" -C "$here/.node" --strip-components=1
  PATH="$here/.node/bin:$PATH"
fi
export PATH
echo "Node.js $(node -v)"
if [ -f coverage-lab/.env ]; then
  echo "Existing settings kept (coverage-lab/.env)."
  if [ ! -f coverage-lab/.packaged ] && ask "Rebuild this copy after an update?"; then
    (cd coverage-lab && npm ci --ignore-scripts && npm run build)
  fi
else
  node tools/setup.mjs "$@"
fi
if [ "$service" = 0 ] && [ "$yes" = 0 ] && command -v systemctl >/dev/null 2>&1; then
  ask "Start it automatically with this machine?" && service=1
fi
if [ "$service" = 1 ]; then
  case $here in *[\"%\\\$]*) echo "This folder's name can't be used in a service. Move it and try again." >&2; exit 1 ;; esac
  dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  mkdir -p "$dir"
  cat >"$dir/coverage-lab.service" <<UNIT
[Unit]
Description=Wingbits Coverage Lab recorder

[Service]
ExecStart=/bin/sh "$here/run.sh"
Restart=on-failure
RestartSec=10
TimeoutStopSec=60
UMask=0077

[Install]
WantedBy=default.target
UNIT
  echo "Service file: $dir/coverage-lab.service"
  if systemctl --user daemon-reload 2>/dev/null && systemctl --user enable coverage-lab.service && systemctl --user restart coverage-lab.service; then
    loginctl enable-linger "$(id -un)" 2>/dev/null || echo "To keep it running after you sign out: sudo loginctl enable-linger $(id -un)"
    echo "Running. Status: systemctl --user status coverage-lab"
  else
    echo "Could not reach systemd for this user. Sign in normally (not through su or sudo) and run: systemctl --user enable --now coverage-lab" >&2
  fi
else
  echo "Start it with: sh run.sh"
fi
