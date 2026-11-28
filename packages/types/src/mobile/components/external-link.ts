import type { Link, Href } from 'expo-router';
import type { ComponentProps } from 'react';

export type Props = Omit<ComponentProps<typeof Link>, 'href'> & {
  href: Href & string;
};
