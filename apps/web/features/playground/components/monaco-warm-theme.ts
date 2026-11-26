/**
 * Minimal structural slice of the Monaco API we touch, so this helper stays
 * type-safe even where `monaco-editor` types are not resolvable.
 */
interface MonacoThemeApi {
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

export const MONACO_WARM_THEME = 'unlovable-warm';

/**
 * Warm light Monaco theme. Monaco only accepts literal hex values, so these
 * mirror the `@theme` tokens in packages/ui-web (paper, cream, line, ink,
 * coral, sky, sage, lilac, sun).
 */
export const defineMonacoWarmTheme = (monaco: MonacoThemeApi): void => {
  monaco.editor.defineTheme(MONACO_WARM_THEME, {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '9a8f85', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'e8532a' },
      { token: 'string', foreground: '5f9a4a' },
      { token: 'number', foreground: '7a5fd6' },
      { token: 'regexp', foreground: '7a5fd6' },
      { token: 'type', foreground: '3f86d4' },
      { token: 'type.identifier', foreground: '3f86d4' },
      { token: 'tag', foreground: 'e8532a' },
      { token: 'attribute.name', foreground: '3f86d4' },
      { token: 'attribute.value', foreground: '5f9a4a' },
      { token: 'delimiter', foreground: '5e544c' },
      { token: 'identifier', foreground: '2b2420' },
    ],
    colors: {
      'editor.background': '#fffdf9',
      'editor.foreground': '#2b2420',
      'editor.lineHighlightBackground': '#fbf6ee',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#ffe3d6',
      'editor.inactiveSelectionBackground': '#ffe3d699',
      'editorCursor.foreground': '#ff6a3d',
      'editorLineNumber.foreground': '#cfc3b4',
      'editorLineNumber.activeForeground': '#9a8f85',
      'editorIndentGuide.background1': '#f3ebdf',
      'editorIndentGuide.activeBackground1': '#ece2d3',
      'editorWidget.background': '#fffdf9',
      'editorWidget.border': '#ece2d3',
      'scrollbarSlider.background': '#ece2d380',
      'scrollbarSlider.hoverBackground': '#ece2d3cc',
      'scrollbarSlider.activeBackground': '#ece2d3',
      'editorGutter.background': '#fffdf9',
    },
  });
};
