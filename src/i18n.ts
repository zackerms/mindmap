const en = {
  placeholder: "Type something",
};

export type Messages = typeof en;

const ja: Messages = {
  placeholder: "入力する",
};

const dictionaries = { en, ja };

export type Locale = keyof typeof dictionaries;

/** Picks the first of the preferred languages that has a dictionary. */
export function pickLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const code = language.split("-")[0].toLowerCase();
    if (code in dictionaries) return code as Locale;
  }
  return "en";
}

export function messages(locale: Locale): Messages {
  return dictionaries[locale];
}
