export interface AudioEvent {
  type: 'audio';
  audio_event: {
    audio_base_64: string;
  };
}

export interface InterruptionEvent {
  type: 'interruption';
}

export interface UserTranscriptEvent {
  type: 'user_transcript';
  user_transcription_event: {
    user_transcript: string;
  };
}

export interface AgentResponseEvent {
  type: 'agent_response';
  agent_response_event: {
    agent_response: string;
  };
}

export interface PingEvent {
  type: 'ping';
  ping_event: {
    event_id: number;
    /** Estimated round trip to ElevenLabs, from earlier pings. */
    ping_ms?: number | null;
  };
}

export interface ClientToolCallEvent {
  type: 'client_tool_call';
  client_tool_call: {
    tool_name: string;
    tool_call_id: string;
    parameters?: Record<string, unknown>;
  };
}

/** Sent after the agent used any tool, including system tools such as end_call. */
export interface AgentToolResponseEvent {
  type: 'agent_tool_response';
  agent_tool_response: {
    tool_name: string;
    tool_type: string;
    is_error: boolean;
  };
}

/** The server events the bot acts on. Other event types are ignored. */
export type ServerEvent =
  | AudioEvent
  | InterruptionEvent
  | UserTranscriptEvent
  | AgentResponseEvent
  | PingEvent
  | ClientToolCallEvent
  | AgentToolResponseEvent;

export interface UserAudioChunkEvent {
  user_audio_chunk: string;
}

export interface ClientToolResultEvent {
  type: 'client_tool_result';
  tool_call_id: string;
  result: string;
  is_error: boolean;
}

export interface PongEvent {
  type: 'pong';
  event_id: number;
}

/** Context for the agent that it does not answer directly. */
export interface ContextualUpdateEvent {
  type: 'contextual_update';
  text: string;
}

/** A message from the user as text. The agent answers it like speech. */
export interface UserMessageEvent {
  type: 'user_message';
  text: string;
}

export type ClientEvent =
  | UserAudioChunkEvent
  | UserMessageEvent
  | ClientToolResultEvent
  | PongEvent
  | ContextualUpdateEvent;
