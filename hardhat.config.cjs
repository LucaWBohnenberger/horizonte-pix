// Usado só como rede local para os testes. Quem compila é scripts/compilar.mjs.
module.exports = { solidity: '0.8.30', networks: { hardhat: { chainId: 31337, hardfork: 'cancun', blockGasLimit: 60_000_000 } } }
