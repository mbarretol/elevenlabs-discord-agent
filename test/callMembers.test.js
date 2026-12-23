import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { VoiceConnectionStatus } from '@discordjs/voice';
import { Events } from 'discord.js';
import { watchCallMembers } from '../dist/api/discord/callMembers.js';

const member = (id, displayName, bot = false) => ({ id, displayName, user: { bot } });
const state = (channelId, owner) => ({ channelId, member: owner });

function createCall(initialMembers) {
  const client = new EventEmitter();
  const connection = new EventEmitter();
  const channel = { id: 'voice-1', client, members: [...initialMembers] };
  const agent = {
    updates: [],
    sendContextualUpdate(text) {
      this.updates.push(text);
    },
  };
  let aloneCalls = 0;
  watchCallMembers(channel, connection, agent, () => aloneCalls++);

  // Discord updates the voice states before it emits the event.
  const move = (who, from, to) => {
    if (to === channel.id) channel.members.push(who);
    if (from === channel.id) channel.members = channel.members.filter(({ id }) => id !== who.id);
    client.emit(Events.VoiceStateUpdate, state(from, who), state(to, who));
  };
  return { client, connection, agent, move, aloneCalls: () => aloneCalls };
}

const bot = member('bot', 'Samantha', true);
const marco = member('marco', 'Marco');
const ana = member('ana', 'Ana');

test('watchCallMembers tells the agent who joins and leaves the call', () => {
  const { agent, move, aloneCalls } = createCall([bot, marco]);

  move(ana, null, 'voice-1');
  move(ana, 'voice-1', 'voice-2');
  // Updates in other channels and within the call are ignored.
  move(member('lea', 'Lea'), null, 'voice-2');
  move(marco, 'voice-1', 'voice-1');

  assert.deepEqual(agent.updates, ['Ana joined the call.', 'Ana left the call.']);
  assert.equal(aloneCalls(), 0);
});

test('watchCallMembers reports when only bots are left in the call', () => {
  const otherBot = member('music', 'Music Bot', true);
  const { move, aloneCalls } = createCall([bot, otherBot, marco, ana]);

  move(marco, 'voice-1', null);
  assert.equal(aloneCalls(), 0);
  move(ana, 'voice-1', null);
  assert.equal(aloneCalls(), 1);
});

test('watchCallMembers ignores bots and stops when the connection is destroyed', () => {
  const { client, connection, agent, move } = createCall([bot, marco]);

  move(member('music', 'Music Bot', true), null, 'voice-1');
  assert.deepEqual(agent.updates, []);

  connection.emit(VoiceConnectionStatus.Destroyed);
  assert.equal(client.listenerCount(Events.VoiceStateUpdate), 0);
});
