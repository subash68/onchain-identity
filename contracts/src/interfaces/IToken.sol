// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IIdentityRegistry} from "./IIdentityRegistry.sol";
import {ICompliance} from "./ICompliance.sol";

/// @title IToken - T-REX (ERC3643) Security Token Interface
/// @notice ERC20 extended with identity verification and compliance gating on every transfer.
interface IToken {
    event AgentAdded(address indexed agent);
    event AgentRemoved(address indexed agent);
    event TokenFrozen(address indexed wallet, bool isFrozen);
    event AddressFrozen(address indexed addr, bool isFrozen, address indexed owner);

    function mint(address _to, uint256 _amount) external;
    function burn(address _from, uint256 _amount) external;
    function forcedTransfer(address _from, address _to, uint256 _amount) external returns (bool);
    function freezePartialTokens(address _addr, uint256 _amount) external;
    function unfreezePartialTokens(address _addr, uint256 _amount) external;
    function setAddressFrozen(address _addr, bool _freeze) external;

    function identityRegistry() external view returns (IIdentityRegistry);
    function compliance() external view returns (ICompliance);
    function isFrozen(address _addr) external view returns (bool);
    function getFrozenTokens(address _addr) external view returns (uint256);
}
