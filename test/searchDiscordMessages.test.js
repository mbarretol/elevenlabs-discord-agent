import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, Client, SnowflakeUtil } from 'discord.js';
import { createSearchDiscordMessagesTool } from '../dist/tools/searchDiscordMessages.js';

const SENT_AT = '2026-06-03T10:15:00.000Z';

function channel(id, name, { readable = true, type = ChannelType.GuildText } = {}) {
  return { id, name, type, readable };
}

let increment = 0n;
function message(channelId, content) {
  const id = SnowflakeUtil.generate({ timestamp: Date.parse(SENT_AT), increment: increment++ });
  return {
    id: String(id),
    channel_id: channelId,
    author: { id: 'user-1', username: 'marco', global_name: 'Marco' },
    timestamp: SENT_AT,
    content,
  };
}

/** Uses a real discord.js guild, and only fakes Discord's answer to the request. */
function createTool({ channels = [], messages = [], response } = {}) {
  const client = new Client({ intents: [] });
  const guild = client.guilds._add({ id: 'guild-1' });
  for (const { readable, ...data } of [channel('current-channel', 'current'), ...channels]) {
    const added = client.channels._add({ ...data, guild_id: guild.id }, guild);
    added.permissionsFor = () => ({ has: () => readable });
  }

  const requests = [];
  client.rest.get = async (route, { query }) => {
    requests.push({ route, query: Object.fromEntries(query) });
    return response ?? { total_results: 42, messages: messages.map(message => [message]) };
  };

  const tool = createSearchDiscordMessagesTool({ guild }, 'current-channel');
  return { requests, search: async parameters => JSON.parse(await tool(parameters)) };
}

test('search covers the current channel by default and formats the results', async () => {
  const found = message('current-channel', ' deploy went through ');
  const { requests, search } = createTool({ messages: [found] });

  const result = await search({ query: ' deploy ', limit: 2 });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].route, '/guilds/guild-1/messages/search');
  assert.deepEqual(requests[0].query, {
    limit: '2',
    content: 'deploy',
    channel_id: 'current-channel',
  });
  assert.deepEqual(result, {
    totalResults: 42,
    results: [
      {
        author: 'Marco',
        timestamp: SENT_AT,
        content: 'deploy went through',
        url: `https://discord.com/channels/guild-1/current-channel/${found.id}`,
      },
    ],
  });
});

test('search clamps the limit and marks messages without readable content', async () => {
  const { requests, search } = createTool({
    messages: [message('current-channel', '')],
  });

  const result = await search({ query: 'deploy', limit: 50 });

  assert.equal(requests[0].query.limit, '10');
  assert.equal(result.results[0].content, '[content unavailable]');
});

test('search returns the latest messages when there is no query', async () => {
  const { requests, search } = createTool();

  await search({});

  assert.deepEqual(requests[0].query, {
    limit: '5',
    sort_by: 'timestamp',
    sort_order: 'desc',
    channel_id: 'current-channel',
  });
});

test('search resolves a channel by name and supports first-message mode', async () => {
  const { requests, search } = createTool({ channels: [channel('test-channel', 'test')] });

  await search({ channelName: '#Test', mode: 'first', limit: 1 });

  assert.deepEqual(requests[0].query, {
    limit: '1',
    sort_by: 'timestamp',
    sort_order: 'asc',
    channel_id: 'test-channel',
  });
});

test('search does not resolve channels the member cannot read', async () => {
  const { requests, search } = createTool({
    channels: [
      channel('mod-channel', 'mods', { readable: false }),
      channel('thread-1', 'secret', { type: ChannelType.PrivateThread }),
      channel('category-1', 'archive', { type: ChannelType.GuildCategory }),
    ],
  });

  for (const channelName of ['mods', 'secret', 'archive', 'nowhere']) {
    await assert.rejects(search({ channelName }), {
      message: `Could not find Discord channel '${channelName}'.`,
    });
  }
  assert.equal(requests.length, 0);
});

test('server-wide search drops messages from channels the member cannot read', async () => {
  const { requests, search } = createTool({
    channels: [channel('general', 'general'), channel('mod-channel', 'mods', { readable: false })],
    messages: [
      message('general', 'public'),
      message('mod-channel', 'hidden'),
      message('uncached-channel', 'unknown'),
    ],
  });

  const result = await search({ query: 'anything', allChannels: true });

  assert.equal('channel_id' in requests[0].query, false);
  assert.equal(result.totalResults, 1);
  assert.deepEqual(
    result.results.map(message => message.content),
    ['public']
  );
});

test('search fails while Discord is still indexing the server', async () => {
  const { requests, search } = createTool({
    response: { message: 'Index not yet available', code: 110000, retry_after: 2 },
  });

  await assert.rejects(search({ query: 'deploy' }), { code: 'SearchIndexNotYetAvailable' });
  assert.equal(requests.length, 1);
});
