import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  Language,
  TranslationKey,
  translations,
} from "../i18n/translations";

const LANGUAGE_STORAGE_KEY = "arthiq_language_preference";

interface LanguageContextValue {
  language: Language;
  isLoading: boolean;
  setLanguage: (language: Language) => Promise<void>;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<
  LanguageContextValue | undefined
>(undefined);

export function LanguageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState<Language>("en");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function restoreLanguage() {
      try {
        const savedLanguage = await AsyncStorage.getItem(
          LANGUAGE_STORAGE_KEY
        );

        if (
          mounted &&
          (
            savedLanguage === "en" ||
            savedLanguage === "hinglish" ||
            savedLanguage === "hi"
          )
        ) {
          setLanguageState(savedLanguage);
        }
      } catch (error) {
        console.warn("Unable to restore language preference.", error);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    restoreLanguage();

    return () => {
      mounted = false;
    };
  }, []);

  const setLanguage = useCallback(async (nextLanguage: Language) => {
    setLanguageState(nextLanguage);

    try {
      await AsyncStorage.setItem(
        LANGUAGE_STORAGE_KEY,
        nextLanguage
      );
    } catch (error) {
      console.warn("Unable to save language preference.", error);
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey) => translations[language][key],
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        isLoading,
        setLanguage,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error(
      "useLanguage must be used inside LanguageProvider."
    );
  }

  return context;
}