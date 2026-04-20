use alloy::{
    network::EthereumWallet,
    primitives::{keccak256, Address, B256, U256},
    providers::ProviderBuilder,
    signers::{local::PrivateKeySigner, SignerSync},
    sol_types::SolValue,
};
use eyre::Result;
use onchain_id_bindings::{
    basic_compliance::BasicCompliance,
    claim_issuer::ClaimIssuer,
    claim_topics_registry::ClaimTopicsRegistry,
    identity::Identity,
    identity_registry::IdentityRegistry,
    token::Token,
    trusted_issuers_registry::TrustedIssuersRegistry,
};
use std::str::FromStr;
use url::Url;

use crate::state::Deployment;

pub const KYC_TOPIC: u64 = 1;

/// If all contract addresses are already set as env vars, return a pre-built
/// `Deployment` without touching the chain. Useful for re-starts after the
/// initial deploy on a persistent testnet like Amoy.
///
/// Required env vars (all must be present):
///   TOKEN_ADDRESS, IDENTITY_REGISTRY_ADDRESS, TRUSTED_ISSUERS_REGISTRY_ADDRESS,
///   CLAIM_TOPICS_REGISTRY_ADDRESS, COMPLIANCE_ADDRESS, CLAIM_ISSUER_ADDRESS
pub fn try_load_deployment_from_env(
    deployer: &PrivateKeySigner,
    claim_signer: &PrivateKeySigner,
) -> Option<Deployment> {
    fn read(key: &str) -> Option<Address> {
        std::env::var(key).ok().and_then(|v| Address::from_str(&v).ok())
    }

    Some(Deployment {
        token:                    read("TOKEN_ADDRESS")?,
        identity_registry:        read("IDENTITY_REGISTRY_ADDRESS")?,
        trusted_issuers_registry: read("TRUSTED_ISSUERS_REGISTRY_ADDRESS")?,
        claim_topics_registry:    read("CLAIM_TOPICS_REGISTRY_ADDRESS")?,
        compliance:               read("COMPLIANCE_ADDRESS")?,
        claim_issuer:             read("CLAIM_ISSUER_ADDRESS")?,
        deployer_address:         deployer.address(),
        claim_signer_address:     claim_signer.address(),
    })
}

/// Deploy the full T-REX stack and return the contract addresses.
pub async fn deploy_trex_stack(
    rpc_url: &Url,
    deployer_key: &PrivateKeySigner,
    claim_signer_key: &PrivateKeySigner,
) -> Result<Deployment> {
    let deployer_addr = deployer_key.address();
    let claim_signer_addr = claim_signer_key.address();

    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_key.clone()))
        .connect_http(rpc_url.clone());

    // ClaimIssuer
    let claim_issuer = ClaimIssuer::deploy(&provider, deployer_addr).await?;
    let claim_key_hash: B256 = keccak256(claim_signer_addr.abi_encode());
    claim_issuer
        .addKey(claim_key_hash, U256::from(3u64), U256::from(1u64))
        .send()
        .await?
        .watch()
        .await?;

    // Registries
    let topics_registry = ClaimTopicsRegistry::deploy(&provider, deployer_addr).await?;
    topics_registry
        .addClaimTopic(U256::from(KYC_TOPIC))
        .send()
        .await?
        .watch()
        .await?;

    let trusted_registry = TrustedIssuersRegistry::deploy(&provider, deployer_addr).await?;
    trusted_registry
        .addTrustedIssuer(*claim_issuer.address(), vec![U256::from(KYC_TOPIC)])
        .send()
        .await?
        .watch()
        .await?;

    let identity_registry = IdentityRegistry::deploy(
        &provider,
        deployer_addr,
        *topics_registry.address(),
        *trusted_registry.address(),
    )
    .await?;

    // Compliance + Token
    let compliance = BasicCompliance::deploy(
        &provider,
        deployer_addr,
        U256::from(100u64), // max investors
        U256::from(0u64),   // max tokens per investor (0 = unlimited)
    )
    .await?;

    let token = Token::deploy(
        &provider,
        deployer_addr,
        "WindTunnel Security Token".to_string(),
        "WST".to_string(),
        *identity_registry.address(),
        *compliance.address(),
    )
    .await?;

    compliance
        .bindToken(*token.address())
        .send()
        .await?
        .watch()
        .await?;

    Ok(Deployment {
        token: *token.address(),
        identity_registry: *identity_registry.address(),
        trusted_issuers_registry: *trusted_registry.address(),
        claim_topics_registry: *topics_registry.address(),
        compliance: *compliance.address(),
        claim_issuer: *claim_issuer.address(),
        deployer_address: deployer_addr,
        claim_signer_address: claim_signer_addr,
    })
}

