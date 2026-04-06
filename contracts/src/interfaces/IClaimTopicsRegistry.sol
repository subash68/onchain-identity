// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.24;

/// @title IClaimTopicsRegistry
/// @notice Specifies which claim topics are required for a token holder to be verified.
interface IClaimTopicsRegistry {
    event ClaimTopicAdded(uint256 indexed claimTopic);
    event ClaimTopicRemoved(uint256 indexed claimTopic);

    function addClaimTopic(uint256 _claimTopic) external;
    function removeClaimTopic(uint256 _claimTopic) external;
    function getClaimTopics() external view returns (uint256[] memory);
}
