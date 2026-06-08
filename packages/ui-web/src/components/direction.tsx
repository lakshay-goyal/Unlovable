'use client';

import { Direction } from 'radix-ui';
import * as React from 'react';

const DirectionProvider = ({
  dir,
  direction,
  children,
}: React.ComponentProps<typeof Direction.DirectionProvider> & {
  direction?: React.ComponentProps<typeof Direction.DirectionProvider>['dir'];
}) => (
    <Direction.DirectionProvider dir={direction ?? dir}>{children}</Direction.DirectionProvider>
  )

const useDirection = Direction.useDirection;

export { DirectionProvider, useDirection };
