# Fan Soule (梵醺儿桌宠) Kitty / Zsh shell hook
# Add this line to your ~/.zshrc:
#   source /Users/wkk/code/fun/fan-soule/integrations/shell/fan-soule-zsh.zsh

typeset -g _FAN_SOULE_LAST_CMD=""
typeset -g _FAN_SOULE_CMD_START=0
typeset -g _FAN_SOULE_PORT="${FAN_SOULE_PORT:-19527}"

_fan_soule_preexec() {
  _FAN_SOULE_LAST_CMD="$1"
  _FAN_SOULE_CMD_START=$EPOCHSECONDS
}

_fan_soule_precmd() {
  local exit_code=$?
  [[ -z "$_FAN_SOULE_LAST_CMD" ]] && return 0

  local cmd="$_FAN_SOULE_LAST_CMD"
  local dur=$(( EPOCHSECONDS - _FAN_SOULE_CMD_START ))
  _FAN_SOULE_LAST_CMD=""

  # Only report interesting commands (tests, builds, git, rm, or commands taking >= 5s / failing)
  if [[ "$exit_code" -ne 0 ]] || (( dur >= 5 )) || [[ "$cmd" == *(test|build|tsc|cargo|pytest|vitest|jest|git\ push|rm\ -rf)* ]]; then
    local escaped="${cmd//\\/\\\\}"
    escaped="${escaped//\"/\\\"}"
    (
      curl -sS -m 0.4 -X POST "http://127.0.0.1:${_FAN_SOULE_PORT}/event" \
        -H "Content-Type: application/json" \
        -d "{\"type\":\"shell_cmd\",\"source\":\"kitty\",\"cmd\":\"${escaped:0:120}\",\"exitCode\":${exit_code},\"durationSec\":${dur}}" \
        >/dev/null 2>&1
    ) &!
  fi
}

autoload -Uz add-zsh-hook
add-zsh-hook preexec _fan_soule_preexec
add-zsh-hook precmd _fan_soule_precmd
