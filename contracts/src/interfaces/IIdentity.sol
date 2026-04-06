// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IERC734} from "./IERC734.sol";
import {IERC735} from "./IERC735.sol";

/// @title IIdentity - ONCHAINID Interface
/// @notice Combines ERC734 key management with ERC735 claim holding.
///         One ONCHAINID contract is deployed per participant.
interface IIdentity is IERC734, IERC735 {
    /// @notice Verifies that a claim was signed by a key held in the claim issuer's identity.
    /// @param _identity The address of the identity contract that holds the claim.
    /// @param _topic    The claim topic being verified.
    /// @param _sig      The signature attached to the claim.
    /// @param _data     The claim data that was signed.
    /// @return valid    True if the signature is valid and the signing key is authorized.
    function isClaimValid(
        IIdentity _identity,
        uint256 _topic,
        bytes calldata _sig,
        bytes calldata _data
    ) external view returns (bool valid);
}
