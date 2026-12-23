import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { VoiceConnectionStatus } from '@discordjs/voice';
import { Events } from 'discord.js';
import { watchTextChat } from '../dist/api/discord/textChat.js';

function createChat() {
  const client = new EventEmitter();
  const connection = new EventEmitter();
  const messages = [];
  watchTextChat({ id: 'voice-1', client }, connection, (name, text) =>
    messages.push({ name, text })
  );

  const send = ({
    channelId = 'voice-1',
    content,
    bot = false,
    member = { displayName: 'Marco' },
  }) =>
    client.emit(Events.MessageCreate, {
      channelId,
      content,
      member,
      author: { bot, displayName: 'marco_user' },
    });
  return { client, connection, messages, send };
}

test('watchTextChat passes on messages typed in the voice channel chat', () => {
  const { messages, send } = createChat();

  send({ content: '  Samantha, wie spät ist es?  ' });
  send({ content: 'hi', member: null });

  assert.deepEqual(messages, [
    { name: 'Marco', text: 'Samantha, wie spät ist es?' },
    { name: 'marco_user', text: 'hi' },
  ]);
});

test('watchTextChat ignores other channels, bots and messages without text', () => {
  const { messages, send } = createChat();

  send({ channelId: 'general', content: 'hi' });
  send({ content: 'Voice Channel Left', bot: true });
  send({ content: '   ' });

  assert.deepEqual(messages, []);
});

test('watchTextChat stops when the connection is destroyed', () => {
  const { client, connection } = createChat();

  connection.emit(VoiceConnectionStatus.Destroyed);

  assert.equal(client.listenerCount(Events.MessageCreate), 0);
});
