// 2º passo do vídeo: desenha o palco quadro a quadro, sintetiza a trilha e junta tudo em public/pitch.mp4.
// Uso: node video/montar.mjs            monta o vídeo inteiro
//      node video/montar.mjs 3 21 90.5  só fotografa esses segundos, para conferir
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { abrirChrome } from './chrome.mjs'

const FPS = 30, dir = 'video/quadros', pagina = 'file://' + process.cwd() + '/video/palco.html', fotos = process.argv.slice(2).map(Number)
const palco = async () => { const c = await abrirChrome({ largura: 1920, altura: 1080, escala: 1 }); await c.ir(pagina); await c.js('await document.fonts.ready'); return c }
const quadro = async (c, t, format = 'jpeg') => { await c.js(`await desenhar(${t})`); return Buffer.from((await c.cdp('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 95 } : {}) })).data, 'base64') }

if (fotos.length) {
  const c = await palco(); mkdirSync(`${dir}/conferir`, { recursive: true })
  for (const t of fotos) writeFileSync(`${dir}/conferir/${String(t).padStart(6, '0')}.png`, await quadro(c, t, 'png'))
  if (c.erros.length) console.log(c.erros); c.fechar()
} else {
  const N = 8, cs = await Promise.all(Array.from({ length: N }, palco)), ev = await cs[0].js('return EVENTOS'), total = ev.dur * FPS, parte = Math.ceil(total / N)
  writeFileSync(`${dir}/eventos.json`, JSON.stringify(ev)); writeFileSync('public/capa.png', await quadro(cs[0], 19, 'png'))
  execFileSync('python3', ['video/trilha.py', `${dir}/eventos.json`, `${dir}/trilha.wav`], { stdio: 'inherit' })
  await Promise.all(cs.map(async (c, n) => {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int', '-c:v', 'ffv1', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', `${dir}/parte${n}.mkv`], { stdio: ['pipe', 'inherit', 'inherit'] })
    for (let i = n * parte; i < Math.min(total, (n + 1) * parte); i++) if (!ff.stdin.write(await quadro(c, i / FPS))) await new Promise(r => ff.stdin.once('drain', r))
    ff.stdin.end(); await new Promise(r => ff.on('close', r)); if (c.erros.length) console.log(c.erros); c.fechar()
  }))
  writeFileSync(`${dir}/partes.txt`, cs.map((_, n) => `file 'parte${n}.mkv'\n`).join(''))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${dir}/partes.txt`, '-i', `${dir}/trilha.wav`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libopenh264', '-b:v', '2000k', '-maxrate', '6000k', '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', 'public/pitch.mp4'], { stdio: 'inherit' })
  console.log(`jornada ${ev.jornada.toFixed(1)} s`, execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size', '-of', 'csv=p=0', 'public/pitch.mp4']).toString())
}
process.exit(0)
