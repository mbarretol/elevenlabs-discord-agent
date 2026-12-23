import { type VoiceConnection, VoiceConnectionStatus } from '@discordjs/voice';
import { Events, type VoiceBasedChannel, type VoiceState } from 'discord.js';
import type { Agent } from '../elevenlabs/agent.js';

/**
 * Tells the agent when people join or leave the voice channel, and calls
 * `onAlone` when only bots are left in it. Stops when the connection is destroyed.
 */
export function watchCallMembers(
  channel: VoiceBasedChannel,
  connection: VoiceConnection,
  agent: Agent,
  onAlone: () => void
): void {
  const { client } = channel;

  const handleVoiceStateUpdate = (oldState: VoiceState, newState: VoiceState) => {
    const member = newState.member;
    // Mute, deafen and other updates keep the channel.
    if (!member || member.user.bot || oldState.channelId === newState.channelId) return;

    if (newState.channelId === channel.id) {
      agent.sendContextualUpdate(`${member.displayName} joined the call.`);
    } else if (oldState.channelId === channel.id) {
      agent.sendContextualUpdate(`${member.displayName} left the call.`);
      if (channel.members.every(({ user }) => user.bot)) onAlone();
    }
  };

  client.on(Events.VoiceStateUpdate, handleVoiceStateUpdate);
  connection.once(VoiceConnectionStatus.Destroyed, () =>
    client.off(Events.VoiceStateUpdate, handleVoiceStateUpdate)
  );
}
