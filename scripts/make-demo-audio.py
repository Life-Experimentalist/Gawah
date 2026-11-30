"""Makes the demo clips in public/demo-audio from web/src/script.json.

The voices are Piper (MIT licence) running on this machine, so the demo sounds the same everywhere
and needs no network or key. Hindi: hi_IN-pratham-medium. English: en_US-lessac-medium.
Fetch both from https://huggingface.co/rhasspy/piper-voices and pass the folder as VOICES (default /tmp/tts).
Needs: pip install piper-tts, and ffmpeg. Run `node scripts/demo-script.js` first so the explanations are current.
"""
import json, os, subprocess, sys, tempfile, wave
from pathlib import Path
from piper import PiperVoice

root = Path(__file__).resolve().parent.parent
voices_dir = Path(os.environ.get("VOICES", "/tmp/tts"))
script = json.loads((root / "web/src/script.json").read_text())
out = root / "public/demo-audio"
out.mkdir(parents=True, exist_ok=True)
voices = {
    "hi": PiperVoice.load(str(voices_dir / "hi_IN-pratham-medium.onnx")),
    "en": PiperVoice.load(str(voices_dir / "en_US-lessac-medium.onnx")),
}
jobs = []
for s in script["scenarios"]:
    if s.get("prior"): jobs.append((s["prior"]["clip"], s["a"]["lang"], s["prior"]["text"]))
    jobs.append((s["say"]["clip"], s["a"]["lang"], s["say"]["text"]))
    if s["say"].get("explainClip"): jobs.append((s["say"]["explainClip"], s["b"]["lang"], s["say"]["explain"]))
    if s.get("amend"):
        jobs.append((s["amend"]["clip"], s["a"]["lang"], s["amend"]["text"]))
        jobs.append((s["amend"]["explainClip"], s["b"]["lang"], s["amend"]["explain"]))
index = {}
for name, lang, text in jobs:
    if not text.strip(): sys.exit(f"{name}: no text. Run node scripts/demo-script.js first.")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        with wave.open(tmp.name, "wb") as w:
            voices[lang].synthesize_wav(text, w)
    target = out / f"{name}.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp.name, "-ar", "16000", "-ac", "1", "-sample_fmt", "s16", str(target)], check=True)
    os.unlink(tmp.name)
    with wave.open(str(target)) as w: index[name] = round(w.getnframes() / w.getframerate() * 1000)
    print(name, lang, index[name], "ms")
(out / "index.json").write_text(json.dumps(index, indent=2) + "\n")
