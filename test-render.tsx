import React from 'react';
import { renderToString } from 'react-dom/server';
import App from './src/App.tsx';

try {
  const html = renderToString(<App />);
  console.log("Rendered successfully");
} catch (e) {
  console.error("Render error:", e);
}
