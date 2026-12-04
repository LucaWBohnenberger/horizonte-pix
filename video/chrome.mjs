// Dirige um Chrome de verdade, com um leitor de biometria virtual, pelo protocolo de depuração.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let proxima = 9300 + Math.floor(Math.random() * 5000)
export const dorme = ms => new Promise(r => setTimeout(r, ms))
export async function abrirChrome({ largura = 390, altura = 844, escala = 2 } = {}) {
  const porta = proxima++
  const p = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${porta}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cr-'))}`, '--no-first-run', '--hide-scrollbars', '--lang=pt-BR', 'about:blank'], { stdio: 'ignore' })
  let alvo; for (let i = 0; i < 60 && !alvo; i++) { await dorme(200); alvo = await fetch(`http://127.0.0.1:${porta}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null) }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
  let id = 0; const esperas = new Map(), erros = [], ouvintes = {}
  ws.onmessage = m => { const d = JSON.parse(m.data); ouvintes[d.method]?.(d.params); if (d.id) { const [ok, ruim] = esperas.get(d.id); esperas.delete(d.id); d.error ? ruim(new Error(d.error.message)) : ok(d.result) } else if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description) ; else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') erros.push(d.params.entry.text + ' ' + d.params.entry.url) }
  const cdp = (method, params = {}) => new Promise((ok, ruim) => { esperas.set(++id, [ok, ruim]); ws.send(JSON.stringify({ id, method, params })) })
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Log.enable'); await cdp('WebAuthn.enable')
  await cdp('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  await cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: escala, mobile: largura < 600 })
  const js = async e => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value }
  const espera = async (sel, ms = 60000) => { for (const f = Date.now() + ms; Date.now() < f; await dorme(80)) if (await js(`const e=document.querySelector(${JSON.stringify(sel)});return Boolean(e&&!e.disabled&&!e.hidden)`)) return; throw new Error('não apareceu: ' + sel + '\n' + await js('return document.body.innerText')) }
  const toca = async sel => { await espera(sel); await js(`document.querySelector(${JSON.stringify(sel)}).click()`) }
  const foto = async () => Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')
  return { cdp, ao: (evento, f) => { ouvintes[evento] = f }, js, espera, toca, foto, erros, ir: async u => { await cdp('Page.navigate', { url: u }); await dorme(1200) }, fechar: () => { ws.close(); p.kill() } }
}
