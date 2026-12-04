// 1º passo do vídeo: grava as cenas do aplicativo real, em velocidade real, na rede de teste pública.
// Uso: node video/gravar.mjs http://localhost:3000
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { abrirChrome, dorme } from './chrome.mjs'

const base = process.argv[2] ?? 'http://localhost:3000', dir = 'video/quadros'
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const cenas = {}
// O filme apresenta o produto. Os avisos de ambiente de teste ficam no aplicativo, na página do vídeo e no README.
const limpo = c => c.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded',()=>{const s=new CSSStyleSheet();s.replaceSync('.ambiente{display:none!important}#saida~*{display:none}'+(location.pathname=='/provas'?'body{min-height:1700px}':'')+'');document.adoptedStyleSheets=[s]})` })

async function filmar(c, nome, largura, altura, roteiro) {
  const quadros = [], marcas = []; mkdirSync(`${dir}/${nome}`, { recursive: true })
  let zero; const agora = () => Date.now() / 1000 - zero
  const guardar = (t, dados) => { const f = `${nome}/${String(quadros.length).padStart(4, '0')}.jpg`; writeFileSync(`${dir}/${f}`, Buffer.from(dados, 'base64')); quadros.push({ t: Math.max(0, t), f }) }
  zero = Date.now() / 1000
  let gravando = true
  const laco = (async () => { while (gravando) { const t = agora(), r = await c.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true }); guardar(t, r.data) } })()
  const marca = (n, extra = {}) => marcas.push({ n, t: agora(), ...extra })
  const toca = async (sel, ler = 0, n = 'toque') => {
    await c.espera(sel); await dorme(ler)
    const p = await c.js(`const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}`)
    marca(n, { toque: true, x: p.x / largura, y: p.y / altura }); await dorme(130); await c.toca(sel)
  }
  await roteiro({ marca, toca, espera: c.espera, js: c.js })
  const dur = agora(); gravando = false; await laco
  cenas[nome] = { largura, altura, dur, quadros, marcas }
  console.log(nome, dur.toFixed(1) + ' s', (quadros.length / dur).toFixed(0) + ' quadros/s')
}

const fone = await abrirChrome({ escala: 2 })
try {
  await limpo(fone); await fone.ir(base); await fone.espera('#bio'); await dorme(500)
  await filmar(fone, 'jornada', 390, 844, async ({ marca, toca, espera, js }) => {
    await dorme(2200); await toca('#bio', 0, 'inicio'); await espera('#v'); marca('valor'); await toca('#ok', 3600); await espera('#pagar'); marca('pix')
    await toca('#pagar', 3800, 'pagar'); marca('entrega'); await espera('#tempo'); marca('recibo')
    await dorme(7800)
  })
  await fone.toca('#ok'); await fone.espera('#resgatar'); await dorme(1500)
  await filmar(fone, 'resgate', 390, 844, async ({ marca, toca, espera }) => {
    await toca('#resgatar', 1800); await espera('#v'); marca('limite'); await toca('#ok', 4200); await espera('.frase'); marca('frase'); await toca('#ok', 8500, 'autorizar'); await espera('#fim'); marca('pago'); await dorme(3800); await toca('summary', 0, 'auditoria'); await dorme(5500)
  })
  await fone.toca('#fim'); await fone.espera('#celular'); await dorme(1200)
  await filmar(fone, 'celular', 390, 844, async ({ marca, toca, espera }) => {
    await toca('#celular', 1000); await toca('#ok', 2600); await toca('[data-i="0"]', 900); await dorme(2200); await toca('[data-i="2"]'); await espera('#cancelar'); await dorme(1800); marca('espera'); await espera('.selo'); marca('pronto'); await dorme(4200)
  })
  await fone.toca('#ok'); await fone.espera('#celular'); await dorme(1200); await fone.toca('#celular'); await fone.toca('#ok'); await fone.toca('[data-i="0"]'); await dorme(2500); await fone.toca('[data-i="1"]'); await fone.espera('#cancelar')
  await filmar(fone, 'cancelar', 390, 844, async ({ marca, toca, espera, js }) => {
    await dorme(600); await toca('#cancelar', 2800); for (let i = 0; i < 400 && !await js("return document.body.innerText.includes('Troca cancelada')"); i++) await dorme(80); marca('cancelada'); await dorme(5000)
  })
  const mesa = await abrirChrome({ largura: 860, altura: 900, escala: 1.5 }); await limpo(mesa); await mesa.ir(base + '/provas'); await dorme(2500)
  await filmar(mesa, 'provas', 860, 900, async ({ marca, toca, espera, js }) => {
    await toca('#rodar', 2000); await dorme(600); marca('rodando'); await espera('#saida table', 90000); marca('tabela'); await dorme(500)
    await js(`document.querySelector('#saida').scrollIntoView({behavior:'smooth'})`); await dorme(7500)
  })
  mesa.fechar()
  writeFileSync(`${dir}/cenas.js`, 'window.CENAS=' + JSON.stringify(cenas))
} finally { fone.fechar() }
