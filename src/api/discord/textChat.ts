import { type VoiceConnection, VoiceConnectionStatus } from '@discordjs/voice';
import { Events, type Message, type VoiceBasedChannel } from 'discord.js';

/**
 * Calls `onMessage` for each message people send in the voice channel's text
 * chat, so they can type to the agent. Stops when the connection is destroyed.
 */
export function watchTextChat(
  channel: VoiceBasedChannel,
  connection: VoiceConnection,
  onMessage: (name: string, text: string) => void
): void {
  const { client } = channel;

  const handleMessage = (message: Message) => {
    const text = message.content.trim();
    if (message.channelId !== channel.id || message.author.bot || !text) return;

    onMessage(message.member?.displayName ?? message.author.displayName, text);
  };

  client.on(Events.MessageCreate, handleMessage);
  connection.once(VoiceConnectionStatus.Destroyed, () =>
    client.off(Events.MessageCreate, handleMessage)
  );
}
