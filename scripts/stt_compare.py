#!/usr/bin/env python3
"""
Offline speech-recognition comparison for the Family learning app (Dec 7, 2026). Run locally; not part of the deployed app.

SYNTHETIC ADULT VOICES ONLY. The input clips are ElevenLabs TTS recordings of fixed sentences (set `stt-clips-20261207` in
src/lib/family-narration-audition.ts). No child audio exists, is read or is created.

  python3 scripts/stt_compare.py fetch   <work dir>   # the stored clips (free if already recorded; records them once otherwise)
  python3 scripts/stt_compare.py variants <work dir>  # clean / noise / higher pitch + noise, 16 kHz mono WAV (afconvert + numpy)
  python3 scripts/stt_compare.py run     <work dir>   # (a) gpt-transcribe, hint de  (b) gpt-transcribe, hint = scene language
                                                      # via the owner-only route (server-side key), (c) local Whisper if installed
  python3 scripts/stt_compare.py report  <work dir>   # word error, critical words, latency -> results.json + results.md

Keys: none locally. (a)/(b) go through POST /api/family/learning/parent/stt-compare with the release key
(~/.config/family-release/token, read from the file, never printed). (c) runs on this Mac with an already installed model.
"""
import base64, json, os, re, subprocess, sys, time, urllib.request, uuid, wave

APP = "https://app.davideberle.com"
HERE = os.path.dirname(os.path.abspath(__file__))
LINES_SRC = os.path.join(HERE, "..", "src", "lib", "family-narration-audition.ts")
CONDITIONS = ["clean", "noise", "young-noise"]
SNR_DB = 15.0          # mild room noise
PITCH = 2 ** (3 / 12)  # +3 semitones by resampling (also ~19 % faster): a rough stand-in for a higher, younger voice
LOCAL_MODEL = "mlx-community/whisper-large-v3-turbo"

def token():
    return open(os.path.expanduser("~/.config/family-release/token")).read().strip()

def lines():
    """The fixed sentences, read from the compiled list (single source)."""
    src = open(LINES_SRC, encoding="utf8").read()
    block = src[src.index("export const STT_CLIP_LINES"):src.index("export const AUDITION_SET_IDS")]
    out = []
    for m in re.finditer(r'\{ line: (\d+), voice: "(\w+)", lang: "(\w+)", text: "([^"]+)", ref: "([^"]+)", critical: \[([^\]]*)\] \}', block):
        out.append({"line": int(m[1]), "voice": m[2], "lang": m[3], "text": m[4], "ref": m[5], "critical": re.findall(r'"([^"]+)"', m[6])})
    assert len(out) == 16, len(out)
    return out

def post_json(path, body):
    req = urllib.request.Request(APP + path, data=json.dumps(body).encode(), method="POST", headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=280) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")

def fetch(work):
    os.makedirs(os.path.join(work, "mp3"), exist_ok=True)
    chars = sum(len(l["text"]) for l in lines())
    status, j = post_json("/api/family/learning/parent/narration", {"confirm": "record-stt-clips", "maxCharacters": chars})
    a = j.get("audition", {})
    ls = lines()
    saved = 0
    for l, c in zip(ls, a.get("clips", [])):
        if c.get("audioBase64"):
            open(os.path.join(work, "mp3", f"line{l['line']:02d}-{l['voice']}.mp3"), "wb").write(base64.b64decode(c["audioBase64"])); saved += 1
    print("fetch:", status, a.get("status"), "recorded", a.get("recorded"), "existing", a.get("existing"), "characters sent", a.get("charactersSent"), "failed", a.get("failedStatus"), "budget", a.get("budget"), "saved", saved)

def read_wav(path):
    import numpy as np
    with wave.open(path) as w:
        assert w.getnchannels() == 1 and w.getsampwidth() == 2
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype("float32") / 32768.0, w.getframerate()

def write_wav(path, x, rate=16000):
    import numpy as np
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())

