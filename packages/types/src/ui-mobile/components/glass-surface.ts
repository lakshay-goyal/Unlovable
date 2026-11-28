import type { ViewProps } from 'react-native';

export type GlassSurfaceProps = ViewProps & {
  tone?: 'light' | 'warm' | 'dark';
};
