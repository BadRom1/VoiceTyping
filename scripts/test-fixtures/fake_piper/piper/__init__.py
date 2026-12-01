"""Stand-in for the piper module, used by scripts/piper-batch.test.ts through PYTHONPATH."""
import os


class PiperVoice:
    @staticmethod
    def load(model_path):
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"no such model: {model_path}")
        return PiperVoice()

    def synthesize_wav(self, text, wav_file):
        if text == "échec":
            # Raised before any audio parameter is set, like a real synthesis failure:
            # closing the wave file then fails too, with a less helpful message.
            raise RuntimeError("synthèse impossible")
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(22050)
        wav_file.writeframes(b"\x01\x02" * 200)
        print(f"fake piper: synthesized {text}")
