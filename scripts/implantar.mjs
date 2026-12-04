// Publica os contratos na rede de teste e pede a verificação pública do código-fonte.
import { readFileSync, writeFileSync } from 'node:fs'
import { criarRede } from '../src/rede.js'

const rede = criarRede({ rede: 'tempo', segredo: process.env.SEGREDO })
const r = await rede.implantar()
writeFileSync(new URL('../contratos/implantado.json', import.meta.url), JSON.stringify({ rede: 'tempo', ...r }, null, 2) + '\n')
console.log(r)
const stdJsonInput = JSON.parse(readFileSync(new URL('../contratos/entrada-padrao.json', import.meta.url), 'utf8'))
const { solc } = JSON.parse(readFileSync(new URL('../contratos/compilado.json', import.meta.url), 'utf8'))
for (const [nome, endereco] of [['FundoHorizonte', r.fundo], ['Fabrica', r.fabrica], ['RealDeTeste', r.real], ['Conta', r.modelo]]) {
  const v = await fetch(`https://contracts.tempo.xyz/v2/verify/${rede.info.id}/${endereco}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stdJsonInput, compilerVersion: solc.replace('.Emscripten.clang', ''), contractIdentifier: `contratos/${nome}.sol:${nome}` }) })
  console.log(nome, v.status, (await v.text()).slice(0, 200))
}
