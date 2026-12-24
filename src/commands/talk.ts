import {
  createAudioPlayer,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  type VoiceConnection,
  VoiceConnectionStatus,
} from '@discordjs/voice';
import {
  ChatInputCommandInteraction,
  MessageFlags,
  SlashCommandBuilder,
  type VoiceBasedChannel,
} from 'discord.js';
import { watchCallMembers } from '../api/discord/callMembers.js';
import { SpeechHandler } from '../api/discord/speech.js';
import { watchTextChat } from '../api/discord/textChat.js';
import { Agent } from '../api/elevenlabs/agent.js';
import { getAgentUrl } from '../config/config.js';
import { logger } from '../config/logger.js';
import { createSearchDiscordMessagesTool } from '../tools/searchDiscordMessages.js';
import { createSoundboardTools } from '../tools/soundboard.js';
import { Embeds } from '../utils/embedHelper.js';

const VOICE_READY_TIMEOUT_MS = 20_000;

export const data = new SlashCommandBuilder()
  .setName('talk')
  .setDescription('Start a voice conversation.');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    return replyWithError(interaction, 'This command can only be used within a guild.');
  }

  const voiceChannel = interaction.member.voice.channel;
  if (!voiceChannel) {
    return replyWithError(interaction, 'You need to be in a voice channel to use this command.');
  }

  if (getVoiceConnection(interaction.guildId)) {
    return replyWithError(interaction, 'Client is already in a voice channel.');
  }

  // Join before the first await, so a second /talk already finds this connection.
  const connection = joinVoiceChannel({
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    channelId: voiceChannel.id,
    guildId: voiceChannel.guild.id,
    selfDeaf: false,
    selfMute: false,
  });

  try {
    await interaction.deferReply();
    await startSession(interaction, voiceChannel, connection);
    await entersState(connection, VoiceConnectionStatus.Ready, VOICE_READY_TIMEOUT_MS);

    connection.once(VoiceConnectionStatus.Destroyed, () => sayGoodbye(interaction));
    await interaction.editReply({ embeds: [Embeds.success('Connected', "Let's chat!")] });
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

/**
 * Connects the voice channel to a new ElevenLabs agent session. Destroying the
 * voice connection ends the session.
 */
async function startSession(
  interaction: ChatInputCommandInteraction<'cached'>,
  voiceChannel: VoiceBasedChannel,
  connection: VoiceConnection
): Promise<void> {
  const { guild, members } = voiceChannel;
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
  const speech = new SpeechHandler(
    agent,
    connection,
    async userId => (await guild.members.fetch(userId)).displayName
  );
  await speech.initialize();

  const people = members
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
  watchCallMembers(voiceChannel, connection, agent, () => connection.destroy());
}

function sayGoodbye(interaction: ChatInputCommandInteraction<'cached'>): void {
  interaction.channel
    ?.send({ embeds: [Embeds.info('Voice Channel Left', 'The conversation ended.')] })
    .catch(error => logger.warn(error, 'Could not post that the voice session ended'));
}

async function replyWithError(
  interaction: ChatInputCommandInteraction,
  message: string
): Promise<void> {
  await interaction.reply({
    embeds: [Embeds.error('Error', message)],
    flags: MessageFlags.Ephemeral,
  });
}
