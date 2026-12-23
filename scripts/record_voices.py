"""Record the game's spoken lines with the Kokoro voice model, on this machine.

    python scripts/record_voices.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin> [part/parts]

Needs `pip install kokoro-onnx` and ffmpeg. The cast is in src/data/content/voices.json. A line is recorded once and kept under a
name made from who says it and what is said, so after dialogue is changed only the new lines are done.
`--list` writes src/data/content/spoken.json, which tells the game what there is, and names recordings nobody says any more.
"""
import json
import os
import random
import re
import subprocess
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CONTENT, OUT = os.path.join(ROOT, 'src/data/content'), os.path.join(ROOT, 'public/assets/voice')
RATE = 24000
load = lambda name: json.load(open(os.path.join(CONTENT, name), encoding='utf8'))


def key(who, text):
    """FNV-1a over UTF-16 units: the same sum as `keyOf` in src/audio/speech.ts."""
    h = 0x811C9DC5
    raw = f'{who}|{text}'.encode('utf-16-le')
    for i in range(0, len(raw), 2):
        h = ((h ^ (raw[i] | raw[i + 1] << 8)) * 0x01000193) & 0xFFFFFFFF
    return f'{h:08x}'


def script():
    """Everything to be said: (who, text, how)."""
    data = load('voices.json')
    cast, greetings, looks = data['recorded'], data['greetings'], load('worlds/country.json')['looks']
    lines = [('narrator', shot['text'], cast['narrator']) for tale in load('tales.json') for shot in tale['shots']]
    for person in load('npcs.json'):
        who, tree = person['id'], person['dialogueTree']
        if who in cast:
            lines += [(who, node['text'], cast[who]) for node in tree.values()]
        elif person['regionId'] in greetings['accents'] and who in looks and 'start' in tree:
            pick = random.Random(who)
            one, two = pick.sample(greetings['woman' if looks[who]['body'] == 'woman' else 'man'], 2)
            share = pick.uniform(0.45, 0.75)
            lines.append((who, tree['start']['text'], {'blend': {one: share, two: 1 - share}, 'accent': greetings['accents'][person['regionId']], 'pace': pick.uniform(0.88, 1.04), 'tone': pick.uniform(-1.5, 1.0)}))
    # Rivals and those who walk with you also speak outside of any conversation.
    lines += [(rival['id'], text, cast[rival['id']]) for rival in load('rivals.json')['rivals'] for text in [*rival['lines'].values(), *rival['marks'].values()]]
    lines += [(who, text, cast[who]) for who, ally in load('worlds/country.json')['allies'].items() for text in [ally['arrive'], ally['part'], *ally['barks']]]
    return list({key(who, text): (who, text, how) for who, text, how in lines}.items())


def record(model, name, who, text, how):
    import numpy as np
    pick = random.Random(name)
    style = sum(model.get_voice_style(voice) * share for voice, share in how['blend'].items())
    said = text.replace('Serjeant', 'Sergeant').replace('’', "'").replace('“', '"').replace('”', '"')
    pieces = []
    # Sentence by sentence, so that pace and pause can differ, as they do when somebody is thinking.
    sentences = [part.strip() for part in re.findall(r'[^.!?]+(?:[.!?]+["\']*|$)', said) if re.search(r'\w', part)]
    for i, sentence in enumerate(sentences):
        words = len(sentence.split())
        pace = how['pace'] * pick.uniform(0.96, 1.04) * (0.93 if words < 4 else 1.03 if words > 16 else 1)
        sound, _ = model.create(sentence, voice=style, speed=pace, lang=how['accent'])
        loud = np.where(np.abs(sound) > 0.008)[0]
        if len(loud):
            sound = sound[max(0, loud[0] - 480):loud[-1] + 1900]
        fade = min(len(sound), 240)
        sound[:fade] *= np.linspace(0, 1, fade)
        sound[-fade:] *= np.linspace(1, 0, fade)
        pieces.append(sound)
        if i + 1 < len(sentences):
            pieces.append(np.zeros(int(RATE * pick.uniform(0.20, 0.36) * (1.35 if words < 4 or sentence.endswith('?') else 1) / how['pace'])))
    raw = np.concatenate(pieces).astype('<f4').tobytes()
    # Tone moves pitch and size of voice together, by semitones. Then a little warmth, and an even loudness.
    shift = 2 ** (how.get('tone', 0) / 12)
    chain = f'asetrate={RATE * shift:.0f},aresample=48000,atempo={1 / shift:.4f},highpass=f=70,equalizer=f=220:t=q:w=1:g=1.5,equalizer=f=6500:t=q:w=1.2:g=-2,acompressor=threshold=-20dB:ratio=2.2:attack=8:release=140,loudnorm=I=-18:TP=-2:LRA=9'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', chain, '-ar', '48000', '-c:a', 'libopus', '-b:a', '24k', '-application', 'voip', '-f', 'ogg', os.path.join(OUT, name + '.part')], input=raw, check=True)
    os.replace(os.path.join(OUT, name + '.part'), os.path.join(OUT, name + '.ogg'))  # so that stopping halfway leaves no half a line


def seconds(path):
    """The last page of an Ogg file says how many samples came before it."""
    data = open(path, 'rb').read()
    return int.from_bytes(data[data.rindex(b'OggS') + 6:][:8], 'little') / 48000


if __name__ == '__main__':
    lines = script()
    os.makedirs(OUT, exist_ok=True)
    if '--list' in sys.argv:
        there = {name: round(seconds(os.path.join(OUT, name + '.ogg')), 2) for name, _ in lines if os.path.exists(os.path.join(OUT, name + '.ogg'))}
        with open(os.path.join(CONTENT, 'spoken.json'), 'w', encoding='utf8', newline='\n') as handle:
            handle.write(json.dumps(dict(sorted(there.items())), indent=0) + '\n')
        spare = sorted({f[:-4] for f in os.listdir(OUT) if f.endswith('.ogg')} - {name for name, _ in lines})
        print(f'{len(there)} of {len(lines)} lines, {sum(there.values()) / 60:.1f} minutes. No longer said: {spare}')
        sys.exit()
    from kokoro_onnx import Kokoro
    model = Kokoro(os.path.join(sys.argv[1], 'kokoro-v1.0.onnx'), os.path.join(sys.argv[1], 'voices-v1.0.bin'))
    part, parts = map(int, (sys.argv[2] if len(sys.argv) > 2 else '0/1').split('/'))
    for name, (who, text, how) in lines[part::parts]:
        if not os.path.exists(os.path.join(OUT, name + '.ogg')):
            record(model, name, who, text, how)
            print(name, who, flush=True)
