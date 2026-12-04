"""Trilha e efeitos do vídeo, sintetizados do zero: nenhuma amostra ou gravação de terceiros.
Uso: python3 video/trilha.py eventos.json saida.wav"""
import json, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR, COMP = 44100, 2.0  # 120 batidas por minuto: um compasso dura 2 s, como os cortes do vídeo
ev = json.load(open(sys.argv[1])); DUR = ev['dur']; N = int(SR * DUR); rng = np.random.default_rng(8)
seco, ar, baixo, fx = (np.zeros((N + SR * 6, 2)) for _ in range(4))
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
filtro = lambda x, f, tipo: sosfilt(butter(2, f, tipo, fs=SR, output='sos'), x)

def por(faixa, t, x, vol=1., pan=0.):
    i = int(t * SR); x = x[:max(0, len(faixa) - i)]
    faixa[i:i + len(x), 0] += x * vol * np.cos((pan + 1) * np.pi / 4) * 1.414; faixa[i:i + len(x), 1] += x * vol * np.sin((pan + 1) * np.pi / 4) * 1.414

def marimba(n, d=.9):
    t = np.arange(int(SR * d)) / SR; f = hz(n)
    return (np.sin(2 * np.pi * f * t) * np.exp(-5 * t) + .35 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-16 * t) + .12 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-40 * t)) * np.minimum(1, t / .002)
def sino(n, d=1.8):
    t = np.arange(int(SR * d)) / SR; f = hz(n)
    return np.sin(2 * np.pi * f * t + 1.2 * np.exp(-6 * t) * np.sin(2 * np.pi * 3.5 * f * t)) * np.exp(-3.2 * t) * np.minimum(1, t / .003)
def colchao(n, d):
    t = np.arange(int(SR * (d + .8))) / SR; x = sum(np.sin(2 * np.pi * hz(n) * k * t * (1 + s) + p) / k ** 1.7 for k in range(1, 6) for s, p in ((-.0017, 0), (.0019, 2)))
    return x * np.minimum(1, t / .35) * np.clip((d + .8 - t) / .8, 0, 1)
def grave(n, d):
    t = np.arange(int(SR * d)) / SR; f = hz(n)
    return np.tanh(1.5 * (np.sin(2 * np.pi * f * t) + .3 * np.sin(4 * np.pi * f * t))) * np.minimum(1, t / .006) * np.clip((d - t) / .05, 0, 1) * np.exp(-1.2 * t)
def bumbo():
    t = np.arange(int(SR * .32)) / SR; return np.sin(2 * np.pi * (48 * t + 5.2 * (1 - np.exp(-28 * t)))) * np.exp(-11 * t)
def palma():
    t = np.arange(int(SR * .22)) / SR; e = sum(np.where(t >= a, np.exp(-(t - a) * k), 0) for a, k in ((0, 160), (.011, 160), (.022, 24))); return filtro(rng.normal(size=len(t)), [900, 5200], 'bandpass') * e
def chimbal(k=60):
    t = np.arange(int(SR * .12)) / SR; return filtro(rng.normal(size=len(t)), 7500, 'highpass') * np.exp(-k * t)
def vento(d=1.1):
    t = np.arange(int(SR * d)) / SR; r = rng.normal(size=len(t)); a, b = filtro(r, [300, 900], 'bandpass'), filtro(r, [1500, 5000], 'bandpass'); u = t / d
    return (a * (1 - u) + b * u) * np.sin(np.pi * u) ** 2.5
def subida(d):
    t = np.arange(int(SR * d)) / SR; return filtro(rng.normal(size=len(t)), [1200, 8000], 'bandpass') * (t / d) ** 3

# Ré maior, quatro acordes: Ré, Lá, Si menor, Sol. Abertura e susto usam só os dois últimos tons.
R, A, B, G = (50, [62, 66, 69, 73]), (45, [61, 64, 69, 73]), (47, [62, 66, 71, 74]), (43, [62, 67, 71, 74])
MELODIA = [[(0, 78), (1.5, 76), (2, 74), (3, 81)], [(0, 80), (1.5, 76), (2.5, 73), (3, 76)], [(0, 78), (1.5, 74), (2, 71), (3, 74)], [(0, 76), (1, 74), (2, 79), (3.5, 78)]]
# início e fim em segundos, acordes, e o que toca
PARTES = [(0, 8, [B, G], 'tique'), (8, 14, [B, G, A], 'colchao arp'), (14, 20, [G, A, A], 'colchao arp meio'), (20, 42, [R, A, B, G], 'colchao arp bumbo palma chimbal baixo'),
          (42, 48, [G, A, R], 'colchao arp melodia bumbo palma chimbal baixo'), (48, 64, [R, A, B, G], 'colchao arp bumbo chimbal baixo'), (64, 74, [R, A, B, G, A], 'colchao arp melodia bumbo palma chimbal baixo'),
          (74, 86, [B, G, B, A], 'colchao arp meio baixo'), (86, 98, [G, A, R, B, G, A], 'colchao arp melodia bumbo chimbal baixo'), (98, 112, [B, G, R, A], 'colchao arp bumbo palma chimbal baixo'), (112, 122, [G, A, B, G, A], 'colchao arp meio baixo'),
          (122, 132, [R, A, B, G, A], 'colchao arp melodia bumbo palma chimbal baixo'), (132, 138, [R, G, A], 'colchao arp melodia bumbo palma chimbal baixo')]
