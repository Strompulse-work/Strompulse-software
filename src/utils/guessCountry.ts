// src/utils/guessCountry.ts — a first guess from the phone's time zone; people can change it with one tap
import { Country } from "../services/authService";

export const guessCountry = (): Country => {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !zone || zone === "Africa/Lagos" ? "NG" : "OTHER";
  } catch {
    return "NG";
  }
};
