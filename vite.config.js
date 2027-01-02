import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))
const SCORE_FILE = resolve(root, 'music/sodium-quay.scrim')

const MUSIC_MANIFEST = {
  version: 1,
  project: {
    slug: 'sodium-quay',
    title: 'Sodium Quay',
    description: 'An on-rails light-gun shooter: walk a frozen container port at night and stop the crew stripping a freighter.',
  },
  tracks: [
    {
      id: 'sodium-quay',
      kind: 'scrim',
      title: 'Sodium Quay Score',
      artist: 'Claude, for Sodium Quay',
      group: 'Adaptive Score',
      where: 'A frozen container port at night, and a firefight in it.',
      url: 'music/sodium-quay.scrim',
      layers: ['Base', 'Heat (Arp & Clanks)', 'Redline (War Drums & Alarm)'],
      cues: [
        { id: 'title', title: 'Title', where: 'The theme, slow, over the wind' },
        { id: 'patrol', title: 'Patrol', where: 'Walking between fights, half time' },
        { id: 'combat', title: 'Combat', where: 'Firefight on the quay' },
        { id: 'boss', title: 'Boss', where: 'Heavy encounter' },
        { id: 'clear', title: 'Stage Clear', where: 'Victory fanfare' },
        { id: 'over', title: 'Game Over', where: 'Fallen on the quay' },
      ],
    },
  ],
}

function exposeMusic() {
  const manifestJson = JSON.stringify(MUSIC_MANIFEST, null, 2) + '\n'
  return {
    name: 'expose-music',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/sodium-quay/music.json' || req.url === '/music.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(manifestJson)
          return
        }
        if (req.url === '/sodium-quay/music/sodium-quay.scrim' || req.url === '/music/sodium-quay.scrim') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(readFileSync(SCORE_FILE, 'utf8'))
          return
        }
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'music/sodium-quay.scrim', source: readFileSync(SCORE_FILE, 'utf8') })
      this.emitFile({ type: 'asset', fileName: 'music.json', source: manifestJson })
    },
  }
}

// Served at https://a403.space/sodium-quay/
export default defineConfig({
  base: '/sodium-quay/',
  plugins: [exposeMusic()],
})
