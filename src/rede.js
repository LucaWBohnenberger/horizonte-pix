// Conversa com a blockchain de teste. Nenhuma tela do usuário vê isto.
import { readFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, getContractAddress, http, keccak256, toBytes, stringToHex, BaseError, ContractFunctionRevertedError } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

export const compilado = JSON.parse(readFileSync(new URL('../contratos/compilado.json', import.meta.url), 'utf8')).contratos
// Um contrato pode repassar o erro de outro, então todos conhecem todos os erros.
const erros = [...new Map(Object.values(compilado).flatMap(c => c.abi).filter(i => i.type === 'error').map(i => [i.name, i])).values()]
export const abi = Object.fromEntries(Object.entries(compilado).map(([n, c]) => [n, [...c.abi.filter(i => i.type !== 'error'), ...erros]]))
const PATH_USD = '0x20c0000000000000000000000000000000000000' // moeda de teste que paga a taxa nesta rede

export const REDES = {
  tempo: { id: 42431, nome: 'Tempo Moderato (rede de teste)', rpc: 'https://rpc.moderato.tempo.xyz', explorador: 'https://explore.testnet.tempo.xyz' },
  local: { id: 31337, nome: 'Rede local de testes', rpc: 'http://127.0.0.1:8545', explorador: null },
}

export class RedeIndisponivel extends Error {}

export function nomeDoErro(e) {
  if (!(e instanceof BaseError)) return null
  return e.walk(x => x instanceof ContractFunctionRevertedError)?.data?.errorName ?? null
}

/** Cada função tem a própria chave, derivada de um único segredo que fica fora do código. */
export const derivar = (segredo, papel) => keccak256(toBytes(`${papel}:${segredo}`))

export function criarRede({ rede = 'tempo', segredo, enderecos, rpc }) {
  const info = REDES[rede]
  const url = rpc ?? info.rpc
  const chain = defineChain({ id: info.id, name: info.nome, nativeCurrency: { name: 'USD', symbol: 'USD', decimals: 18 }, rpcUrls: { default: { http: [url] } } })
  const transport = http(url, { timeout: 12_000, retryCount: 1 })
  const leitura = createPublicClient({ chain, transport, pollingInterval: 250 })
  const contas = Object.fromEntries(['gestor', 'operador', 'verificador'].map(p => [p, privateKeyToAccount(derivar(segredo, p))]))
  const carteiras = Object.fromEntries(Object.entries(contas).map(([p, account]) => [p, createWalletClient({ account, chain, transport })]))
  const filas = {}

  async function abastecer(papel) { // faucet oficial desta rede de teste
    if (rede !== 'tempo') return
    const address = contas[papel].address
    const saldo = await leitura.readContract({ address: PATH_USD, abi: [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] }], functionName: 'balanceOf', args: [address] })
    if (saldo > 5_000_000n) return
    await leitura.request({ method: 'tempo_fundAddress', params: [address] })
    await new Promise(r => setTimeout(r, 3000))
  }

  /** Uma transação por vez em cada chave. Só volta quando a rede confirmou. */
  function enviar(papel, contrato, endereco, functionName, args) {
    const tarefa = async () => {
      for (let tentativa = 0; ; tentativa++) {
        try {
          const { request } = await leitura.simulateContract({ address: endereco, abi: abi[contrato], functionName, args, account: contas[papel] })
          const hash = await carteiras[papel].writeContract(request)
          const recibo = await leitura.waitForTransactionReceipt({ hash, timeout: 30_000 })
          if (recibo.status !== 'success') throw new Error('transacao_rejeitada')
          return { hash, recibo }
        } catch (e) {
          if (nomeDoErro(e) || e.message === 'transacao_rejeitada') throw e
          const texto = String(e.details ?? e.shortMessage ?? e.message)
          if (tentativa < 3 && /nonce|replacement|already known|underpriced/i.test(texto)) { await new Promise(r => setTimeout(r, 300 * (tentativa + 1))); continue }
          if (tentativa < 1 && /insufficient|fee token|balance/i.test(texto)) { await abastecer(papel); continue }
          throw new RedeIndisponivel(texto, { cause: e })
        }
      }
    }
    const vez = (filas[papel] ?? Promise.resolve()).then(tarefa, tarefa)
    filas[papel] = vez.catch(() => {})
    return vez
  }

  async function ler(contrato, endereco, functionName, args = [], extra = {}) {
    try { return await leitura.readContract({ address: endereco, abi: abi[contrato], functionName, args, ...extra }) }
    catch (e) { if (nomeDoErro(e)) throw e; throw new RedeIndisponivel(e.shortMessage ?? e.message, { cause: e }) }
  }

  async function implantar({ preco = 1000n, limite = 100_000n, espera = 15n } = {}) {
    for (const p of Object.keys(contas)) await abastecer(p)
    const publicar = async (nome, args) => {
      const data = encodeDeployData({ abi: abi[nome], bytecode: compilado[nome].bytecode, args })
      const hash = await carteiras.gestor.sendTransaction({ data })
      const r = await leitura.waitForTransactionReceipt({ hash, timeout: 60_000 })
      if (r.status !== 'success') throw new Error('falhou ao publicar ' + nome)
      return { endereco: r.contractAddress, hash, bloco: Number(r.blockNumber), gas: Number(r.gasUsed) }
    }
    const fundo = await publicar('FundoHorizonte', [contas.operador.address, contas.verificador.address, preco])
    const fabrica = await publicar('Fabrica', [fundo.endereco, contas.operador.address, limite, espera])
    await enviar('gestor', 'FundoHorizonte', fundo.endereco, 'definirFabrica', [fabrica.endereco])
    api.enderecos = { fundo: fundo.endereco, fabrica: fabrica.endereco, real: await ler('FundoHorizonte', fundo.endereco, 'real'), modelo: await ler('Fabrica', fabrica.endereco, 'modelo') }
    return { ...api.enderecos, bloco: fundo.bloco, publicacao: { fundo, fabrica } }
  }

  const api = { info, leitura, contas, enderecos, enviar, ler, implantar, abastecer, explorar: (tipo, v) => info.explorador && `${info.explorador}/${tipo}/${v}` }
  return api
}
