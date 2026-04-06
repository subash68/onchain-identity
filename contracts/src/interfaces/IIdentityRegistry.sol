// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

import {IIdentity} from "./IIdentity.sol";
import {IClaimTopicsRegistry} from "./IClaimTopicsRegistry.sol";
import {ITrustedIssuersRegistry} from "./ITrustedIssuersRegistry.sol";

/// @title IIdentityRegistry
/// @notice Maps investor wallet addresses to their ONCHAINID contracts and verifies eligibility.
interface IIdentityRegistry {
    event IdentityRegistered(address indexed investorAddress, IIdentity indexed identity);
    event IdentityRemoved(address indexed investorAddress, IIdentity indexed identity);
    event IdentityUpdated(IIdentity indexed oldIdentity, IIdentity indexed newIdentity);
    event CountryUpdated(address indexed investorAddress, uint16 indexed country);

    function registerIdentity(address _userAddress, IIdentity _identity, uint16 _country) external;
    function deleteIdentity(address _userAddress) external;
    function updateIdentity(address _userAddress, IIdentity _identity) external;
    function updateCountry(address _userAddress, uint16 _country) external;

    function identity(address _userAddress) external view returns (IIdentity);
    function investorCountry(address _userAddress) external view returns (uint16);

    /// @notice Returns true if the investor's identity holds all required claims from trusted issuers.
    function isVerified(address _userAddress) external view returns (bool);

    function claimTopicsRegistry() external view returns (IClaimTopicsRegistry);
    function trustedIssuersRegistry() external view returns (ITrustedIssuersRegistry);
}
