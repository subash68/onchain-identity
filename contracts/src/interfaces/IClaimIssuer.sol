// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IIdentity} from "./IIdentity.sol";

/// @title IClaimIssuer
/// @notice A trusted entity that signs claims about other identities.
///         Extends IIdentity; its CLAIM_SIGNER_KEY signs claim digests.
interface IClaimIssuer is IIdentity {
    event ClaimRevoked(bytes32 indexed claimId);

    /// @notice Revokes a claim so it fails isClaimValid even if the signature is correct.
    /// @param _claimId The keccak256 hash of (issuer, topic) identifying the claim.
    function revokeClaim(bytes32 _claimId) external;

    /// @notice Returns whether a claim has been revoked.
    function isClaimRevoked(bytes32 _claimId) external view returns (bool);
}
