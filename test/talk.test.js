import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { getVoiceConnection, VoiceConnectionStatus } from '@discordjs/voice';
import { Collection } from 'discord.js';
import { Agent } from '../dist/api/elevenlabs/agent.js';
import { execute } from '../dist/commands/talk.js';

function setup(t) {
  const client = Object.assign(new EventEmitter(), { user: { id: 'bot' } });
  const guild = {
    id: 'guild',
    name: 'Test',
    client,
    voiceAdapterCreator: () => ({ sendPayload: () => true, destroy() {} }),
  };
  const channel = { guild, client, id: 'voice', name: 'Voice', members: new Collection() };
  const member = { guild, client, id: 'user', displayName: 'Ana', voice: { channel } };
  channel.members.set(member.id, member);
  const edits = [];
  const replies = [];
  const interaction = {
    client,
    guildId: guild.id,
    member,
    inCachedGuild: () => true,
    deferReply: async () => {},
    editReply: async response => edits.push(response.embeds[0].data.title),
    reply: async response => replies.push(response),
  };
  const connect = t.mock.method(Agent.prototype, 'connect', async () => {});
  const connection = () => getVoiceConnection(guild.id);
  process.env.AGENT_ID = 'test';
  t.after(() => connection()?.destroy());
  return { interaction, edits, replies, connect, connection };
}

test('/talk starts one session for concurrent commands and waits for Discord voice', async t => {
  const { interaction, edits, replies, connect, connection } = setup(t);
  const first = execute(interaction);
  const second = execute({ ...interaction });
  await setImmediate();

  assert.equal(connect.mock.callCount(), 1);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].flags, 64);
  assert.deepEqual(edits, []);

  const voice = connection();
  voice.state = { ...voice.state, status: VoiceConnectionStatus.Ready };
  await Promise.all([first, second]);
  assert.deepEqual(edits, ['Connected']);
});

test('/talk releases the guild if deferring fails and cancels a destroyed join', async t => {
  const { interaction, edits, connection } = setup(t);
  await assert.rejects(
    execute({
      ...interaction,
      deferReply: async () => {
        throw new Error('expired');
      },
    }),
    /expired/
  );

  const retry = execute(interaction);
  await setImmediate();
  connection().destroy();
  await retry;
  assert.deepEqual(edits, ['Voice Session Failed']);
  assert.equal(connection(), undefined);
});

test('/talk cleans up when Discord voice never becomes ready', async t => {
  const { interaction, edits, connection } = setup(t);
  const timeout = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
  const pending = execute(interaction);
  await setImmediate();
  assert.ok(connection());
  timeout.abort();
  await pending;

  assert.deepEqual(edits, ['Voice Session Failed']);
  assert.equal(connection(), undefined);
});
