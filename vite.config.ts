import path from 'path';
import { loadEnv } from 'vite';
// `vitest/config` re-exports Vite's `defineConfig` with the `test` key typed.
// Keep the test config here rather than in a separate vitest.config.ts: a
// standalone Vitest config replaces this file instead of merging with it,
// which would drop the `@` alias and the React plugin.
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: true,
      proxy: {
        '/api': {
          target: 'http://localhost:3005',
          changeOrigin: true,
        },
      },
    },
    plugins: [react()],
    define: {
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              // React core — match exact package names to avoid catching react-* packages
              if (id.includes('/react-dom/') || id.match(/\/react\//) || id.includes('/scheduler/')) {
                return 'vendor-react';
              }
              if (id.includes('supabase')) {
                return 'vendor-supabase';
              }
              if (id.includes('three')) {
                return 'vendor-3d';
              }
              if (id.includes('framer-motion') || id.includes('/motion/')) {
                return 'vendor-motion';
              }
              return 'vendor-core';
            }
          }
        }
      }
    },
    test: {
      // Agent worktrees under .claude/worktrees/ each hold a full copy of
      // tests/, so without this Vitest collects every suite once per worktree
      // at whatever revision that worktree is parked on — inflating counts and
      // letting a stale branch fail CI for reasons unrelated to this one.
      // Spread the defaults rather than restating them: Vitest 4 trimmed its
      // built-in list, and hardcoding an older one would re-add stale entries.
      exclude: [...configDefaults.exclude, '**/.claude/worktrees/**'],
    }
  };
});
