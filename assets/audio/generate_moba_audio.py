#!/usr/bin/env python3
"""Generate the original MOBA alpha audio pack. Requires numpy, scipy and ffmpeg."""
import json
import subprocess
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
OUT = Path(__file__).resolve().parent
PEAK = 10 ** (-1.2 / 20)
rng = np.random.default_rng(132)


def tt(d):
    return np.arange(round(d * SR), dtype=np.float64) / SR


def filt(x, kind, freq, order=2):
    sos = signal.butter(order, freq, btype=kind, fs=SR, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def noise(d, kind=None, freq=None):
    x = rng.standard_normal(round(d * SR))
    if kind:
        x = filt(x, kind, freq)
    return x / (np.max(np.abs(x)) + 1e-9)


def curve(f0, f1, d):
    t = tt(d)
    return f0 * (f1 / f0) ** (t / d)


def osc(f, d, kind="sine"):
    t = tt(d)
    freq = np.broadcast_to(np.asarray(f, dtype=float), t.shape)
    phase = np.cumsum(freq) / SR
    if kind == "sine":
        return np.sin(2 * np.pi * phase)
    if kind == "triangle":
        return 2 / np.pi * np.arcsin(np.sin(2 * np.pi * phase))
    # Band-limited additive saw/square keeps harsh aliasing down.
    out = np.zeros_like(t)
    maxf = float(np.max(freq))
    for h in range(1, 13):
        if h * maxf >= SR * 0.45:
            break
        if kind == "square":
            if h % 2:
                out += np.sin(2 * np.pi * h * phase) / h
        else:
            out += np.sin(2 * np.pi * h * phase) / h
    return out * 0.65


def env(d, attack=0.003, decay=5.0, release=0.025):
    t = tt(d)
    e = np.minimum(1, t / max(attack, 1 / SR)) * np.exp(-decay * t / d)
    e *= np.clip((d - t) / release, 0, 1)
    return e


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


class Mix:
    def __init__(self, d, stereo=False, loop=False):
        self.d = d
        self.n = round(d * SR)
        self.loop = loop
        self.x = np.zeros((self.n, 2)) if stereo else np.zeros(self.n)

    def add(self, y, at=0.0, gain=1.0, pan=0.0):
        start = round(at * SR)
        if self.x.ndim == 2:
            a = (pan + 1) * np.pi / 4
            y = np.column_stack((y * np.cos(a), y * np.sin(a)))
        y = y * gain
        if self.loop:
            idx = (np.arange(len(y)) + start) % self.n
            np.add.at(self.x, idx, y)
        elif start < self.n:
            end = min(self.n, start + len(y))
            self.x[start:end] += y[: end - start]


def echo(x, taps=((0.09, 0.25), (0.17, 0.16), (0.29, 0.09))):
    y = x.copy()
    for delay, gain in taps:
        k = round(delay * SR)
        if k < len(x):
            y[k:] += x[:-k] * gain
    return y


def tone(m, at, d, f0, f1=None, gain=1.0, kind="sine", attack=0.003, decay=5, pan=0.0):
    f = f0 if f1 is None else curve(f0, f1, d)
    m.add(osc(f, d, kind) * env(d, attack, decay), at, gain, pan)


def hiss(m, at, d, kind="bandpass", freq=(300, 4000), gain=1.0, attack=0.002, decay=5, pan=0.0):
    m.add(noise(d, kind, freq) * env(d, attack, decay), at, gain, pan)


def brass(f, d):
    t = tt(d)
    vib = 1 + 0.003 * np.sin(2 * np.pi * 5.2 * t)
    x = osc(f * vib, d, "saw") + 0.7 * osc(f * 1.006 * vib, d, "saw") + 0.45 * osc(f * 0.995, d, "square")
    x = filt(x, "lowpass", min(4200, f * 7))
    e = np.minimum(1, t / 0.025) * (0.72 + 0.28 * np.exp(-t * 8))
    e *= np.clip((d - t) / min(0.12, d * 0.4), 0, 1)
    return x * e


def chord(m, at, d, notes, gain=0.2):
    for n in notes:
        m.add(brass(midi(n), d), at, gain / np.sqrt(len(notes)))


def make_sfx():
    s = {}

    m = Mix(0.30)
    tone(m, 0, 0.25, 190, 48, 1.0, decay=5)
    hiss(m, 0, 0.12, "bandpass", (700, 6500), 0.95, decay=7)
    tone(m, 0, 0.16, 1250, 620, 0.22, "triangle", decay=7)
    s["auto_attack_hit"] = np.tanh(m.x * 1.5)

    d = 0.34
    t = tt(d)
    m = Mix(d)
    shape = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
    low = noise(d, "bandpass", (350, 1800))
    high = noise(d, "bandpass", (1800, 7500))
    sweep = np.sin(np.pi * t / d)
    m.add((low * (1 - sweep) + high * sweep) * shape, gain=0.9)
    tone(m, 0.08, 0.22, 3200, 2100, 0.09, decay=5)
    s["weapon_swing"] = m.x

    # Q: fast rising arcane bolt.
    m = Mix(0.65)
    tone(m, 0, 0.42, 320, 1450, 0.65, "saw", attack=0.012, decay=3)
    tone(m, 0, 0.45, 640, 2200, 0.45, attack=0.01, decay=3)
    hiss(m, 0, 0.4, "bandpass", (1500, 8000), 0.35, attack=0.04, decay=4)
    tone(m, 0.12, 0.35, 1760, 1760, 0.2, decay=5)
    s["spell_cast_q"] = echo(filt(m.x, "lowpass", 7000))

    # W: shimmering protective shield.
    m = Mix(0.95)
    for i, n in enumerate([72, 76, 79, 84, 88]):
        tone(m, i * 0.045, 0.70, midi(n), gain=0.38, attack=0.025, decay=3.5)
        tone(m, i * 0.045, 0.65, midi(n) * 2.01, gain=0.10, attack=0.02, decay=5)
    tone(m, 0, 0.8, 220, 330, 0.4, "triangle", attack=0.08, decay=3)
    hiss(m, 0, 0.8, "highpass", 4000, 0.16, attack=0.15, decay=3)
    s["spell_cast_w"] = echo(m.x)

    # E: electric blink / dash zap.
    m = Mix(0.58)
    d = 0.4
    t = tt(d)
    f = curve(1800, 110, d) * (1 + 0.12 * np.sin(2 * np.pi * 38 * t))
    m.add(osc(f, d, "square") * env(d, 0.003, 3.5), gain=0.55)
    tone(m, 0, 0.35, 120, 900, 0.5, "triangle", decay=3)
    hiss(m, 0, 0.38, "bandpass", (900, 6000), 0.65, decay=4)
    hiss(m, 0.18, 0.22, "highpass", 2500, 0.35, decay=5)
    s["spell_cast_e"] = echo(filt(m.x, "lowpass", 6500))

    # R: charged ultimate release.
    m = Mix(1.65)
    tone(m, 0, 0.38, 90, 700, 0.45, "saw", attack=0.3, decay=-0.8)
    hiss(m, 0, 0.38, "bandpass", (500, 6000), 0.55, attack=0.32, decay=-0.5)
    tone(m, 0.36, 1.2, 130, 32, 1.2, decay=4)
    hiss(m, 0.36, 1.2, "lowpass", 3500, 0.8, decay=4)
    chord(m, 0.36, 1.15, [50, 57, 62, 65, 69, 74], 0.85)
    for i, n in enumerate([86, 89, 93, 98]):
        tone(m, 0.38 + i * 0.07, 0.6, midi(n), gain=0.12, decay=4)
    s["spell_cast_r"] = echo(np.tanh(m.x))

    m = Mix(0.72)
    tone(m, 0, 0.55, 1100, 65, 0.8, "saw", decay=4)
    tone(m, 0, 0.65, 150, 38, 1.1, decay=4)
    tone(m, 0, 0.30, 2300, 300, 0.3, "square", decay=5)
    hiss(m, 0, 0.4, "bandpass", (400, 5000), 0.7, decay=5)
    s["turret_shot"] = echo(np.tanh(filt(m.x, "lowpass", 5500) * 1.3))

    d = 1.85
    t = tt(d)
    contour = np.interp(t, [0, 0.18, 0.65, 1.25, d], [58, 105, 92, 72, 42])
    growl = contour * (1 + 0.055 * np.sin(2 * np.pi * 27 * t) + 0.025 * np.sin(2 * np.pi * 7 * t))
    raw = osc(growl, d, "saw") + 0.65 * osc(growl * 1.503, d, "saw")
    body = filt(raw, "bandpass", (100, 1400))
    formant = filt(raw, "bandpass", (350, 850)) + 0.6 * filt(raw, "bandpass", (1000, 1800))
    breath = noise(d, "bandpass", (250, 2400))
    rough = 0.72 + 0.28 * np.sin(2 * np.pi * 31 * t)
    e = np.interp(t, [0, 0.12, 0.35, 1.05, 1.5, d], [0, 0.8, 1, 0.8, 0.3, 0])
    roar = np.tanh((body * 1.4 + formant * 1.8 + breath * 0.55) * rough * 1.8)
    roar += 0.45 * osc(contour, d)
    s["jungle_spawn_roar"] = echo(roar * e)

    m = Mix(2.5)
    tone(m, 0, 1.8, 115, 28, 1.5, decay=4)
    hiss(m, 0, 0.18, "highpass", 800, 1.2, decay=5)
    hiss(m, 0, 2.4, "lowpass", 650, 1.5, attack=0.008, decay=3.5)
    hiss(m, 0.03, 2.3, "bandpass", (500, 3200), 0.65, attack=0.025, decay=3.8)
    for i, at in enumerate([0, 0.045, 0.11, 0.19, 0.32, 0.48]):
        d = 0.45
        t = tt(d)
        metal = sum(np.sin(2 * np.pi * f * (1 + i * 0.071) * t) / (j + 1)
                    for j, f in enumerate([317, 523, 811, 1279, 1873, 2633]))
        m.add(metal * env(d, 0.001, 6), at, 0.32 / (1 + i * 0.25))
        hiss(m, at, 0.12, "bandpass", (1200, 7000), 0.45, decay=6)
    tone(m, 0.22, 1.1, 85, 30, 0.65, decay=4)
    for _ in range(32):
        at = float(rng.uniform(0.35, 2.15))
        hiss(m, at, float(rng.uniform(0.015, 0.055)), "bandpass", (1000, 6500),
             float(rng.uniform(0.08, 0.25)) * (1 - at / 2.6), decay=5)
    s["truck_explosion"] = echo(np.tanh(m.x * 1.25))

    m = Mix(0.95)
    for i, n in enumerate([74, 78, 81, 86]):
        tone(m, i * 0.065, 0.65 - i * 0.08, midi(n), gain=0.45, kind="triangle", decay=4)
    chord(m, 0.19, 0.55, [62, 69, 74, 78], 0.65)
    hiss(m, 0, 0.35, "highpass", 5000, 0.2, decay=5)
    s["announcer_kill"] = echo(m.x)

    m = Mix(1.9)
    for at, d, notes in [
        (0, 0.22, [50, 57, 62]),
        (0.25, 0.22, [53, 60, 65]),
        (0.50, 0.25, [55, 62, 67]),
        (0.78, 0.95, [50, 57, 62, 66, 69, 74]),
    ]:
        chord(m, at, d, notes, 0.8)
        tone(m, at, 0.45, 120, 42, 0.65, decay=5)
    hiss(m, 0.78, 1.0, "highpass", 3500, 0.22, decay=4)
    s["announcer_objective"] = echo(m.x)

    m = Mix(2.4)
    for i, n in enumerate([62, 66, 69]):
        chord(m, i * 0.16, 0.20, [n, n + 12], 0.65)
    chord(m, 0.50, 0.32, [67, 71, 74, 79], 0.7)
    chord(m, 0.86, 1.35, [50, 62, 66, 69, 74, 78], 0.95)
    for i, n in enumerate([86, 90, 93, 98]):
        tone(m, 0.88 + i * 0.09, 0.8, midi(n), gain=0.15, decay=4)
    tone(m, 0.86, 0.7, 110, 40, 0.6)
    s["announcer_victory"] = echo(m.x)

    m = Mix(2.3)
    for at, d, notes in [
        (0, 0.43, [57, 60, 64]),
        (0.46, 0.43, [53, 57, 60]),
        (0.92, 1.2, [38, 50, 53, 57]),
    ]:
        chord(m, at, d, notes, 0.8)
        tone(m, at, d, midi(notes[0] - 12), gain=0.35, attack=0.02, decay=3)
    s["announcer_defeat"] = echo(filt(m.x, "lowpass", 1800))
    return s


def make_music():
    bpm = 132
    beat = 60 / bpm
    step = beat / 4
    m = Mix(32 * beat, stereo=True, loop=True)
    # D minor: Dm - Bb - F - C, repeated with a final turnaround.
    roots = [38, 34, 41, 36, 38, 34, 43, 33]
    chords = [
        [62, 65, 69], [58, 62, 65], [60, 65, 69], [60, 64, 67],
        [62, 65, 69], [58, 62, 65], [55, 58, 62], [57, 61, 64],
    ]
    kick_t = tt(0.32)
    kick = osc(curve(145, 43, 0.32), 0.32) * env(0.32, 0.001, 5)
    snare = noise(0.20, "bandpass", (900, 6500)) * env(0.20, 0.001, 6)
    snare += 0.45 * osc(curve(220, 150, 0.20), 0.20) * env(0.20, 0.001, 6)
    hat = noise(0.065, "highpass", 7000) * env(0.065, 0.001, 5)
    openhat = noise(0.18, "highpass", 6500) * env(0.18, 0.002, 5)

    melody = [
        [74, 77, 81, 79, 77, 76, 74, 72],
        [70, 74, 77, 81, 79, 77, 74, 70],
        [72, 77, 81, 84, 81, 79, 77, 76],
        [76, 79, 84, 79, 76, 74, 72, 76],
        [74, 81, 86, 84, 81, 79, 77, 81],
        [82, 81, 77, 74, 77, 79, 81, 77],
        [79, 77, 74, 70, 74, 77, 79, 77],
        [76, 73, 69, 73, 76, 79, 81, 73],
    ]
    for bar in range(8):
        base = bar * 16 * step
        ch = chords[bar]
        for j, n in enumerate(ch):
            d = 16 * step
            t = tt(d)
            pad = (osc(midi(n) * 0.997, d, "triangle") + osc(midi(n) * 1.003, d, "triangle")) * 0.5
            pad *= np.minimum(1, t / 0.12) * np.clip((d - t) / 0.15, 0, 1)
            m.add(pad, base, 0.065, pan=(j - 1) * 0.65)
        for k in range(16):
            at = base + k * step
            if k % 4 == 0:
                m.add(kick, at, 0.48)
            if k in (4, 12) or (bar in (3, 7) and k == 15):
                m.add(snare, at, 0.23 if k != 15 else 0.13)
            if k % 2 == 0:
                m.add(hat, at, 0.10 if k % 4 == 0 else 0.15, pan=0.25)
            elif bar >= 4:
                m.add(hat, at, 0.055, pan=-0.3)
            if k == 14:
                m.add(openhat, at, 0.09, pan=0.25)
            if k in (0, 2, 3, 6, 8, 10, 11, 14):
                n = roots[bar] + (12 if k in (3, 11) else 0)
                d = step * 1.65
                f = midi(n)
                bass = osc(f, d) * 0.65 + filt(osc(f, d, "saw"), "lowpass", 650) * 0.65
                m.add(bass * env(d, 0.005, 1.8, 0.025), at, 0.23)
            arp = ch[[0, 1, 2, 1][k % 4]] + (12 if k >= 8 and bar % 2 else 0)
            d = step * 1.8
            pl = filt(osc(midi(arp), d, "saw"), "lowpass", 2600) * env(d, 0.003, 4)
            m.add(pl, at, 0.075, pan=-0.4 if k % 2 == 0 else 0.4)
            if k % 2 == 0:
                n = melody[bar][k // 2]
                d = step * 1.85
                lead = (osc(midi(n), d, "triangle") * 0.7 +
                        filt(osc(midi(n), d, "square"), "lowpass", 3000) * 0.3)
                lead *= env(d, 0.008, 2.2, 0.035)
                m.add(lead, at, 0.105, pan=0.1)
                m.add(lead, at + 3 * step, 0.035, pan=-0.5)
    x = m.x
    # Gentle circular smoothing at the loop boundary avoids a discontinuity.
    # Rotate so the boundary sits in a continuous section is unnecessary:
    # blend a very short region toward a shared midpoint.
    x -= np.mean(x, axis=0)
    mid = (x[0] + x[-1]) * 0.5
    k = 44
    w = np.linspace(0, 1, k)[:, None]
    x[:k] = mid * (1 - w) + x[:k] * w
    x[-k:] = x[-k:] * (1 - w) + mid * w
    return x


# id: (default volume, cooldown seconds)
SETTINGS = {
    "auto_attack_hit": (0.48, 0.055),
    "weapon_swing": (0.36, 0.055),
    "spell_cast_q": (0.48, 0.08),
    "spell_cast_w": (0.43, 0.08),
    "spell_cast_e": (0.45, 0.08),
    "spell_cast_r": (0.62, 0.15),
    "turret_shot": (0.48, 0.10),
    "jungle_spawn_roar": (0.60, 0.6),
    "truck_explosion": (0.72, 0.18),
    "announcer_kill": (0.52, 0.25),
    "announcer_objective": (0.58, 0.6),
    "announcer_victory": (0.62, 1.0),
    "announcer_defeat": (0.62, 1.0),
    "battle_music_loop": (0.32, 0.0),
}


def write_wav(path, x):
    pcm = np.round(np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1 if x.ndim == 1 else x.shape[1])
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def decode(path):
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-acodec", "pcm_f32le", "-"
    ])
    return np.frombuffer(raw, dtype="<f4")


