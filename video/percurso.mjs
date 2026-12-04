// Percorre o aplicativo inteiro com biometria (virtual) e guarda uma foto de cada tela.
import { mkdirSync, writeFileSync } from 'node:fs'
import { abrirChrome, dorme } from './chrome.mjs'
const base = process.argv[2] ?? 'http://localhost:3000', pasta = process.argv[3] ?? 'video/quadros'; mkdirSync(pasta, { recursive: true })
const c = await abrirChrome({ escala: 1 }), tela = async n => { await dorme(450); writeFileSync(`${pasta}/${n}.png`, await c.foto()); const t = await c.js('return document.body.innerText'); const ruins = t.match(/blockchain|carteira|wallet|token|g[aá]s\b|seed|frase secreta|smart|hash|webhook|passkey/gi); console.log(n, ruins ? 'TERMOS TÉCNICOS: ' + ruins : 'ok', await c.js('return document.documentElement.scrollWidth>innerWidth?"ROLA NA HORIZONTAL":""')) }
try {
  await c.ir(base); await c.espera('#bio'); await tela('1-entrada'); await c.toca('#bio'); await c.espera('#v'); await tela('2-valor')
  await c.toca('#ok'); await c.espera('#pagar'); await tela('3-pix'); await c.toca('#pagar'); await c.espera('.passos', 5000); await tela('4-entrega'); await c.espera('#tempo'); await tela('5-recibo')
  await c.toca('#ok'); await c.espera('#resgatar'); await dorme(1500); await tela('6-inicio'); await c.toca('#resgatar'); await tela('7-resgate'); await c.toca('#ok'); await c.espera('.frase'); await tela('8-frase')
  await c.toca('#ok'); await c.espera('#fim'); await tela('9-pago'); await c.toca('#fim'); await c.toca('#celular'); await tela('10-perdi'); await c.toca('#ok'); await c.toca('[data-i="0"]'); await dorme(2500); await c.toca('[data-i="1"]'); await c.espera('#cancelar'); await tela('11-confirmacoes')
  await c.espera('.selo'); await tela('12-celular-novo'); await c.toca('#ok'); await c.toca('#resgatar'); await c.toca('#ok'); await c.toca('#ok'); await c.espera('#fim'); console.log('celular novo resgata: ok')
  await c.js('localStorage.clear()'); await c.ir(base); await c.toca('#volta'); await c.espera('#resgatar'); await dorme(500); console.log('voltar em outro navegador:', (await c.js('return document.querySelector(".saldo").innerText')).replace(/\s+/g, ' '))
} finally { console.log('erros no console:', c.erros); c.fechar() }
