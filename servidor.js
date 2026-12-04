import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { iniciar } from './src/iniciar.js'
import { tratarHttp } from './src/app.js'

const porta = Number(process.env.PORT ?? 3000), pasta = new URL('public/', import.meta.url).pathname
const app = iniciar(() => `http://127.0.0.1:${porta}`)
const { headers } = JSON.parse(await readFile(new URL('vercel.json', import.meta.url), 'utf8'))
const seguranca = Object.fromEntries(headers[0].headers.map(h => [h.key, h.value]))
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.vtt': 'text/vtt' }

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x')
  if (/^\/(api|banco|webhook|custodia)\//.test(pathname)) return tratarHttp(app, req, res)
  let alvo = normalize(decodeURIComponent(pathname)); if (alvo.endsWith('/')) alvo += 'index.html'; if (!extname(alvo)) alvo += '.html'
  try { const d = await readFile(join(pasta, alvo)); res.writeHead(200, { ...seguranca, 'content-type': tipos[extname(alvo)] ?? 'application/octet-stream' }); res.end(d) }
  catch { res.writeHead(404, seguranca); res.end('Não encontrado') }
}).listen(porta, () => console.log(`Aberto em http://localhost:${porta}`))
