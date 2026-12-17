// Class-based theme + density provider. The inline script applies stored
// preferences before first paint; this component keeps runtime state and
// persists changes.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { Density, ThemeMode } from "../tokens";

export interface ThemeState {
  readonly theme: ThemeMode;
  readonly density: Density;
  readonly highContrast: boolean;
  readonly rtl: boolean;
  setTheme(theme: ThemeMode): void;
  setDensity(density: Density): void;
  setHighContrast(enabled: boolean): void;
  setRtl(enabled: boolean): void;
}

const ThemeContext = createContext<ThemeState | undefined>(undefined);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  readonly defaultTheme?: ThemeMode;
  readonly defaultDensity?: Density;
}

const KEY = {
  theme: "kwiva.theme",
  density: "kwiva.density",
  contrast: "kwiva.contrast",
  rtl: "kwiva.rtl",
} as const;

function stored(key: string): string | undefined {
  if (typeof localStorage === "undefined") return undefined;
  return localStorage.getItem(key) ?? undefined;
}

function persist(key: string, value: string): void {
  if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
}

/**
 * Inline script for the document head (or the top of the app tree): applies
 * the stored theme, density, contrast and direction before the first paint,
 * so there is no light-to-dark flash.
 */
export function themeScript(defaultTheme: ThemeMode = "system"): string {
  return (
    `(function(){try{var r=document.documentElement;` +
    `var t=localStorage.getItem(${JSON.stringify(KEY.theme)})||${JSON.stringify(defaultTheme)};` +
    `var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);` +
    `r.classList.toggle("dark",d);` +
    `var n=localStorage.getItem(${JSON.stringify(KEY.density)});if(n)r.dataset.density=n;` +
    `if(localStorage.getItem(${JSON.stringify(KEY.contrast)})==="1")r.classList.add("kwiva-high-contrast");` +
    `if(localStorage.getItem(${JSON.stringify(KEY.rtl)})==="1")r.dir="rtl";` +
    `}catch(e){}})();`
  );
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  defaultDensity = "comfortable",
}: ThemeProviderProps): ReactNode {
  const [theme, setThemeState] = useState<ThemeMode>(
    () => (stored(KEY.theme) as ThemeMode | undefined) ?? defaultTheme
  );
  const [density, setDensityValue] = useState<Density>(
    () => (stored(KEY.density) as Density | undefined) ?? defaultDensity
  );
  const [highContrast, setContrastState] = useState(
    () => stored(KEY.contrast) === "1"
  );
  const [rtl, setRtlState] = useState(() => stored(KEY.rtl) === "1");

  useDocumentTheme(theme, density, highContrast, rtl);

  const setTheme = useCallback((value: ThemeMode) => {
    persist(KEY.theme, value);
    setThemeState(value);
  }, []);
  const setDensity = useCallback((value: Density) => {
    persist(KEY.density, value);
    setDensityValue(value);
  }, []);
  const setHighContrast = useCallback((enabled: boolean) => {
    persist(KEY.contrast, enabled ? "1" : "0");
    setContrastState(enabled);
  }, []);
  const setRtl = useCallback((enabled: boolean) => {
    persist(KEY.rtl, enabled ? "1" : "0");
    setRtlState(enabled);
  }, []);

  const value = useMemo<ThemeState>(
    () => ({
      theme,
      density,
      highContrast,
      rtl,
      setTheme,
      setDensity,
      setHighContrast,
      setRtl,
    }),
    [
      theme,
      density,
      highContrast,
      rtl,
      setTheme,
      setDensity,
      setHighContrast,
      setRtl,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>
      <script
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: themeScript(defaultTheme) }}
      />
      {children}
    </ThemeContext.Provider>
  );
}

/** Apply theme, density, contrast and direction to the document. */
function useDocumentTheme(
  theme: ThemeMode,
  density: Density,
  highContrast: boolean,
  rtl: boolean
): void {
  const apply = useCallback((mode: ThemeMode) => {
    const root = document.documentElement;
    const dark =
      mode === "dark" ||
      (mode === "system" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", dark);
  }, []);

  useEffect(() => {
    apply(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply(theme);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [apply, theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset["density"] = density;
    root.classList.toggle("kwiva-high-contrast", highContrast);
    root.dir = rtl ? "rtl" : "ltr";
  }, [density, highContrast, rtl]);
}

export function useTheme(): ThemeState {
  const value = useContext(ThemeContext);
  if (value === undefined)
    throw new Error("useTheme must be used within ThemeProvider");
  return value;
}
