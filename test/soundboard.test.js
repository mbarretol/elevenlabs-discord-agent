import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, Client } from 'discord.js';
import { createSoundboardTools } from '../dist/tools/soundboard.js';

function sound(id, name, available = true) {
  return { sound_id: id, name, available, guild_id: id.startsWith('g') ? 'guild-1' : undefined };
}

/** Uses a real discord.js guild and channel, and only fakes Discord's answers. */
function createTools({
  guildSounds = [],
  defaultSounds = [],
  canUseSoundboard = true,
  type = ChannelType.GuildVoice,
} = {}) {
  const client = new Client({ intents: [] });
  const guild = client.guilds._add({ id: 'guild-1' });
  const voiceChannel = client.channels._add({ id: 'voice-1', type, guild_id: guild.id }, guild);
  voiceChannel.permissionsFor = () => ({ has: () => canUseSoundboard });
  const member = { displayName: 'Marco', guild, client };

  const played = [];
  const routes = {
    '/guilds/guild-1/soundboard-sounds': { items: guildSounds },
    '/soundboard-default-sounds': defaultSounds,
  };
  client.rest.get = async route => routes[route];
  client.rest.post = async (route, { body }) => {
    assert.equal(route, '/channels/voice-1/send-soundboard-sound');
    played.push(body);
  };

  const tools = createSoundboardTools(member, voiceChannel);
  return {
    played,
    list: async () => JSON.parse(await tools.list_soundboard_sounds({})),
    play: async parameters => JSON.parse(await tools.play_soundboard_sound(parameters)),
  };
}

test('soundboard lists the available server and default sounds', async () => {
  const { list } = createTools({
    guildSounds: [sound('g1', 'bruh'), sound('g2', 'locked', false)],
    defaultSounds: [sound('3', 'airhorn')],
  });

  assert.deepEqual(await list(), {
    sounds: [
      { id: 'g1', name: 'bruh' },
      { id: '3', name: 'airhorn' },
    ],
  });
});

test('soundboard plays a sound by ID or name', async () => {
  const { played, play } = createTools({
    guildSounds: [sound('g1', 'Bruh')],
    defaultSounds: [sound('2', 'airhorn')],
  });

  assert.deepEqual(await play({ sound: 'g1' }), { played: true, id: 'g1', name: 'Bruh' });
  assert.deepEqual(await play({ sound: ' AIRHORN ' }), { played: true, id: '2', name: 'airhorn' });
  assert.deepEqual(played, [
    { sound_id: 'g1', source_guild_id: 'guild-1' },
    { sound_id: '2', source_guild_id: undefined },
  ]);
});

test('soundboard prefers exact names, then server sounds, then partial matches', async () => {
  const { played, play } = createTools({
    guildSounds: [sound('g1', 'sad trombone'), sound('g2', 'horn')],
    defaultSounds: [sound('3', 'airhorn'), sound('4', 'trombone')],
  });

  await play({ sound: 'horn' });
  await play({ sound: 'trombone' });
  await play({ sound: 'trom' });

  assert.deepEqual(
    played.map(sound => sound.sound_id),
    ['g2', '4', 'g1']
  );
});

test('soundboard rejects missing and unknown sounds', async () => {
  const { played, play } = createTools({ defaultSounds: [sound('1', 'airhorn')] });

  await assert.rejects(play({}), /No sound given/);
  await assert.rejects(play({ sound: 'drumroll' }), /No available soundboard sound 'drumroll'/);
  assert.deepEqual(played, []);
});

test('soundboard requires the member to be allowed to use it', async () => {
  const { play } = createTools({ defaultSounds: [sound('1', 'airhorn')], canUseSoundboard: false });

  await assert.rejects(play({ sound: 'airhorn' }), /Marco is not allowed to use the soundboard/);
});

test('soundboard does not play in stage channels', async () => {
  const { play } = createTools({ type: ChannelType.GuildStageVoice });

  await assert.rejects(play({ sound: 'airhorn' }), /not stage channels/);
});
