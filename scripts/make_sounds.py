#!/usr/bin/env python3
"""Synthesise the app's sound effects (original, CC0). Re-run to regenerate."""
import math, random, struct, wave
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parent.parent / "assets" / "sounds"

def write(name, samples):
    OUT.mkdir(parents=True, exist_ok=True)
    peak = max(1e-9, max(abs(s) for s in samples))
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(s / peak * 0.8 * 32767)) for s in samples))

def knock(dur, freqs, decay, noise=0.6, seed=1):
    rnd = random.Random(seed)
    n = int(RATE * dur); out = []; lp = 0.0
    for i in range(n):
        t = i / RATE
        env = math.exp(-t * decay)
        lp += 0.25 * (rnd.uniform(-1, 1) - lp)
        tone = sum(a * math.sin(2 * math.pi * f * t) for f, a in freqs)
        out.append(env * (tone + noise * lp * math.exp(-t * decay * 3)))
    return out

def chime(notes, dur):
    n = int(RATE * dur); out = [0.0] * n
    for k, (f, start) in enumerate(notes):
        s0 = int(start * RATE)
        for i in range(s0, n):
            t = (i - s0) / RATE
            out[i] += math.exp(-t * 5) * (math.sin(2*math.pi*f*t) + 0.3*math.sin(2*math.pi*2*f*t)) * min(1, t * 200)
    return out

write("move.wav", knock(0.12, [(420, 0.5), (900, 0.2)], 45))
write("capture.wav", knock(0.18, [(300, 0.6), (650, 0.3), (1300, 0.1)], 30, noise=0.9, seed=2))
write("success.wav", chime([(659.25, 0), (987.77, 0.09)], 0.6))
write("error.wav", [math.exp(-i/RATE*9) * (math.sin(2*math.pi*196*i/RATE) + 0.5*math.sin(2*math.pi*207*i/RATE)) for i in range(int(RATE*0.28))])
print("ok")