def variants(work):
    import numpy as np
    rng = np.random.default_rng(20261207)
    for c in CONDITIONS: os.makedirs(os.path.join(work, "wav", c), exist_ok=True)
    def noisy(x):
        # Pink-ish noise (white noise through a one-pole low-pass), scaled to the target SNR against the clip's speech power.
        n = rng.standard_normal(len(x)).astype("float32")
        for i in range(1, len(n)): n[i] = 0.85 * n[i - 1] + n[i]
        p_s = float(np.mean(x ** 2)) or 1e-9
        n *= np.sqrt(p_s / (10 ** (SNR_DB / 10)) / float(np.mean(n ** 2)))
        return x + n
    for f in sorted(os.listdir(os.path.join(work, "mp3"))):
        base = f[:-4]
        tmp = os.path.join(work, "wav", base + ".tmp.wav")
        subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", os.path.join(work, "mp3", f), tmp], check=True)
        x, rate = read_wav(tmp); os.remove(tmp)
        assert rate == 16000
        x = np.concatenate([np.zeros(3200, "float32"), x, np.zeros(3200, "float32")])  # 0.2 s of room before and after
        write_wav(os.path.join(work, "wav", "clean", base + ".wav"), x)
        write_wav(os.path.join(work, "wav", "noise", base + ".wav"), noisy(x))
        idx = np.arange(0, len(x) - 1, PITCH)
        y = np.interp(idx, np.arange(len(x)), x).astype("float32")
        write_wav(os.path.join(work, "wav", "young-noise", base + ".wav"), noisy(y))
    print("variants:", {c: len(os.listdir(os.path.join(work, "wav", c))) for c in CONDITIONS})

def multipart(fields, files):
    b = "----fam" + uuid.uuid4().hex
    out = b""
    for k, v in fields: out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for name, path in files:
        out += f'--{b}\r\nContent-Disposition: form-data; name="audio"; filename="{name}"\r\nContent-Type: audio/wav\r\n\r\n'.encode() + open(path, "rb").read() + b"\r\n"
    return out + f"--{b}--\r\n".encode(), "multipart/form-data; boundary=" + b

def run(work):
    ls = lines()
    res_path = os.path.join(work, "raw.json")
    raw = json.load(open(res_path)) if os.path.exists(res_path) else {}
    jobs = [(c, l) for c in CONDITIONS for l in ls if f"{c}|{l['line']}" not in raw or "today" not in raw[f"{c}|{l['line']}"]]
    only = os.environ.get("STT_ONLY", "")  # "local" or "route" to run one part (the route shares the children's recognizer key: not during a visit)
    for lang in ("de", "es", "en") if only != "local" else ():
        todo = [(c, l) for c, l in jobs if l["lang"] == lang]
        for i in range(0, len(todo), 8):
            batch = todo[i:i + 8]
            body, ctype = multipart([("language", lang)], [(f"clip{n}.wav", os.path.join(work, "wav", c, f"line{l['line']:02d}-{l['voice']}.wav")) for n, (c, l) in enumerate(batch)])
            req = urllib.request.Request(APP + "/api/family/learning/parent/stt-compare", data=body, method="POST", headers={"Authorization": "Bearer " + token(), "Content-Type": ctype})
            try:
                with urllib.request.urlopen(req, timeout=150) as r: j = json.loads(r.read())
            except urllib.error.HTTPError as e:
                print("route refused:", e.code); return
            for (c, l), clip in zip(batch, j["clips"]):
                entry = raw.setdefault(f"{c}|{l['line']}", {})
                for r_ in clip["results"]: entry[r_["system"]] = {"ok": r_["ok"], "status": r_["status"], "ms": r_["ms"], "hint": r_["hint"], "transcript": r_["transcript"]}
            json.dump(raw, open(res_path, "w"), ensure_ascii=False, indent=1)
            print("route:", lang, len(batch), "clips")
            time.sleep(6)  # the release key allows 12 requests a minute on this route
    # (c) local Whisper, only if already installed with its model in the local cache (nothing is downloaded).
    os.environ["HF_HUB_OFFLINE"] = "1"
    if only == "route": return
    try:
        import mlx_whisper, numpy as np
        first = True
        for c in CONDITIONS:
            for l in ls:
                entry = raw.setdefault(f"{c}|{l['line']}", {})
                if "local-whisper" in entry: continue
                x, _ = read_wav(os.path.join(work, "wav", c, f"line{l['line']:02d}-{l['voice']}.wav"))
                if first: mlx_whisper.transcribe(x, path_or_hf_repo=LOCAL_MODEL, language=l["lang"]); first = False  # warm-up: model load not timed
                t = time.time()
                out = mlx_whisper.transcribe(x, path_or_hf_repo=LOCAL_MODEL, language=l["lang"])
                entry["local-whisper"] = {"ok": True, "status": 200, "ms": round((time.time() - t) * 1000), "hint": l["lang"], "transcript": out["text"].strip()}
        json.dump(raw, open(res_path, "w"), ensure_ascii=False, indent=1)
        print("local whisper: done")
    except Exception as e:  # not installed / model not cached: (c) is simply left out
        print("local whisper: not available:", type(e).__name__, str(e)[:120])

