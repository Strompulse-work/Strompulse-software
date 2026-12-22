// src/utils/useKeyboardHeight.ts — how tall the keyboard is right now (0 when it's closed).
// For bars pinned to the bottom of the screen (position: absolute): KeyboardAvoidingView doesn't move those,
// so they sit at bottom = keyboard height instead and stay above the keyboard on iPhone and Android.
import { useEffect, useState } from "react";
import { Keyboard, Platform, KeyboardEvent } from "react-native";

export function useKeyboardHeight(): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const showEv = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEv = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEv, (e: KeyboardEvent) => setH(e.endCoordinates?.height || 0));
    const change = Platform.OS === "ios" ? Keyboard.addListener("keyboardWillChangeFrame", (e: KeyboardEvent) => {
      if (e.endCoordinates?.screenY != null && e.endCoordinates.screenY < (e.startCoordinates?.screenY ?? Infinity)) setH(e.endCoordinates.height || 0);
    }) : null;
    const hide = Keyboard.addListener(hideEv, () => setH(0));
    return () => { show.remove(); hide.remove(); change?.remove(); };
  }, []);
  return h;
}

/** Extra bottom space for a scrolling form on Android, where edge-to-edge apps no longer shrink for the keyboard.
 *  (On iPhone use the ScrollView prop automaticallyAdjustKeyboardInsets instead.) */
export function useAndroidKeyboardPad(): number {
  const h = useKeyboardHeight();
  return Platform.OS === "android" ? h : 0;
}
