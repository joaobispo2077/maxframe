import type { CSSProperties } from 'react';

import { Box, Button } from '@chakra-ui/react';

export type TitleBarInset = {
  height: number;
  padLeft: number;
  padRight: number;
};

type TitleBarProps = TitleBarInset;

const WINDOW_BUTTONS = [
  { action: 'minimize', label: 'Minimize window', icon: 'M1 8h10' },
  {
    action: 'toggleMaximize',
    label: 'Maximize or restore window',
    icon: 'M1 1h10v10H1z',
  },
  { action: 'close', label: 'Close window', icon: 'm1 1 10 10M11 1 1 11' },
] as const;

export function TitleBar({ height, padLeft, padRight }: TitleBarProps) {
  if (height <= 0) {
    return null;
  }

  const controls = window.maxframeApi?.windowControls;
  const dragStyle: CSSProperties & { WebkitAppRegion?: 'drag' | 'no-drag' } = {
    WebkitAppRegion: controls ? undefined : 'drag',
    userSelect: 'none',
  };

  return (
    <Box
      data-testid="title-bar-drag-region"
      position="fixed"
      top={0}
      left={0}
      right={0}
      zIndex={100}
      h={`${height}px`}
      pl={`${padLeft}px`}
      pr={`${padRight}px`}
      bg="surface.canvas"
      display="flex"
      justifyContent="flex-end"
      style={dragStyle}
      onMouseDown={(event) => {
        if (
          !controls ||
          event.button !== 0 ||
          event.target !== event.currentTarget
        ) {
          return;
        }

        if (event.detail === 2) {
          void controls.toggleMaximize();
        } else {
          void controls.startDragging();
        }
      }}
    >
      {controls &&
        WINDOW_BUTTONS.map(({ action, label, icon }) => (
          <Button
            key={action}
            type="button"
            aria-label={label}
            title={label}
            variant="ghost"
            size="sm"
            h="full"
            w="46px"
            borderRadius="0"
            onClick={() => void controls[action]()}
            _hover={
              action === 'close' ? { bg: 'red.600', color: 'white' } : undefined
            }
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d={icon} fill="none" stroke="currentColor" />
            </svg>
          </Button>
        ))}
    </Box>
  );
}
