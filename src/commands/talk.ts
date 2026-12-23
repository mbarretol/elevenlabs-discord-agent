import {
  createAudioPlayer,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  VoiceConnectionStatus,
} from '@discordjs/voice';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { watchCallMembers } from '../api/discord/callMembers.js';
import { SpeechHandler } from '../api/discord/speech.js';
import { watchTextChat } from '../api/discord/textChat.js';
import { Agent, type AgentEndReason } from '../api/elevenlabs/agent.js';
import { getAgentUrl } from '../config/config.js';
import { logger } from '../config/logger.js';
import { createSearchDiscordMessagesTool } from '../tools/searchDiscordMessages.js';
import { createSoundboardTools } from '../tools/soundboard.js';
import { Embeds } from '../utils/embedHelper.js';

export const data = new SlashCommandBuilder()
  .setName('talk')
  .setDescription('Start a voice conversation.');

const VOICE_READY_TIMEOUT_MS = 20_000;
const pendingJoins = new Set<string>();

const END_MESSAGES: Record<AgentEndReason | 'alone', string> = {
  alone: 'Everyone else left the call.',
  end_call: 'Someone asked me to leave.',
  closed: 'The conversation ended.',
};

async function replyWithError(
  interaction: ChatInputCommandInteraction,
  message: string
): Promise<void> {
  await interaction.reply({
    embeds: [Embeds.error('Error', message)],
    flags: MessageFlags.Ephemeral,
  });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    return replyWithError(interaction, 'This command can only be used within a guild.');
  }

  const voiceChannel = interaction.member.voice.channel;

  if (!voiceChannel) {
    return replyWithError(interaction, 'You need to be in a voice channel to use this command.');
  }

  const { guildId } = interaction;
  if (pendingJoins.has(guildId) || getVoiceConnection(guildId)) {
    return replyWithError(interaction, 'Client is already in a voice channel.');
  }

  // Reserve the guild until joinVoiceChannel registers the connection synchronously.
  pendingJoins.add(guildId);
  try {
    await interaction.deferReply();
  } finally {
    pendingJoins.delete(guildId);
  }

  const connection = joinVoiceChannel({
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    channelId: voiceChannel.id,
    guildId: voiceChannel.guild.id,
    selfDeaf: false,
    selfMute: false,
  });

  try {
    const audioPlayer = createAudioPlayer();
    connection.subscribe(audioPlayer);

    const agent = new Agent({
      url: getAgentUrl(),
      audioPlayer,
      tools: {
        search_discord_messages: createSearchDiscordMessagesTool(
          interaction.member,
          interaction.channelId
        ),
        ...createSoundboardTools(interaction.member, voiceChannel),
      },
    });
    const { guild } = voiceChannel;
    const speech = new SpeechHandler(
      agent,
      connection,
      async userId => (await guild.members.fetch(userId)).displayName
    );
    await speech.initialize();

    const people = voiceChannel.members
      .filter(member => member.id !== interaction.client.user.id)
      .map(member => member.displayName);
    agent.sendContextualUpdate(
      `You are in the Discord voice channel "${voiceChannel.name}" on the server "${guild.name}". ` +
        `In the call: ${people.join(', ')}.`
    );

    watchTextChat(voiceChannel, connection, (name, text) => {
      agent.sendUserMessage(`${name} wrote in the chat: ${text}`);
      speech.forgetLastSpeaker();
    });

    let alone = false;
    watchCallMembers(voiceChannel, connection, agent, () => {
      alone = true;
      connection.destroy();
    });
    // Says why the bot left on its own. After /leave there is no reason, and
    // the command replies itself.
    const destroyed = new AbortController();
    connection.once(VoiceConnectionStatus.Destroyed, () => {
      destroyed.abort();
      const reason = alone ? 'alone' : agent.endReason;
      if (!reason) return;
      interaction.channel
        ?.send({ embeds: [Embeds.info('Voice Channel Left', END_MESSAGES[reason])] })
        .catch(error => logger.warn(error, 'Could not post why the voice session ended'));
    });

    await entersState(
      connection,
      VoiceConnectionStatus.Ready,
      AbortSignal.any([destroyed.signal, AbortSignal.timeout(VOICE_READY_TIMEOUT_MS)])
    );
    await interaction.editReply({
      embeds: [Embeds.success('Connected', "Let's chat!")],
    });
  } catch (error) {
    logger.error(error, 'Failed to start voice session');
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();

    await interaction.editReply({
      embeds: [
        Embeds.error(
          'Voice Session Failed',
          "Couldn't start the live conversation. Please try again in a moment."
        ),
      ],
    });
  }
}