def export(item):
    name, x = item
    loop = name == "battle_music_loop"
    x = np.asarray(x, dtype=np.float64)
    if not loop:
        x -= np.mean(x)
        a, b = round(0.002 * SR), round(0.025 * SR)
        x[:a] *= np.linspace(0, 1, a)
        x[-b:] *= np.linspace(1, 0, b)
    x *= PEAK / np.max(np.abs(x))
    wav, ogg = OUT / f"{name}.wav", OUT / f"{name}.ogg"
    write_wav(wav, x)

    def encode(src):
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-i", str(src),
            "-c:a", "libvorbis", "-q:a", "3", "-ar", str(SR),
            "-map_metadata", "-1", str(ogg)
        ], check=True)

    encode(wav)
    # Compensate for lossy encoding overshoot, keeping the PCM master unchanged.
    gain = 1.0
    for _ in range(4):
        peak = float(np.max(np.abs(decode(ogg))))
        if peak <= PEAK * 1.003:
            break
        gain *= PEAK / peak * 0.995
        tmp = OUT / f".{name}.tmp.wav"
        try:
            write_wav(tmp, x * gain)
            encode(tmp)
        finally:
            tmp.unlink(missing_ok=True)
    volume, cooldown = SETTINGS[name]
    entry = {
        "ogg": f"{name}.ogg",
        "wav": f"{name}.wav",
        "duration": round(len(x) / SR, 6),
        "loop": loop,
        "defaultVolume": volume,
        "cooldown": cooldown,
        "channels": 1 if x.ndim == 1 else 2,
    }
    if loop:
        entry.update({"bpm": 132, "bars": 8})
    return name, entry


def main():
    sounds = make_sfx()
    sounds["battle_music_loop"] = make_music()
    assert list(sounds) == list(SETTINGS)
    with ThreadPoolExecutor(max_workers=4) as pool:
        entries = dict(pool.map(export, sounds.items()))
    manifest = {
        "version": 1,
        "sampleRate": SR,
        "bitDepth": 16,
        "peakDbFS": -1.2,
        "baseUrl": "/assets/audio/",
        "sounds": entries,
    }
    (OUT / "audio-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Generated {len(entries)} sounds in WAV and OGG.")


if __name__ == "__main__":
    main()