/// Deploy a new Identity and register the user's wallet in the IdentityRegistry.
/// Idempotent: if the wallet is already registered on-chain, returns the existing identity address.
pub async fn create_identity(
    rpc_url: &Url,
    deployer_key: &PrivateKeySigner,
    deployment: &Deployment,
    wallet_addr: Address,
    country: u16,
) -> Result<Address> {
    let deployer_addr = deployer_key.address();

    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_key.clone()))
        .connect_http(rpc_url.clone());

    let registry = IdentityRegistry::new(deployment.identity_registry, &provider);

    // Check if already registered on-chain — avoids "already registered" revert on re-runs.
    let existing = Address(registry.identity(wallet_addr).call().await?.0);
    if existing != Address::ZERO {
        return Ok(existing);
    }

    // Not registered — deploy a new Identity contract and register it.
    let identity = Identity::deploy(&provider, deployer_addr).await?;
    let identity_addr = *identity.address();

    let receipt = registry
        .registerIdentity(wallet_addr, identity_addr, country)
        .send()
        .await?
        .get_receipt()
        .await?;

    if !receipt.status() {
        eyre::bail!("registerIdentity reverted (tx: {:?})", receipt.transaction_hash);
    }

    Ok(identity_addr)
}

/// Sign and submit a claim of any topic for the given identity contract.
///
/// `topic` is the ERC-735 claim topic (e.g. 1 = KYC).
/// `data_label` is embedded in the ABI-encoded claim data payload (e.g. "KYC_PASSED").
pub async fn issue_claim(
    rpc_url: &Url,
    deployer_key: &PrivateKeySigner,
    claim_signer_key: &PrivateKeySigner,
    deployment: &Deployment,
    wallet_addr: Address,
    identity_addr: Address,
    topic: u64,
    data_label: &str,
) -> Result<()> {
    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_key.clone()))
        .connect_http(rpc_url.clone());

    let claim_data: Vec<u8> = (wallet_addr, data_label).abi_encode();
    // Use abi_encode_params (not abi_encode) to match Solidity's abi.encode(a, b, c).
    // abi_encode() on a dynamic tuple adds an outer offset word; abi_encode_params() does not.
    let data_hash: B256 = keccak256(
        (identity_addr, U256::from(topic), claim_data.clone()).abi_encode_params(),
    );
    let prefixed_hash: B256 = keccak256(
        [
            b"\x19Ethereum Signed Message:\n32".as_slice(),
            data_hash.as_slice(),
        ]
        .concat(),
    );

    let sig = claim_signer_key.sign_hash_sync(&prefixed_hash)?;
    let sig_bytes: Vec<u8> = sig.as_bytes().to_vec();

    let identity = Identity::new(identity_addr, &provider);

    // If a claim with the same (issuer, topic) already exists in the identity's _claims
    // mapping, remove it first. The old contract has a bug where addClaim's update path
    // removes the claimId from the topic index but never re-adds it, causing
    // getClaimIdsByTopic to return empty after the first re-issue. Removing first forces
    // addClaim through the else-path which always pushes to the topic index.
    let claim_id = alloy::primitives::keccak256(
        (deployment.claim_issuer, U256::from(topic)).abi_encode(),
    );
    let existing = identity.getClaim(claim_id.into()).call().await;
    if let Ok(c) = existing {
        if c.issuer != Address::ZERO {
            let rm = identity.removeClaim(claim_id.into()).send().await?.get_receipt().await?;
            if !rm.status() {
                eyre::bail!("removeClaim reverted (tx: {:?})", rm.transaction_hash);
            }
        }
    }

    let receipt = identity
        .addClaim(
            U256::from(topic),
            U256::from(1u64),
            deployment.claim_issuer,
            sig_bytes.into(),
            claim_data.into(),
            format!("ipfs://{data_label}-demo"),
        )
        .send()
        .await?
        .get_receipt()
        .await?;

    if !receipt.status() {
        eyre::bail!("addClaim transaction reverted (tx: {:?})", receipt.transaction_hash);
    }

    Ok(())
}

/// Call isVerified on the IdentityRegistry.
pub async fn is_verified(
    rpc_url: &Url,
    deployer_key: &PrivateKeySigner,
    deployment: &Deployment,
    wallet_addr: Address,
) -> Result<bool> {
    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_key.clone()))
        .connect_http(rpc_url.clone());

    let registry = IdentityRegistry::new(deployment.identity_registry, provider);
    let verified = registry.isVerified(wallet_addr).call().await?;
    Ok(verified)
}
