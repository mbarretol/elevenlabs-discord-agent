import {
  ChannelType,
  type GuildBasedChannel,
  type GuildMember,
  type GuildSearchMessagesOptions,
  MessageSearchSortMode,
  PermissionFlagsBits,
} from 'discord.js';
import type { ClientTool } from '../api/elevenlabs/agent.js';

const DEFAULT_RESULT_LIMIT = 5;
const MAX_RESULT_LIMIT = 10;
const MAX_CONTENT_LENGTH = 500;

// Private threads are left out: channel permissions do not tell who may read them.
const SEARCHABLE_CHANNEL_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildForum,
  ChannelType.PublicThread,
  ChannelType.AnnouncementThread,
]);

/**
 * Creates the `search_discord_messages` client tool. Its parameters are
 * declared in `src/config/elevenlabs/discord-agent.json`.
 *
 * The search runs with the bot's permissions, so named channels and
 * server-wide results are limited to what `member` can read.
 *
 * @param member - The member who started the voice session.
 * @param channelId - The channel searched by default.
 */
export function createSearchDiscordMessagesTool(
  member: GuildMember,
  channelId: string
): ClientTool {
  const { guild } = member;

  const canRead = (channel: GuildBasedChannel | undefined): boolean =>
    !!channel &&
    SEARCHABLE_CHANNEL_TYPES.has(channel.type) &&
    !!channel
      .permissionsFor(member)
      ?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);

  return async params => {
    const query = typeof params.query === 'string' ? params.query.trim() : '';
    const channelName = typeof params.channelName === 'string' ? params.channelName.trim() : '';
    const allChannels = params.allChannels === true;
    const mode = typeof params.mode === 'string' ? params.mode : query ? 'search' : 'latest';
    const limit =
      typeof params.limit === 'number' ? Math.trunc(params.limit) : DEFAULT_RESULT_LIMIT;

    const options: GuildSearchMessagesOptions = {
      limit: Math.max(1, Math.min(MAX_RESULT_LIMIT, limit)),
      cache: false,
      // Fail instead of keeping the conversation waiting. The agent gets the error.
      retryIfIndexNotYetAvailable: false,
    };
    if (query) options.content = query;
    if (mode === 'first' || mode === 'latest') {
      options.sortBy = MessageSearchSortMode.Timestamp;
      options.sortOrder = mode === 'first' ? 'asc' : 'desc';
    }

    // Without a channel the search covers the whole server.
    let searchChannelId: string | undefined;
    if (channelName) {
      const name = normalizeChannelName(channelName);
      searchChannelId = guild.channels.cache.find(
        channel => normalizeChannelName(channel.name) === name && canRead(channel)
      )?.id;
      if (!searchChannelId) throw new Error(`Could not find Discord channel '${channelName}'.`);
    } else if (!allChannels) {
      searchChannelId = channelId;
    }
    if (searchChannelId) options.channelIds = [searchChannelId];

    const result = await guild.searchMessages(options);
    const messages = [...result.messages.values()].filter(
      message => searchChannelId || canRead(guild.channels.cache.get(message.channelId))
    );

    return JSON.stringify({
      // The server-wide total would count messages the member cannot read.
      totalResults: searchChannelId ? result.totalResults : messages.length,
      results: messages.map(message => ({
        author: message.author.displayName,
        timestamp: message.createdAt.toISOString(),
        content: (message.content.trim() || '[content unavailable]').slice(0, MAX_CONTENT_LENGTH),
        url: message.url,
      })),
    });
  };
}

function normalizeChannelName(channelName: string): string {
  return channelName.trim().replace(/^#/, '').toLowerCase();
}
