// Compila os contratos e grava ABI + bytecode em contratos/compilado.json (usado pelo servidor e pelos testes).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import solc from 'solc'

const raiz = new URL('..', import.meta.url).pathname
const sources = {}
for (const f of readdirSync(raiz + 'contratos').filter(f => f.endsWith('.sol'))) sources['contratos/' + f] = { content: readFileSync(raiz + 'contratos/' + f, 'utf8') }
const entrada = { language: 'Solidity', sources, settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } }
const usados = {}
const saida = JSON.parse(solc.compile(JSON.stringify(entrada), {
  import: p => { const contents = readFileSync(raiz + 'node_modules/' + p, 'utf8'); usados[p] = { content: contents }; return { contents } },
}))
for (const e of saida.errors ?? []) console.log(e.formattedMessage)
if (saida.errors?.some(e => e.severity === 'error')) process.exit(1)
const contratos = {}
for (const n of ['RealDeTeste', 'FundoHorizonte', 'Conta', 'Fabrica']) {
  const c = saida.contracts[`contratos/${n}.sol`][n]
  contratos[n] = { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }
  console.log(n, c.evm.bytecode.object.length / 2, 'bytes')
}
writeFileSync(raiz + 'contratos/compilado.json', JSON.stringify({ solc: solc.version(), contratos }))
writeFileSync(raiz + 'contratos/entrada-padrao.json', JSON.stringify({ ...entrada, sources: { ...sources, ...usados } })) // para verificação pública
