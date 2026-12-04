import { readFileSync } from 'node:fs'
import { criarApp, montarChaves } from './app.js'
import { criarRede, derivar } from './rede.js'

export function iniciar(urlBase) {
  const segredo = process.env.SEGREDO
  if (!segredo || segredo.length < 32) throw new Error('Defina SEGREDO (veja .env.example).')
  const { rede: nomeRede, fundo, fabrica, real, modelo } = JSON.parse(readFileSync(new URL('../contratos/implantado.json', import.meta.url), 'utf8'))
  const rede = criarRede({ rede: nomeRede, segredo, enderecos: { fundo, fabrica, real, modelo }, rpc: process.env.RPC_URL || undefined })
  return criarApp({ rede, nomeRede, chaves: montarChaves(segredo, derivar), urlBase })
}
