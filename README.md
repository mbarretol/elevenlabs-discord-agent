# ElevenLabs Discord Agent

A Discord bot you can talk to. It joins your voice channel, listens to everyone in the call and answers out loud in real time.

Built with TypeScript, [discord.js](https://discord.js.org) and [ElevenLabs Agents](https://elevenlabs.io/docs/eleven-agents/overview).

## Features

- **Real-time conversation**: You can interrupt the bot at any time, just like a person.
- **Group calls**: It knows who is speaking and stays silent when people talk to each other.
- **Text chat**: Type in the voice channel's chat and it answers out loud.
- **Message search**: Ask what someone wrote and it searches your Discord messages.
- **Soundboard**: Ask for a sound and it plays one in the call.
- **Leaves on its own**: It hangs up when you ask it to, when everyone has left or after 5 minutes of silence.

## How It Works

![Audio flows from Discord through the bot to the ElevenLabs agent and back](docs/architecture.svg)

1. `/talk` brings the bot into your voice channel and connects it to an ElevenLabs agent over a WebSocket.
2. The bot decodes the audio from Discord and streams it to the agent.
3. The agent decides when you have finished speaking and sends its answer back as audio.
4. The bot plays the answer in the call. If you interrupt, it stops right away.
5. When the agent needs a message search or a sound, it asks the bot to run that tool.

## Setup

You need Node.js 22.12 or newer, a Discord account and an [ElevenLabs API key](https://elevenlabs.io/app/settings/api-keys).

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
   - On the **Bot** page, turn on **Message Content Intent** and copy the token.
   - On the **OAuth2** page, copy the client ID.

2. Install the project and run the setup. It asks for your keys, creates the ElevenLabs agent and prints an invite link.

   ```bash
   git clone https://github.com/mbarretol/elevenlabs-discord-agent
   cd elevenlabs-discord-agent
   npm install
   npm run setup
   ```

3. Open the invite link and add the bot to your server.

4. Register the slash commands and start the bot.

   ```bash
   npm run deploy
   npm start
   ```

Join a voice channel and type `/talk`. Use `/leave` to end the call.

## Customize the Agent

The agent's prompt, voice and settings are in [`discord-agent.json`](src/config/elevenlabs/discord-agent.json). Run `npm run update-agent` to apply your changes.

## Tests

```bash
npm test
```

## License

[MIT](LICENSE)
