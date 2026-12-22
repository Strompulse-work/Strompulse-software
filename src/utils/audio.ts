// src/utils/audio.ts — voice notes, loaded safely.
// expo-audio is a native module: app builds made before it was added don't contain it, and importing
// it there would crash the whole chat screen. Here it's loaded only if the build has it; otherwise
// voice notes are simply switched off (recording hidden, voice notes show "update the app").
import type * as ExpoAudioTypes from "expo-audio";

let mod: typeof ExpoAudioTypes | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  mod = require("expo-audio");
} catch {
  mod = null;
}

/** True when this build can record and play voice notes. */
export const audioAvailable = !!mod;
export const ExpoAudio = mod;

/** Recorder + its live state, or nulls when audio isn't in this build. (Chosen once, so hook order never changes.) */
export const useVoiceRecorder: () => { recorder: ExpoAudioTypes.AudioRecorder | null; durationMillis: number } = mod
  ? () => {
      const recorder = mod!.useAudioRecorder(mod!.RecordingPresets.HIGH_QUALITY);
      const state = mod!.useAudioRecorderState(recorder, 250);
      return { recorder, durationMillis: state.durationMillis || 0 };
    }
  : () => ({ recorder: null, durationMillis: 0 });

/** Player + its live status for one voice note, or nulls when audio isn't in this build. */
export const useVoicePlayer: (url: string) => { player: ExpoAudioTypes.AudioPlayer | null; status: ExpoAudioTypes.AudioStatus | null } = mod
  ? (url: string) => {
      const player = mod!.useAudioPlayer(url);
      const status = mod!.useAudioPlayerStatus(player);
      return { player, status };
    }
  : () => ({ player: null, status: null });

/** A looping background sound (e.g. the Stromreels news music), or null when audio isn't in this build. */
export const useLoopSound: (source: any) => ExpoAudioTypes.AudioPlayer | null = mod
  ? (source: any) => {
      const player = mod!.useAudioPlayer(source);
      try { player.loop = true; } catch {}
      return player;
    }
  : () => null;
