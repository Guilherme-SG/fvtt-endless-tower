export const MIDI_QOL_MODULE_ID = "midi-qol";
export const MIDI_QOL_CONFIG_SETTING = "ConfigSettings";
export const MONKS_TOKENBAR_MODULE_ID = "monks-tokenbar";
export const EPIC_ROLLS_MODULE_ID = "epic-rolls-5e";

export const SOCKET_ACTION_MTB_CONTESTED_REQUEST = "ROLL_DISPATCHER_MTB_CONTESTED_REQUEST";
export const SOCKET_ACTION_MTB_CONTESTED_RESULT = "ROLL_DISPATCHER_MTB_CONTESTED_RESULT";
export const SOCKET_ACTION_MTB_SINGLE_REQUEST = "ROLL_DISPATCHER_MTB_SINGLE_REQUEST";
export const SOCKET_ACTION_MTB_SINGLE_RESULT = "ROLL_DISPATCHER_MTB_SINGLE_RESULT";
export const SOCKET_ACTION_MTB_GROUP_REQUEST = "ROLL_DISPATCHER_MTB_GROUP_REQUEST";
export const SOCKET_ACTION_MTB_GROUP_RESULT = "ROLL_DISPATCHER_MTB_GROUP_RESULT";
export const SOCKET_ACTION_ABILITY_OVERRIDE = "ROLL_DISPATCHER_ABILITY_OVERRIDE";

export const CONTESTED_ROLL_TIMEOUT_MS = 120000;
export const GROUP_ROLL_TIMEOUT_MS = 180000;
export const ABILITY_OVERRIDE_TTL_MS = 180000;

export const UI_TEXT = {
  mtbNoActiveGmFallback:
    "Nenhum Mestre conectado para coordenar o Monk's Token Bar. Executando rolagem nativa do D&D 5e.",
  mtbTimeoutFallback:
    "Tempo esgotado aguardando a disputa no Monk's Token Bar. Executando rolagem nativa do D&D 5e.",
  mtbGroupTimeoutFallback:
    "Tempo esgotado aguardando o teste de grupo no Monk's Token Bar. Executando rolagem nativa do D&D 5e.",
  mtbUnavailableFallback:
    "Monk's Token Bar indisponível no momento. Executando rolagem nativa do D&D 5e.",
  rerErrorFallback:
    "Falha ao abrir a disputa no Epic Rolls 5e. Executando rolagem nativa do D&D 5e.",
  rerGroupErrorFallback:
    "Falha ao abrir o teste de grupo no Epic Rolls 5e. Executando rolagem nativa do D&D 5e.",
} as const;
