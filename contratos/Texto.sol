// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// Escreve números do jeito que se lê no Brasil. Usado para montar, dentro do contrato, a frase que a pessoa autoriza.
library Texto {
    using Strings for uint256;

    /// 123456 -> "1.234,56"
    function decimal(uint256 centesimos) internal pure returns (string memory) {
        uint256 resto = centesimos % 100;
        return string.concat(milhar(centesimos / 100), ",", resto < 10 ? "0" : "", resto.toString());
    }

    function reais(uint256 centavos) internal pure returns (string memory) {
        return string.concat("R$ ", decimal(centavos));
    }

    function milhar(uint256 n) internal pure returns (string memory) {
        if (n < 1000) return n.toString();
        uint256 r = n % 1000;
        return string.concat(milhar(n / 1000), ".", r < 100 ? (r < 10 ? "00" : "0") : "", r.toString());
    }
}
