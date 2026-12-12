#!/usr/bin/env python3
"""Build the recorded cues from local source recordings; see public/sounds/README.md."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np

RATE = 44_100
ROOT = Path(__file__).resolve().parents[1]
EVENTS = ('move', 'capture', 'check', 'promote', 'explosion', 'win', 'draw')
VOLUMES = (.50, .60, .55, .55, .70, .70, .45)
CHESS_SHA256 = 'c3936b6fbba9727301696e3a9b16ab4a60a2353f5df1f463959a134bfed53c75'


def decode(path, lowcut=None):
    fx = ['-af', f'highpass=f={lowcut}'] if lowcut else []
    pcm = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), *fx,
                                   '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'])
    return np.frombuffer(pcm, dtype='<f4')


def encode(samples, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE),
                    '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', str(path)],
                   input=samples.astype('<f4').tobytes(), check=True)


def peak_at(y, peak):
    return y * (peak / np.max(np.abs(y)))


def edit(source, start, length, attack, fade, peak):
    y = source[round(start*RATE):round((start+length)*RATE)].copy()
    a, f = int(attack*RATE), int(fade*RATE)
    y[:a] *= np.linspace(0, 1, a)
    y[-f:] *= np.linspace(1, 0, f)
    return peak_at(y, peak)


def chess_tap(source, start, end, peak):
    # Keep the exact cuts approved from the preview.
    y = source[round(start*RATE):round(end*RATE)].copy()
    y[:132] *= np.linspace(0, 1, 132)
    y[-660:] *= np.linspace(1, 0, 660)
    y *= peak / max(abs(y))
    return y


def mix(peak, *layers):
    y = np.zeros(max(round(at*RATE)+len(clip) for at, clip, _ in layers), dtype=np.float32)
    for at, clip, gain in layers:
        i = round(at*RATE)
        y[i:i+len(clip)] += clip * gain
    return peak_at(y, peak)


def render(source_dir, out, preview):
    meta = json.loads((ROOT / 'scripts' / 'sound-sources.json').read_text())
    chess_path = source_dir / 'chess-original.mp3'
    if hashlib.sha256(chess_path.read_bytes()).hexdigest() != CHESS_SHA256:
        raise ValueError('Unexpected chess recording bytes')
    chess = decode(chess_path, 55)
    move = chess_tap(chess, 30.121, 30.254, .60)
    capture = chess_tap(chess, 24.401, 24.559, .80)
    data = {}
    for name, expected in meta['blobs'].items():
        if name == 'license':
            continue
        path = source_dir / f'{name}.wav'
        raw = path.read_bytes()
        blob = hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\x00'+raw).hexdigest()
        if blob != expected:
            raise ValueError(f'Unexpected VSCO sample bytes: {name}')
        data[name] = decode(path, 25 if name.startswith('boom') else 75)

    def note(name, length=.25, peak=.58):
        return edit(data[name], 0, length, .001, min(.09, length*.32), peak)

    # Unpitched foley only: wood and drum, without chimes or tuned notes.
    cues = (
        move,
        capture,
        mix(.44, (0, move, .75), (.075, move, .89)),
        mix(.52, (0, note('clave', .14), .73), (.085, note('clave2', .17), .87)),
        mix(.73, (0, note('boom', .39), 1.), (.012, capture, .35)),
        mix(.59, (0, note('clave', .12), .78), (.085, note('clave', .12), .72),
            (.186, note('clave2', .17), .9), (.187, note('boom', .32), .49)),
        mix(.48, (0, move, .72), (.142, note('boom', .30), .58)),
    )
    demo = []
    for event, clip, gain in zip(EVENTS, cues, VOLUMES, strict=True):
        path = out / 'default' / f'{event}.mp3'
        encode(clip, path)
        if preview:
            demo.extend((decode(path)*gain, np.zeros(int(.29*RATE))))
    if preview:
        encode(np.concatenate(demo), preview)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source_dir', type=Path)
    parser.add_argument('--out', type=Path, default=ROOT/'public'/'sounds')
    parser.add_argument('--preview', type=Path)
    args = parser.parse_args()
    render(args.source_dir, args.out, args.preview)


if __name__ == '__main__':
    main()
