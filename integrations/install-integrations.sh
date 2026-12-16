#!/usr/bin/env bash
set -euo pipefail

RAW_BASE="${FAN_SOULE_RAW_URL:-https://raw.githubusercontent.com/wakaka6/fan-soule/main/integrations}"
INSTALL_DIR="${FAN_SOULE_INTEGRATIONS_DIR:-$HOME/Library/Application Support/FanSoule/integrations}"

SCRIPT_SOURCE="${BASH_SOURCE[0]:-}"
LOCAL_DIR=""
if [[ -n "$SCRIPT_SOURCE" && -f "$SCRIPT_SOURCE" ]]; then
  CANDIDATE_DIR="$(cd "$(dirname "$SCRIPT_SOURCE")" && pwd)"
  if [[ -f "$CANDIDATE_DIR/pi-omp/fan-soule-bridge.ts" ]]; then
    LOCAL_DIR="$CANDIDATE_DIR"
  fi
fi

echo "Installing Fan Soule integrations..."

if [[ -n "$LOCAL_DIR" ]]; then
  INTEGRATIONS_DIR="$LOCAL_DIR"
else
  INTEGRATIONS_DIR="$INSTALL_DIR"
  mkdir -p "$INTEGRATIONS_DIR/pi-omp" "$INTEGRATIONS_DIR/shell" "$INTEGRATIONS_DIR/git"

  download_file() {
    local rel="$1"
    local dest="$INTEGRATIONS_DIR/$rel"
    local tmp="${dest}.tmp.$$"
    curl -fsSL "$RAW_BASE/$rel" -o "$tmp"
    mv "$tmp" "$dest"
  }

  echo "  Downloading scripts to $INTEGRATIONS_DIR ..."
  download_file "pi-omp/fan-soule-bridge.ts"
  download_file "shell/fan-soule-zsh.zsh"
  download_file "git/post-commit"
  chmod +x "$INTEGRATIONS_DIR/git/post-commit"
fi

BRIDGE="$INTEGRATIONS_DIR/pi-omp/fan-soule-bridge.ts"
ZSH_HOOK="$INTEGRATIONS_DIR/shell/fan-soule-zsh.zsh"
GIT_HOOK="$INTEGRATIONS_DIR/git/post-commit"

# 1. pi extension
if [[ -d "$HOME/.pi/agent" ]]; then
  mkdir -p "$HOME/.pi/agent/extensions"
  ln -sf "$BRIDGE" "$HOME/.pi/agent/extensions/fan-soule.ts"
  echo "  [OK] Linked pi extension  -> ~/.pi/agent/extensions/fan-soule.ts"
else
  echo "  [SKIP] ~/.pi/agent not found"
fi

# 2. omp (oh-my-pi) extension
if [[ -d "$HOME/.omp/agent" ]]; then
  mkdir -p "$HOME/.omp/agent/extensions"
  ln -sf "$BRIDGE" "$HOME/.omp/agent/extensions/fan-soule.ts"
  echo "  [OK] Linked omp extension -> ~/.omp/agent/extensions/fan-soule.ts"
else
  echo "  [SKIP] ~/.omp/agent not found"
fi

echo ""
echo "Optional shell & git hooks (add manually if desired):"
echo "  # Zsh (~/.zshrc):"
echo "  source \"$ZSH_HOOK\""
echo ""
echo "  # Git post-commit (in target repo):"
echo "  cp \"$GIT_HOOK\" .git/hooks/post-commit && chmod +x .git/hooks/post-commit"
echo ""
echo "Herdr, Magpie, and T3 Code work automatically without extra hooks."
