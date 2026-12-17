# Pipi-Boy (避难所小子桌宠) Kitty / Zsh shell hook
# Add this line to your ~/.zshrc:
#   source /path/to/pipi-boy/integrations/shell/fan-soule-zsh.zsh

typeset -g _PIPI_BOY_LAST_CMD=""
typeset -g _PIPI_BOY_CMD_START=0
typeset -g _PIPI_BOY_PORT="${PIPI_BOY_PORT:-19528}"

_pipi_boy_preexec() {
  _PIPI_BOY_LAST_CMD="$1"
  _PIPI_BOY_CMD_START=$EPOCHSECONDS
}

_pipi_boy_precmd() {
  local exit_code=$?
  [[ -z "$_PIPI_BOY_LAST_CMD" ]] && return 0

  local cmd="$_PIPI_BOY_LAST_CMD"
  local dur=$(( EPOCHSECONDS - _PIPI_BOY_CMD_START ))
  _PIPI_BOY_LAST_CMD=""

  # Only report interesting commands (tests, builds, git, rm, or commands taking >= 5s / failing)
  if [[ "$exit_code" -ne 0 ]] || (( dur >= 5 )) || [[ "$cmd" == *(test|build|tsc|cargo|pytest|vitest|jest|git\ push|rm\ -rf)* ]]; then
    local escaped="${cmd//\\/\\\\}"
    escaped="${escaped//\"/\\\"}"
    (
      curl -sS -m 0.4 -X POST "http://127.0.0.1:${_PIPI_BOY_PORT}/event" \
        -H "Content-Type: application/json" \
        -d "{\"type\":\"shell_cmd\",\"source\":\"kitty\",\"cmd\":\"${escaped:0:120}\",\"exitCode\":${exit_code},\"durationSec\":${dur}}" \
        >/dev/null 2>&1
    ) &!
  fi
}

autoload -Uz add-zsh-hook
add-zsh-hook preexec _pipi_boy_preexec
add-zsh-hook precmd _pipi_boy_precmd
