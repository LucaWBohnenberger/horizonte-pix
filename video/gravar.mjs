// Grava o vídeo pitch: o aplicativo é real, na rede de teste pública e em velocidade real. Uso: node video/gravar.mjs http://localhost:3000
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { abrirChrome, dorme } from './chrome.mjs'

const base = process.argv[2] ?? 'http://localhost:3000', dir = 'video/quadros'
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] })
const FPS = 25, X264 = ['-r', String(FPS), '-c:v', 'libopenh264', '-b:v', '3500k', '-pix_fmt', 'yuv420p']
const partes = []

// ---------- lâminas ----------
const quadro = await abrirChrome({ largura: 1920, altura: 1080, escala: 1 })
let nl = 0
async function lamina(corpo, classe = '') {
  const html = `<!doctype html><meta charset=utf-8><style>*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;background:#fff;color:#141414;font-family:Ubuntu,system-ui,sans-serif;padding:120px 130px;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
  body.laranja{background:#ff7a1a}h1{font-size:104px;line-height:1.04;letter-spacing:-.03em;max-width:1500px}h2{font-size:72px;line-height:1.1;letter-spacing:-.025em;max-width:1000px}p{font-size:42px;line-height:1.4;margin-top:34px;max-width:1400px;color:#444}.laranja p{color:#141414}.lado p{max-width:900px}.lado{justify-content:center}.faixa{width:130px;height:14px;background:#ff7a1a;margin-bottom:40px;border-radius:7px}ul{margin-top:40px;padding:0;list-style:none}li{font-size:42px;line-height:1.35;margin-top:22px;max-width:1500px;padding-left:50px;position:relative}li:before{content:"";position:absolute;left:0;top:18px;width:22px;height:22px;border-radius:50%;background:#ff7a1a}</style><body class="${classe}">${corpo}`
  await quadro.cdp('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) }); await dorme(350)
  const f = `${dir}/lamina${nl++}.png`; writeFileSync(f, await quadro.foto()); return f
}
async function parada(seg, corpo, classe) { const f = await lamina(corpo, classe), v = `${dir}/p${partes.length}.mp4`; ff('-loop', '1', '-t', String(seg), '-i', f, '-vf', `fade=in:0:8,fade=out:st=${seg - 0.3}:d=0.3`, ...X264, v); partes.push(v) }
const legenda = (t, p) => lamina(`<div class=faixa></div><h2>${t}</h2><p>${p}</p>`, 'lado')

// ---------- gravação ao vivo ----------
async function aoVivo(c, { largura, altura, x }, roteiro, cronometro) {
  const fotos = [], falas = []; let rodando = true, ini = Date.now(), zero = null, fim = null
  const t = () => (Date.now() - ini) / 1000
  const laco = (async () => { while (rodando) { const q = t(), f = `${dir}/s${partes.length}-${String(fotos.length).padStart(4, '0')}.png`; writeFileSync(f, await c.foto()); fotos.push({ q, f }) } })()
  await roteiro({ fala: async (a, b) => { const f = await legenda(a, b); falas.push({ q: falas.length ? t() : 0, f }) }, comecar: () => { zero = t() }, terminar: () => { fim = t() } })
  const total = t(); rodando = false; await laco
  const lista = (l, n) => { const arq = `${dir}/${n}.txt`; writeFileSync(arq, l.map((e, i) => `file '${e.f.split('/').pop()}'\nduration ${Math.max(0.02, (l[i + 1]?.q ?? total) - e.q).toFixed(3)}`).join('\n') + `\nfile '${l.at(-1).f.split('/').pop()}'\n`); return arq }
  const k = partes.length, v = `${dir}/p${k}.mp4`
  const relogio = cronometro ? `,drawtext=font='Ubuntu Mono':fontsize=120:fontcolor=0x141414:x=130:y=120:text='%{eif\\:max(0\\,min(t\\,${fim.toFixed(2)})-${zero.toFixed(2)})\\:d\\:2} s'` : ''
  ff('-f', 'concat', '-safe', '0', '-i', lista(falas, `f${k}`), '-f', 'concat', '-safe', '0', '-i', lista(fotos, `c${k}`), '-filter_complex', `[0:v]fps=${FPS}[b];[1:v]fps=${FPS},scale=${largura}:${altura},pad=iw+6:ih+6:3:3:color=0xdddddd[c];[b][c]overlay=${x}:(H-h)/2${relogio}[v]`, '-map', '[v]', '-t', total.toFixed(2), ...X264, v)
  partes.push(v); console.log(`trecho ${k}: ${total.toFixed(1)} s, ${fotos.length} quadros` + (cronometro ? `, jornada ${(fim - zero).toFixed(1)} s` : ''))
}
const FONE = { largura: 462, altura: 1000, x: 1290 }
const fone = await abrirChrome({ escala: 1.5 })
await fone.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('click',e=>{const r=e.target.getBoundingClientRect(),d=document.createElement('div');d.style.cssText='position:fixed;z-index:99;pointer-events:none;width:56px;height:56px;border-radius:50%;background:#14141455;left:'+(r.left+r.width/2-28)+'px;top:'+(r.top+r.height/2-28)+'px';document.body.append(d);setTimeout(()=>d.remove(),450)},true)` })
const toca = async (s, ler = 0) => { await fone.espera(s); await dorme(ler); await fone.toca(s) }

try {
  await parada(8, '<h1>Para ter uma cota digital, pedem 12 palavras secretas.</h1><p>Um cliente de 55 anos, que nunca instalou nada disso, para no primeiro passo.</p>')
  await parada(7, '<h1>E se fosse só um Pix?</h1><p>Horizonte: entre, pague e receba sua cota. O controle continua com você.</p>', 'laranja')

  await fone.ir(base); await fone.espera('#bio')
  await aoVivo(fone, FONE, async ({ fala, comecar, terminar }) => {
    await fala('Sem cortes. O relógio começa no primeiro toque.', 'Aplicativo real, em uma rede de teste pública.'); await dorme(3000)
    comecar(); await fone.toca('#bio'); await fone.espera('#v'); await fala('Biometria no lugar da senha.', 'A conta da pessoa nasce por trás, enquanto ela escolhe o valor.')
    await toca('#ok', 4500); await fone.espera('#pagar'); await fala('Um Pix, como qualquer outro.', 'Aqui ele é simulado. Nenhum dinheiro é real.')
    await toca('#pagar', 5000); await fone.espera('#tempo'); terminar(); await fala('Cotas entregues e recibo na mão.', 'Esta tela só aparece depois que o registro público confirma a entrega.'); await dorme(6500)
  }, true)

  await fone.toca('#ok'); await fone.espera('#resgatar'); await dorme(1500)
  await aoVivo(fone, FONE, async ({ fala }) => {
    await fala('A tecnologia some. A decisão, não.', 'Para resgatar, a pessoa lê uma frase e autoriza.'); await toca('#resgatar', 2500); await toca('#ok', 2500); await fone.espera('.frase')
    await fala('Quem escreve a frase é o contrato.', 'Ela faz parte da assinatura. Se uma tela mostrar outra coisa, a autorização não vale e nada se move.'); await toca('#ok', 9000); await fone.espera('#fim')
    await fala('O dinheiro só sai depois de cinco conferências.', 'Dono, cadastro, preço, cofre e registro. Repetir o pedido não paga duas vezes.'); await dorme(7500)
  })

  await fone.toca('#fim'); await fone.espera('#celular')
  await aoVivo(fone, FONE, async ({ fala }) => {
    await fala('E se perder o celular?', 'Duas de três pessoas de confiança confirmam.'); await toca('#celular', 1500); await toca('#ok', 3500); await toca('[data-i="0"]', 1500); await dorme(1800); await toca('[data-i="2"]'); await fone.espera('#cancelar')
    await fala('Há uma espera de segurança.', 'O dono pode cancelar uma troca que não pediu. Nem o site consegue trocar o acesso sozinho.'); await fone.espera('.selo')
    await fala('As cotas continuam com ela.', 'O celular antigo não autoriza mais nada.'); await dorme(4500)
  })

  const mesa = await abrirChrome({ largura: 900, altura: 1000, escala: 1 }); await mesa.ir(base + '/provas'); await dorme(2500)
  await aoVivo(mesa, { largura: 900, altura: 1000, x: 960 }, async ({ fala }) => {
    const curta = (a, b) => fala(`<span style="display:block;max-width:760px;font-size:64px">${a}</span>`, `<span style="display:block;max-width:740px">${b}</span>`)
    await curta('O mesmo pagamento nunca vira duas cotas.', 'Aviso repetido, aviso falso, cinco avisos juntos, servidor reiniciado, rede fora do ar.'); await dorme(4500); await mesa.toca('#rodar')
    await curta('Qualquer pessoa roda os testes, ao vivo.', 'Quem lembra do pagamento é o contrato. O servidor pode perder a memória.'); await mesa.espera('#saida table', 90000)
    await mesa.js(`document.querySelector('#saida').scrollIntoView({behavior:'smooth'})`); await curta('Dez situações. Nenhuma cota a mais.', 'E toda cota emitida tem o valor correspondente no cofre de teste.'); await dorme(8500)
  })
  mesa.fechar()

  await parada(10, '<div class=faixa></div><h2>O que é real e o que é simulado</h2><ul><li>Real: contratos publicados e verificados em rede de teste, assinatura, recuperação e testes.</li><li>Simulado: o Pix, o banco, o cadastro e os reais. Neste vídeo, o leitor de biometria é virtual e os toques são automáticos.</li><li>Próximo passo: um provedor Pix e uma custódia de verdade no lugar dos simulados.</li></ul>')
  await parada(7, '<h1>Investir pode ser simples como um Pix.</h1><p>Horizonte. Desafio 8, Hacklab Glina 2026. Cenário fictício.</p>', 'laranja')

  writeFileSync(`${dir}/tudo.txt`, partes.map(p => `file '${p.split('/').pop()}'`).join('\n'))
  ff('-f', 'concat', '-safe', '0', '-i', `${dir}/tudo.txt`, '-c', 'copy', '-movflags', '+faststart', 'public/pitch.mp4')
  console.log(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size', '-of', 'csv=p=0', 'public/pitch.mp4']).toString())
} finally { fone.fechar(); quadro.fechar() }
