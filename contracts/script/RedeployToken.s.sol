// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {Token}           from "../src/token/Token.sol";
import {BasicCompliance} from "../src/compliance/BasicCompliance.sol";

/// @notice Redeploys only the Token wired to the fixed IdentityRegistry,
///         then rebinds the existing Compliance to the new token address.
contract RedeployToken is Script {
    function run() external {
        uint256 deployerPk     = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer       = vm.addr(deployerPk);
        address identityReg    = vm.envAddress("IDENTITY_REGISTRY_ADDRESS");
        address complianceAddr = vm.envAddress("COMPLIANCE_ADDRESS");

        vm.startBroadcast(deployerPk);

        Token token = new Token(
            deployer,
            "WindTunnel Security Token",
            "WST",
            identityReg,
            complianceAddr
        );

        // Rebind compliance → new token
        BasicCompliance(complianceAddr).bindToken(address(token));

        vm.stopBroadcast();

        console.log("New Token:", address(token));
        console.log("\n--- Update .env ---");
        console.log("TOKEN_ADDRESS=", address(token));
    }
}
