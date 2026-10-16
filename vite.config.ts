import { cpSync } from 'fs';
import { resolve } from 'path';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, configDefaults } from 'vitest/config';
import { PUBLIC_DIR, SPRITE_MOUNTS } from './content/servedPaths';

// Serves the art (content/art at /art/) beside the publicDir. Vite takes one publicDir, so the
// art is mounted by hand: in dev an `/art/x` request is rewritten to the file's own path (which Vite
// already serves raw), and the build copies the tree to dist under its URL prefix.
function serveSprites(): Plugin {
	let root = '.';
	let outDir = 'dist';
	return {
		name: 'serve-sprites',
		configResolved(config) {
			root = config.root;
			outDir = resolve(config.root, config.build.outDir);
		},
		configureServer(server) {
			server.middlewares.use((req, _res, next) => {
				const mount = SPRITE_MOUNTS.find((m) => req.url?.startsWith(m.url));
				if (mount && req.url)
					req.url = `/${mount.dir}/${req.url.slice(mount.url.length)}`;
				next();
			});
		},
		writeBundle() {
			for (const { url, dir } of SPRITE_MOUNTS)
				// The art folders' TODO.txt notes are for the team, not the game.
				cpSync(resolve(root, dir), resolve(outDir, url.slice(1)), {
					recursive: true,
					filter: (src) => !src.endsWith('TODO.txt'),
				});
		},
	};
}

export default defineConfig(() => ({
	root: '.',
	// Relative base so the built app loads over file:// in the NW.js desktop build.
	base: './',
	publicDir: PUBLIC_DIR,
	plugins: [
		serveSprites(),
		VitePWA({
			registerType: 'autoUpdate',
			injectRegister: 'script',
			// The hand-written src/assets/manifest.json stays the manifest (index.html links it).
			manifest: false,
			workbox: {
				// App shell (incl. the 82MB main bundle) is precached; the 200MB of art/sfx/maps/fonts is cached on first fetch instead.
				globPatterns: [
					'**/*.{js,css,html}',
					'favicon.png',
					'apple-touch-icon.png',
					'manifest.json',
				],
				maximumFileSizeToCacheInBytes: 100 * 1024 * 1024,
				runtimeCaching: [
					{
						urlPattern: ({ url, sameOrigin }) =>
							sameOrigin &&
							/\.(png|json|ogg|mp3|wav|woff2?|ttf)$/.test(url.pathname),
						handler: 'CacheFirst',
						options: {
							cacheName: 'game-assets',
							cacheableResponse: { statuses: [0, 200] },
						},
					},
				],
			},
		}),
	],
	test: {
		exclude: [...configDefaults.exclude, '.claude/**'],
		// Warnings first, so the default reporter's failures and summary stay at the very end.
		reporters: ['./src/__tests__/helpers/warningsReporter.ts', 'default'],
	},
	build: {
		outDir: 'dist',
		assetsDir: 'assets',
	},
}));
