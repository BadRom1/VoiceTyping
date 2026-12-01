#!/usr/bin/env python3
"""Synthesizes many short texts with Piper, loading the voice model only once.

Protocol (one JSON document per line):
  stdin   {"text": "été", "out": "/abs/path/3f2a9c0d1e4b.wav"}
  stdout  {"ready": true}                       once the model is loaded
          {"out": "...", "ok": true}            for each line of stdin
          {"out": "...", "ok": false, "error": "..."}

Exit codes: 3 when the piper module cannot be imported, 4 when the model cannot be loaded.
Started by scripts/generate-clips.ts; see the README for the installation of Piper.
"""
import argparse
import json
import os
import sys
import wave


def synthesize(voice, text: str, out: str) -> None:
    """Writes the clip next to its destination, then renames it: no truncated clip is left behind."""
    partial = out + ".part"
    try:
        wav_file = wave.open(partial, "wb")
        try:
            voice.synthesize_wav(text, wav_file)
        except BaseException:
            # Closing a wave file that got no audio raises its own error: keep the real one.
            try:
                wav_file.close()
            except Exception:
                pass
            raise
        wav_file.close()
        os.replace(partial, out)
    except BaseException:
        try:
            os.remove(partial)
        except OSError:
            pass
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--model", required=True, help="path to the .onnx file of the voice")
    args = parser.parse_args()

    # Keep the protocol on the real stdout, and send whatever libraries print to stderr.
    protocol = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())

    def send(message: dict) -> None:
        protocol.write(json.dumps(message, ensure_ascii=False) + "\n")
        protocol.flush()

    try:
        from piper import PiperVoice
    except Exception as error:  # ImportError, or a broken native dependency
        print(f"piper_batch: cannot import piper: {error}", file=sys.stderr)
        return 3

    try:
        voice = PiperVoice.load(args.model)
    except Exception as error:
        print(f"piper_batch: cannot load the voice {args.model}: {error}", file=sys.stderr)
        return 4

    send({"ready": True})

    stdin = open(sys.stdin.fileno(), "r", encoding="utf-8", closefd=False)
    for line in stdin:
        line = line.strip()
        if not line:
            continue
        out = None
        try:
            job = json.loads(line)
            out = job["out"]
            synthesize(voice, job["text"], out)
            send({"out": out, "ok": True})
        except Exception as error:
            send({"out": out, "ok": False, "error": f"{type(error).__name__}: {error}"})
    return 0


if __name__ == "__main__":
    sys.exit(main())
