# TTS providers

`tts.mjs` writes one audio file per scene plus `audio/audio.json` with measured durations. It never prints API keys.

## silent (default)

Generates a WAV file filled with silence. Duration is estimated at ~2.6 words/second with a 1.2s minimum. Use this to validate pacing and rendering without credentials.

```sh
node scripts/tts.mjs --story storyboard.json --out-dir audio --provider silent
```

## OpenAI

Requires `OPENAI_API_KEY`. Defaults: `gpt-4o-mini-tts`, voice `alloy`, MP3 output.

```sh
OPENAI_API_KEY=... node scripts/tts.mjs --story storyboard.json --provider openai --voice alloy
```

## ElevenLabs

Requires `ELEVENLABS_API_KEY` (or `XI_API_KEY`) and a voice ID. Defaults to `eleven_multilingual_v2`, which handles Indonesian and English. Voice settings default to lower stability and slight style exaggeration so narration sounds less flat: `--stability 0.35 --similarity 0.85 --style 0.15 --speed 0.95`.

```sh
ELEVENLABS_API_KEY=... node scripts/tts.mjs --story storyboard.json --provider elevenlabs --voice <voice-id> --model eleven_multilingual_v2
```

## Edge TTS (native Indonesian)

Uses `edge-tts` from Python. It has native Indonesian neural voices, which usually sound more natural for Indonesian narration than forcing an English voice to read Indonesian text. Install once with `python3 -m pip install --user edge-tts` (or use `--target` and set `PYTHONPATH`), then:

```sh
node scripts/tts.mjs --story storyboard.json --provider edge --voice id-ID-GadisNeural
```

Other voice: `id-ID-ArdiNeural` (male). Override the Python executable with `EDGE_TTS_PYTHON` if needed. Output is MP3.

## Local command

Provide a command template. Placeholders: `{text}`, `{text_file}`, `{out}`, `{lang}`, `{voice}`.

- Preferred (no shell): JSON array form, e.g. `--local-command '["python3","my_tts.py","--text-file","{text_file}","--out","{out}","--lang","{lang}"]'`. Placeholders are replaced as arguments.
- Shell form (legacy): shell command string. `{text}`, `{text_file}`, `{out}`, `{lang}`, and `{voice}` are shell-quoted.

```sh
node scripts/tts.mjs --story storyboard.json --provider local \
  --local-command 'python3 my_tts.py --text {text} --out {out} --lang {lang}'
```

`{text_file}` points to a temporary UTF-8 narration file (recommended for long text). Only use commands you trust. Durations are read with `ffprobe` when available, then from the WAV header, then estimated from text.

## Partial regeneration

```sh
node scripts/tts.mjs --timeline timeline.json --scene scene-03 --provider openai
node scripts/sync.mjs --recording captures/recording.json --audio audio/audio.json --timeline timeline.json --out timeline.json
node scripts/render.mjs --timeline timeline.json --out out/tutorial.mp4
```

Keep `.env` and `.auth/` in `.gitignore`. Use a demo account for tutorials so SSO cookies do not expose personal data.
