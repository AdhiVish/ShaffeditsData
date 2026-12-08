// Static hosts (GitHub Pages, Amplify, S3) serve 404.html for unknown paths:
// make it the app, so /login, /owner and /forgot open on reload too.
import { copyFileSync } from 'node:fs'
copyFileSync('dist/index.html', 'dist/404.html')