NUM = {"de": {"6": "sechs"}, "es": {"6": "seis"}, "en": {"6": "six"}}
def norm(s, lang):
    s = s.lower().replace("ß", "ss")
    s = re.sub(r"[^\w\s]", " ", s, flags=re.UNICODE)
    words = [NUM[lang].get(w, w) for w in s.split()]
    return [w for w in words if w not in ("ähm", "äh", "ehm", "hm", "em", "eh", "öhm")]

def wer(ref, hyp):
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
    return d[len(hyp)], len(ref)

def report(work):
    ls = {l["line"]: l for l in lines()}
    raw = json.load(open(os.path.join(work, "raw.json")))
    systems = ["today", "scene-language", "local-whisper"]
    rows, agg = [], {}
    for key, entry in sorted(raw.items(), key=lambda kv: (CONDITIONS.index(kv[0].split("|")[0]), int(kv[0].split("|")[1]))):
        c, n = key.split("|"); l = ls[int(n)]
        ref = norm(l["ref"], l["lang"])
        row = {"condition": c, "line": l["line"], "voice": l["voice"], "lang": l["lang"], "said": l["text"], "ref": l["ref"]}
        for s in systems:
            r = entry.get(s)
            if not r or not r["ok"]: row[s] = None; continue
            hyp = norm(r["transcript"], l["lang"])
            e, nref = wer(ref, hyp)
            crit = all(norm(w, l["lang"])[0] in hyp for w in l["critical"])
            row[s] = {"transcript": r["transcript"], "errors": e, "words": nref, "critical": crit, "ms": r["ms"]}
            for scope in ("all", "lang:" + l["lang"], "cond:" + c):
                a = agg.setdefault((s, scope), {"errors": 0, "words": 0, "clips": 0, "exact": 0, "critical": 0, "ms": []})
                a["errors"] += e; a["words"] += nref; a["clips"] += 1; a["exact"] += e == 0; a["critical"] += crit; a["ms"].append(r["ms"])
        rows.append(row)
    summary = {}
    for (s, scope), a in agg.items():
        ms = sorted(a["ms"])
        summary.setdefault(scope, {})[s] = {"clips": a["clips"], "wer": round(100 * a["errors"] / a["words"], 1), "exact": a["exact"], "critical": a["critical"], "median_ms": ms[len(ms) // 2], "p90_ms": ms[int(len(ms) * 0.9) - 1 if len(ms) > 1 else 0], "audio_s": None}
    json.dump({"summary": summary, "rows": rows}, open(os.path.join(work, "results.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    misses = [(r["condition"], r["line"], r["lang"], r["ref"], s, r[s]["transcript"]) for r in rows for s in systems if r[s] and (r[s]["errors"] or not r[s]["critical"])]
    print("--- clips with any error:")
    for m in misses: print(" | ".join(str(x) for x in m))

if __name__ == "__main__":
    {"fetch": fetch, "variants": variants, "run": run, "report": report}[sys.argv[1]](sys.argv[2])
