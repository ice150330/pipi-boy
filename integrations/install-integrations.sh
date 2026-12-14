#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BRIDGE="$ROOT/integrations/pi-omp/fan-soule-bridge.ts"

echo "🍷 Installing Fan Soule integrations..."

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
echo "  # Kitty / Zsh (~/.zshrc):"
echo "  source \"$ROOT/integrations/shell/fan-soule-zsh.zsh\""
echo ""
echo "  # Git post-commit (in any repo or global core.hooksPath):"
echo "  cp \"$ROOT/integrations/git/post-commit\" .git/hooks/post-commit && chmod +x .git/hooks/post-commit"
echo ""
echo "Herdr multi-agent discovery works automatically via ~/.config/herdr/herdr.sock!"
