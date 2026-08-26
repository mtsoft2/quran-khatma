// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Keep in sync with SITE.url in src/config/site.ts
  site: 'https://fx-toolkit.pages.dev',
  // SSR by default: pages that carry a monetisation slot MUST be server-rendered
  // so the country decision happens before any HTML is sent. Static pages opt in
  // individually with `export const prerender = true`.
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss()] },
});
