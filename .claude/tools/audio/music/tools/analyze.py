"""Analyze an audio file: tempo, key estimate, spectral stats, section boundaries.
Usage: uv run python tools/analyze.py <file.wav> [--segments N] [--png out.png]
"""
import argparse, numpy as np, librosa

KS_MAJ = np.array([6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88])
KS_MIN = np.array([6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17])
NAMES = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']

def key_of(chroma):
    v = chroma.mean(axis=1); best = None
    for i in range(12):
        for prof, m in ((KS_MAJ, 'maj'), (KS_MIN, 'min')):
            r = np.corrcoef(v, np.roll(prof, i))[0, 1]
            if best is None or r > best[0]: best = (r, f"{NAMES[i]} {m}")
    return best

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('file')
    ap.add_argument('--segments', type=int, default=0)
    ap.add_argument('--png'); ap.add_argument('--title', default='')
    a = ap.parse_args()
    y, sr = librosa.load(a.file, sr=22050, mono=True)
    print(f"duration {len(y)/sr:.1f}s")
    on = librosa.onset.onset_strength(y=y, sr=sr)
    tempo = librosa.feature.tempo(onset_envelope=on, sr=sr, aggregate=None)
    print(f"tempo median {np.median(tempo):.1f} BPM")
    S = np.abs(librosa.stft(y, n_fft=2048))
    cent = librosa.feature.spectral_centroid(S=S, sr=sr)[0]
    roll = librosa.feature.spectral_rolloff(S=S, sr=sr, roll_percent=0.85)[0]
    flat = librosa.feature.spectral_flatness(S=S)[0]
    print(f"centroid median {np.median(cent):.0f} Hz, rolloff85 median {np.median(roll):.0f} Hz, flatness {np.median(flat):.4f}")
    freqs = librosa.fft_frequencies(sr=sr, n_fft=2048); P = (S**2).mean(axis=1)
    bands = [(20,120),(120,500),(500,2000),(2000,6000),(6000,11025)]
    tot = P.sum()
    print("band energy %: " + ", ".join(f"{lo}-{hi}:{100*P[(freqs>=lo)&(freqs<hi)].sum()/tot:.1f}" for lo,hi in bands))
    rms = librosa.feature.rms(y=y)[0]
    print(f"rms dB p10/p50/p90: " + "/".join(f"{20*np.log10(np.percentile(rms,p)+1e-9):.1f}" for p in (10,50,90)))
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    r, k = key_of(chroma); print(f"key (whole) {k} r={r:.2f}")
    if a.segments:
        n = a.segments; L = len(y)//n
        for i in range(n):
            seg = y[i*L:(i+1)*L]
            c = librosa.feature.chroma_cqt(y=seg, sr=sr); r, k = key_of(c)
            o = librosa.onset.onset_strength(y=seg, sr=sr)
            t = librosa.feature.tempo(onset_envelope=o, sr=sr)[0]
            ons = librosa.onset.onset_detect(onset_envelope=o, sr=sr)
            cs = librosa.feature.spectral_centroid(y=seg, sr=sr)[0]
            print(f" seg {i} {i*L/sr:6.1f}s: key {k:7s} r={r:.2f} tempo {t:6.1f} onsets/s {len(ons)/(len(seg)/sr):.2f} centroid {np.median(cs):.0f}")
    if a.png:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from librosa import display as ldisp
        fig, ax = plt.subplots(2, 1, figsize=(14, 8))
        D = librosa.amplitude_to_db(S, ref=np.max)
        ldisp.specshow(D, sr=sr, x_axis='time', y_axis='log', ax=ax[0], vmin=-80)
        ax[0].set_title(f'{a.title} spectrogram')
        ax[1].semilogx(freqs[1:], 10*np.log10(P[1:]/P.max()+1e-12)); ax[1].set_xlim(30, 11025); ax[1].set_ylim(-80, 2)
        ax[1].set_title('average spectrum (dB)'); ax[1].grid(True, which='both', alpha=.3)
        plt.tight_layout(); plt.savefig(a.png, dpi=80)
if __name__ == '__main__': main()
