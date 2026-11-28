/**
 * Minimal structural slice of the Monaco API we touch, so this helper stays
 * type-safe even where `monaco-editor` types are not resolvable.
 */
export interface MonacoThemeApi {
  editor: {
    defineTheme: (
      themeName: string,
      themeData: {
        base: 'vs';
        inherit: boolean;
        rules: Array<{ token: string; foreground?: string; fontStyle?: string }>;
        colors: Record<string, string>;
      }
    ) => void;
  };
}