batidas = []
for a, b, acordes, toca in PARTES:
    toca = toca.split()
    for c in range(int((b - a) / COMP)):
        t0, (tom, ac) = a + c * COMP, acordes[c % len(acordes)]; q = COMP / 4
        if 'tique' in toca:
            for i in range(4): por(seco, t0 + i * q, marimba(95 if i % 2 else 90, .15), .05, .3 if i % 2 else -.3)
            por(ar, t0, colchao(tom, COMP), .035)
        if 'colchao' in toca:
            for j, n in enumerate(ac): por(ar, t0, colchao(n, COMP), .02, (-.6, .6, -.3, .3)[j])
            por(ar, t0, colchao(tom, COMP), .025)
        if 'arp' in toca:
            for i, k in enumerate((0, 2, 1, 3, 2, 1, 3, 2)): por(ar, t0 + i * q / 2, marimba(ac[k] + 12 * (i in (3, 6)), .7), (.13, .085)[i % 2], .45 * np.sin(i * 2.1))
        if 'melodia' in toca:
            for i, n in MELODIA[c % 4]:
                n = min((m for m in range(n - 4, n + 5) if m % 12 in {x % 12 for x in ac}), key=lambda m: abs(m - n)) if i in (0, 2) else n if n % 12 in {2, 4, 6, 7, 9, 11, 1} else n - 1
                por(ar, t0 + i * q, sino(n), .075, .1)
        if 'baixo' in toca:
            for i, d in ((0, .7), (1.5, .4), (2.5, .6)) if 'bumbo' in toca else ((0, 1.6),): por(baixo, t0 + i * q, grave(tom - 12 if tom > 45 else tom, d), .17)
        for i in ((0, 1, 2, 3) if 'bumbo' in toca else (0, 2) if 'meio' in toca else ()): por(seco, t0 + i * q, bumbo(), .34 if 'bumbo' in toca else .2); batidas.append(t0 + i * q)
        if 'palma' in toca:
            for i in (1, 3): por(seco, t0 + i * q, palma(), .10)
        if 'chimbal' in toca:
            for i in range(8): por(seco, t0 + i * q / 2, chimbal(35 if i % 2 else 80), .035 if i % 2 else .02, .25)
for t in (20, 42, 98, 122, 132): por(ar, t - 2, subida(2), .05); por(ar, t, chimbal(2.2 * 4), .12)
for j, n in enumerate((38, 50, 57, 62, 66, 69, 74)): por(ar, 138 + j * .03, sino(n, 2), .09); por(ar, 138, colchao(n, 1), .018)

# O bumbo abre espaço: o resto abaixa um pouco a cada batida.
g = np.ones(len(seco)); d = np.arange(int(SR * .3)) / SR
for t in batidas: i = int(t * SR); g[i:i + len(d)] = np.minimum(g[i:i + len(d)], 1 - .38 * np.exp(-9 * d))
t = np.arange(int(SR * 1.8)) / SR; eco = np.stack([filtro(rng.normal(size=len(t)), [250, 6500], 'bandpass') * np.exp(-3.6 * t) for _ in range(2)], 1); eco /= np.sqrt((eco ** 2).sum(0))
reverb = lambda x, v: x + v * np.stack([fftconvolve(x[:, c], eco[:, c])[:len(x)] for c in (0, 1)], 1)
musica = (reverb(ar, .3) + baixo) * g[:, None] + reverb(seco, .05)

for e in ev['eventos']:
    t, s = e['t'], e['som']
    if s == 'toque': por(fx, t, marimba(86, .12), .16); por(fx, t, chimbal(200), .08)
    if s == 'pop': por(fx, t, marimba([62, 66, 67, 69, 71, 74][e['n'] % 6] + 12 * (e['n'] // 6), .5), .2, -.5 + e['n'] % 4 / 3)
    if s == 'vento': por(fx, max(0, t - .6), vento(), .16)
    if s == 'sucesso':
        for i, n in enumerate((81, 86, 90)): por(fx, t + i * .09, sino(n, 1.4), .15, -.2 + .2 * i)
        i = int(t * SR); k = np.arange(int(SR * 1.2)) / SR; musica[i:i + len(k)] *= (1 - .4 * np.exp(-3 * k))[:, None]
mix = (musica + reverb(fx, .15))[:N]; mix = mix / np.sqrt((mix ** 2).mean()) * .12; mix = np.tanh(mix * 1.1) / 1.1
mix[:int(.05 * SR)] *= np.linspace(0, 1, int(.05 * SR))[:, None]; mix[-int(.9 * SR):] *= np.linspace(1, 0, int(.9 * SR))[:, None]
mix *= min(1, .84 / np.abs(mix).max()); wavfile.write(sys.argv[2], SR, (mix * 32767).astype(np.int16)); print(f'trilha: {DUR} s, pico {np.abs(mix).max():.2f}')
