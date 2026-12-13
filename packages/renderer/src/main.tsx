import { StrictMode } from 'react';

import { ChakraProvider } from '@chakra-ui/react';
import { createRoot } from 'react-dom/client';

import App from './App.tsx';
import { installTauriApi } from './lib/tauriApi';
import { maxframeSystem } from './theme/maxframeTheme';

installTauriApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ChakraProvider value={maxframeSystem}>
      <App />
    </ChakraProvider>
  </StrictMode>,
);
