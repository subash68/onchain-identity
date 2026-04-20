// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IdentityRegistry} from "../src/registry/IdentityRegistry.sol";

/// @notice Redeploys only the IdentityRegistry with the fixed isVerified() logic
///         and wires it to the existing sub-registries and token.
contract RedeployRegistry is Script {
    function run() external {
        uint256 deployerPk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer   = vm.addr(deployerPk);

        address topicsRegistry  = vm.envAddress("CLAIM_TOPICS_REGISTRY_ADDRESS");
        address trustedRegistry = vm.envAddress("TRUSTED_ISSUERS_REGISTRY_ADDRESS");

        vm.startBroadcast(deployerPk);

        IdentityRegistry identityRegistry = new IdentityRegistry(
            deployer,
            topicsRegistry,
            trustedRegistry
        );

        vm.stopBroadcast();

        console.log("New IdentityRegistry:", address(identityRegistry));
        console.log("\n--- Update .env ---");
        console.log("IDENTITY_REGISTRY_ADDRESS=", address(identityRegistry));
    }
}
