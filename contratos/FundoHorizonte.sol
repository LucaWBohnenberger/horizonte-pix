// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {RealDeTeste} from "./RealDeTeste.sol";

/// FICTÍCIO. Cotas da Estrutura Horizonte, só para rede de teste.
/// Regra central: cada pagamento (txid) gera cotas no máximo uma vez, e toda cota em circulação tem
/// o valor correspondente no cofre. Quem garante isso é este contrato, não a memória do servidor.
contract FundoHorizonte is ERC20 {
    enum Estado { Inexistente, Pedido, Pago }

    struct Compra { address conta; uint96 centavos; uint128 cotas; uint64 preco; uint64 quando; }
    struct Resgate { address conta; uint96 centavos; uint128 cotas; uint64 preco; Estado estado; bytes32 ordem; }

    uint256 public constant LIMITE_POR_COMPRA = 5_000_00; // R$ 5.000,00

    RealDeTeste public immutable real;
    address public immutable gestor;
    address public immutable operador; // só entrega cotas de Pix confirmado
    address public immutable verificador; // só marca como pago um resgate que o cotista assinou
    address public fabrica; // só ela habilita contas novas

    uint256 public preco; // centavos por cota inteira
    uint256 public totalResgates;

    mapping(bytes32 txid => Compra) private _compras;
    mapping(uint256 id => Resgate) private _resgates;
    mapping(address => bool) public elegivel;

    event ContaHabilitada(address indexed conta);
    event CompraLiquidada(bytes32 indexed txid, address indexed conta, uint256 centavos, uint256 cotas, uint256 preco);
    event ResgatePedido(uint256 indexed id, address indexed conta, uint256 cotas, uint256 centavos, uint256 preco);
    event ResgatePago(uint256 indexed id, address indexed conta, bytes32 indexed ordem, uint256 centavos);
    event PrecoAlterado(uint256 anterior, uint256 novo, uint256 reforco);

    error SemPermissao();
    error PagamentoJaProcessado(bytes32 txid);
    error ContaNaoHabilitada(address conta);
    error ValorInvalido();
    error ResgateNaoPendente(uint256 id);
    error SemLastro();

    modifier somente(address quem) {
        if (msg.sender != quem) revert SemPermissao();
        _;
    }

    constructor(address operador_, address verificador_, uint256 preco_) ERC20("Cota Horizonte (FICTICIO)", "HORIZ") {
        gestor = msg.sender;
        operador = operador_;
        verificador = verificador_;
        preco = preco_;
        real = new RealDeTeste(address(this));
    }

    /// Duas casas: 100 unidades = 1 cota.
    function decimals() public pure override returns (uint8) {
        return 2;
    }

    function definirFabrica(address fabrica_) external somente(gestor) {
        if (fabrica != address(0)) revert SemPermissao(); // só uma vez
        fabrica = fabrica_;
    }

    function habilitar(address conta) external somente(fabrica) {
        elegivel[conta] = true;
        emit ContaHabilitada(conta);
    }

    /// O dinheiro de teste entra no cofre e as cotas saem para a pessoa na MESMA transação, ou nada acontece.
    function comprar(bytes32 txid, address conta, uint256 centavos) external somente(operador) returns (uint256 cotas) {
        if (_compras[txid].conta != address(0)) revert PagamentoJaProcessado(txid);
        if (!elegivel[conta]) revert ContaNaoHabilitada(conta);
        if (centavos == 0 || centavos > LIMITE_POR_COMPRA || (centavos * 100) % preco != 0) revert ValorInvalido();
        cotas = (centavos * 100) / preco;
        _compras[txid] = Compra(conta, uint96(centavos), uint128(cotas), uint64(preco), uint64(block.timestamp));
        real.registrarEntrada(centavos);
        _mint(conta, cotas);
        emit CompraLiquidada(txid, conta, centavos, cotas, preco);
    }

    /// Chamado pela conta da pessoa. As cotas ficam reservadas aqui até o pagamento ser confirmado.
    function pedirResgate(uint256 cotas) external returns (uint256 id) {
        if (!elegivel[msg.sender]) revert ContaNaoHabilitada(msg.sender);
        uint256 centavos = valor(cotas);
        if (centavos == 0) revert ValorInvalido();
        id = ++totalResgates;
        _resgates[id] = Resgate(msg.sender, uint96(centavos), uint128(cotas), uint64(preco), Estado.Pedido, 0);
        _transfer(msg.sender, address(this), cotas);
        emit ResgatePedido(id, msg.sender, cotas, centavos, preco);
    }

    /// A ordem é calculada aqui, não informada: repetir a chamada nunca cria uma segunda ordem.
    function confirmarPagamento(uint256 id) external somente(verificador) returns (bytes32 ordem) {
        Resgate storage r = _resgates[id];
        if (r.estado != Estado.Pedido) revert ResgateNaoPendente(id);
        ordem = ordemDoResgate(id);
        r.estado = Estado.Pago;
        r.ordem = ordem;
        _burn(address(this), r.cotas);
        real.registrarSaida(r.centavos);
        emit ResgatePago(id, r.conta, ordem, r.centavos);
    }

    /// Preço só muda se o cofre continuar cobrindo todas as cotas.
    function alterarPreco(uint256 novo, uint256 reforco) external somente(gestor) {
        if (novo == 0 || novo > type(uint64).max) revert ValorInvalido();
        if (reforco > 0) real.registrarEntrada(reforco);
        emit PrecoAlterado(preco, novo, reforco);
        preco = novo;
        if (!lastreado()) revert SemLastro();
    }

    function valor(uint256 cotas) public view returns (uint256 centavos) {
        return (cotas * preco) / 100;
    }

    function ordemDoResgate(uint256 id) public view returns (bytes32) {
        return keccak256(abi.encode("ordem-resgate", block.chainid, address(this), id));
    }

    /// Invariante público: qualquer pessoa pode conferir.
    function lastreado() public view returns (bool) {
        return real.balanceOf(address(this)) >= valor(totalSupply());
    }

    function compra(bytes32 txid) external view returns (Compra memory) {
        return _compras[txid];
    }

    function resgate(uint256 id) external view returns (Resgate memory) {
        return _resgates[id];
    }

    /// Cotas só circulam entre contas habilitadas.
    function _update(address de, address para, uint256 qtd) internal override {
        if (para != address(0) && para != address(this) && !elegivel[para]) revert ContaNaoHabilitada(para);
        super._update(de, para, qtd);
    }
}
