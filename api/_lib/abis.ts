import { parseAbi } from 'viem'

export const IDENTITY_ABI = parseAbi([
  'constructor(address _owner)',
  'function addKey(bytes32 _key, uint256 _purpose, uint256 _keyType) returns (bool)',
  'function addClaim(uint256 _topic, uint256 _scheme, address _issuer, bytes _signature, bytes _data, string _uri) returns (bytes32)',
  'function removeClaim(bytes32 _claimId) returns (bool)',
  'function getClaim(bytes32 _claimId) view returns (uint256 topic, uint256 scheme, address issuer, bytes signature, bytes data, string uri)',
  'function getClaimIdsByTopic(uint256 _topic) view returns (bytes32[])',
  'function isClaimValid(address _identity, uint256 _topic, bytes _sig, bytes _data) view returns (bool)',
  'event ClaimAdded(bytes32 indexed claimId, uint256 indexed topic, uint256 scheme, address indexed issuer, bytes signature, bytes data, string uri)',
  'event ClaimChanged(bytes32 indexed claimId, uint256 indexed topic, uint256 scheme, address indexed issuer, bytes signature, bytes data, string uri)',
])

export const IDENTITY_REGISTRY_ABI = parseAbi([
  'function registerIdentity(address _userAddress, address _identity, uint16 _country)',
  'function identity(address _userAddress) view returns (address)',
  'function isVerified(address _userAddress) view returns (bool)',
  'function investorCountry(address _userAddress) view returns (uint16)',
  'event IdentityRegistered(address investorAddress, address identity)',
])

export const CLAIM_TOPICS_REGISTRY_ABI = parseAbi([
  'function getClaimTopics() view returns (uint256[])',
])

export const TRUSTED_ISSUERS_REGISTRY_ABI = parseAbi([
  'function hasClaimTopic(address _issuer, uint256 _topic) view returns (bool)',
])

export const CLAIM_ISSUER_ABI = parseAbi([
  'function addKey(bytes32 _key, uint256 _purpose, uint256 _keyType) returns (bool)',
  'function isClaimValid(address _identity, uint256 _topic, bytes _sig, bytes _data) view returns (bool)',
])
