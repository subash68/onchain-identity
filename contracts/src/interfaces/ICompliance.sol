// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

/// @title ICompliance
/// @notice Enforces token-level transfer restrictions (caps, jurisdiction limits, lockups).
interface ICompliance {
    event TokenBound(address indexed token);
    event TokenUnbound(address indexed token);

    function bindToken(address _token) external;
    function unbindToken(address _token) external;
    function isTokenBound(address _token) external view returns (bool);

    /// @notice Pre-transfer eligibility check called by the token contract.
    function canTransfer(address _from, address _to, uint256 _amount) external view returns (bool);

    /// @notice Called after a successful transfer to update internal state.
    function transferred(address _from, address _to, uint256 _amount) external;

    /// @notice Called after minting to track supply growth.
    function created(address _to, uint256 _amount) external;

    /// @notice Called after burning to track supply reduction.
    function destroyed(address _from, uint256 _amount) external;
}
