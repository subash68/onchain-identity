/// ERC3643 onchain-id client — demonstrates deploying and interacting with
/// the full T-REX identity + token stack using Alloy on a local Anvil node.
///
/// Run with:
///   cargo run -p onchain-id-client
use alloy::{
    network::EthereumWallet,
    node_bindings::Anvil,
    primitives::{keccak256, B256, U256},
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
use tracing::info;

/// KYC claim topic (arbitrary uint256 agreed between issuer and token issuer).
const KYC_TOPIC: u64 = 1;

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter("onchain_id_client=info")
        .init();

    // -------------------------------------------------------------------------
    // 1. Spin up a local Anvil node and derive signers from the default accounts.
    // -------------------------------------------------------------------------
    let anvil = Anvil::new().spawn();

    let deployer_signer: PrivateKeySigner = anvil.keys()[0].clone().into();
    let investor_signer: PrivateKeySigner = anvil.keys()[1].clone().into();
    // The issuer's off-chain claim-signing key.
    let claim_signer: PrivateKeySigner = anvil.keys()[2].clone().into();

    let deployer_addr = deployer_signer.address();
    let investor_addr = investor_signer.address();
    let claim_signer_addr = claim_signer.address();

    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_signer))
        .connect_http(anvil.endpoint_url());

    info!("deployer:     {deployer_addr}");
    info!("investor:     {investor_addr}");
    info!("claim_signer: {claim_signer_addr}");

    // -------------------------------------------------------------------------
    // 2. Deploy ClaimIssuer and register the off-chain signing key.
    // -------------------------------------------------------------------------
    let claim_issuer = ClaimIssuer::deploy(&provider, deployer_addr).await?;
    info!("ClaimIssuer deployed at {}", claim_issuer.address());

    // ERC-734 key hash: keccak256(abi.encode(address))
    let claim_signer_key: B256 = keccak256(claim_signer_addr.abi_encode());
    let claim_signer_purpose = U256::from(3u64); // CLAIM_SIGNER_KEY
    let ecdsa_scheme = U256::from(1u64);
    claim_issuer
        .addKey(claim_signer_key, claim_signer_purpose, ecdsa_scheme)
        .send()
        .await?
        .watch()
        .await?;
    info!("Registered claim signing key on ClaimIssuer");

    // -------------------------------------------------------------------------
    // 3. Deploy registries.
    // -------------------------------------------------------------------------
    let topics_registry = ClaimTopicsRegistry::deploy(&provider, deployer_addr).await?;
    topics_registry
        .addClaimTopic(U256::from(KYC_TOPIC))
        .send()
        .await?
        .watch()
        .await?;
    info!("ClaimTopicsRegistry deployed; added KYC topic {KYC_TOPIC}");

    let trusted_registry = TrustedIssuersRegistry::deploy(&provider, deployer_addr).await?;
    trusted_registry
        .addTrustedIssuer(*claim_issuer.address(), vec![U256::from(KYC_TOPIC)])
        .send()
        .await?
        .watch()
        .await?;
    info!("TrustedIssuersRegistry deployed; trusts ClaimIssuer for KYC");

    let identity_registry = IdentityRegistry::deploy(
        &provider,
        deployer_addr,
        *topics_registry.address(),
        *trusted_registry.address(),
    )
    .await?;
    info!("IdentityRegistry deployed at {}", identity_registry.address());

    // -------------------------------------------------------------------------
    // 4. Deploy compliance and token.
    // -------------------------------------------------------------------------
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
    info!("Token deployed at {}; compliance bound", token.address());

    // -------------------------------------------------------------------------
    // 5. Deploy the investor's ONCHAINID and register it.
    // -------------------------------------------------------------------------
    let investor_identity = Identity::deploy(&provider, investor_addr).await?;
    info!("Investor Identity deployed at {}", investor_identity.address());

    identity_registry
        .registerIdentity(
            investor_addr,
            *investor_identity.address(),
            840u16, // ISO-3166 US
        )
        .send()
        .await?
        .watch()
        .await?;
    info!("Investor registered in IdentityRegistry (country: US)");

    // -------------------------------------------------------------------------
    // 6. Issue a KYC claim: sign off-chain, submit on-chain.
    //
    //    Digest: keccak256(abi.encode(identityAddress, topic, data))
    //    Prefixed: keccak256("\x19Ethereum Signed Message:\n32" || digest)
    // -------------------------------------------------------------------------
    let claim_data: Vec<u8> = (investor_addr, "KYC_PASSED").abi_encode();
    let data_hash: B256 = keccak256(
        (
            *investor_identity.address(),
            U256::from(KYC_TOPIC),
            claim_data.clone(),
        )
            .abi_encode(),
    );
    let prefixed_hash: B256 = keccak256(
        [b"\x19Ethereum Signed Message:\n32".as_slice(), data_hash.as_slice()].concat(),
    );

    let sig = claim_signer.sign_hash_sync(&prefixed_hash)?;
    let sig_bytes: Vec<u8> = sig.as_bytes().to_vec();

    // The investor adds the claim to their own identity.
    let investor_provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(investor_signer))
        .connect_http(anvil.endpoint_url());

    let investor_identity_view = Identity::new(*investor_identity.address(), investor_provider);
    investor_identity_view
        .addClaim(
            U256::from(KYC_TOPIC),
            ecdsa_scheme,
            *claim_issuer.address(),
            sig_bytes.into(),
            claim_data.into(),
            "ipfs://kyc-example".to_string(),
        )
        .send()
        .await?
        .watch()
        .await?;
    info!("KYC claim issued and stored on investor Identity");

    // -------------------------------------------------------------------------
    // 7. Verify investor eligibility.
    // -------------------------------------------------------------------------
    let verified = identity_registry.isVerified(investor_addr).call().await?;
    info!("isVerified({investor_addr}) = {verified}");
    assert!(verified, "investor should be verified after KYC claim");

    // -------------------------------------------------------------------------
    // 8. Mint tokens to the verified investor.
    // -------------------------------------------------------------------------
    let decimals: u64 = 18;
    let mint_amount = U256::from(1_000u64) * U256::from(10u64).pow(U256::from(decimals));
    token
        .mint(investor_addr, mint_amount)
        .send()
        .await?
        .watch()
        .await?;

    let balance = token.balanceOf(investor_addr).call().await?;
    info!("Minted {mint_amount} WST; investor balance = {balance}");
    assert_eq!(balance, mint_amount);

    info!("All ERC3643 operations succeeded.");
    Ok(())
}
