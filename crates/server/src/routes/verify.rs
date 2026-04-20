use alloy::{
    network::EthereumWallet,
    primitives::{Address, U256},
    providers::ProviderBuilder,
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use onchain_id_bindings::{
    claim_issuer::ClaimIssuer,
    claim_topics_registry::ClaimTopicsRegistry,
    identity::Identity,
    identity_registry::IdentityRegistry,
    trusted_issuers_registry::TrustedIssuersRegistry,
};
use serde::Serialize;
use std::str::FromStr;

use crate::{db, state::AppState};
use super::identities::topic_label;

#[derive(Serialize)]
pub struct ClaimCheck {
    /// The claim ID (keccak256(issuer, topic))
    pub claim_id: String,
    /// Address of the issuer that signed this claim
    pub issuer: String,
    /// Is the issuer in TrustedIssuersRegistry for this topic?
    pub issuer_trusted: bool,
    /// Does isClaimValid() return true on the issuer contract?
    pub signature_valid: bool,
}

#[derive(Serialize)]
pub struct TopicCheck {
    pub topic: u64,
    pub topic_label: String,
    /// True if this topic is required by ClaimTopicsRegistry (affects isVerified)
    pub required: bool,
    /// Were any claims found on the identity for this topic?
    pub claims_found: usize,
    /// True only if at least one claim passes both issuer-trust and signature checks
    pub satisfied: bool,
    pub claims: Vec<ClaimCheck>,
}

#[derive(Serialize)]
pub struct VerifyResponse {
    pub wallet: String,
    /// The on-chain identity contract for this wallet (if registered)
    pub identity_contract: Option<String>,
    /// Final result of IdentityRegistry.isVerified(wallet)
    pub is_verified: bool,
    /// Per-topic breakdown
    pub topics: Vec<TopicCheck>,
}

pub async fn verify(
    State(state): State<AppState>,
    Path(address): Path<String>,
) -> Result<Json<VerifyResponse>, (StatusCode, String)> {
    let d_guard = state.deployment.read().await;
    let deployment = d_guard.as_ref().ok_or((
        StatusCode::SERVICE_UNAVAILABLE,
        "Contracts still deploying".to_string(),
    ))?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or((
        StatusCode::SERVICE_UNAVAILABLE,
        "Contracts still deploying".to_string(),
    ))?;
    let key_guard = state.deployer_key.read().await;
    let deployer_key = key_guard.as_ref().ok_or((
        StatusCode::SERVICE_UNAVAILABLE,
        "Contracts still deploying".to_string(),
    ))?;

    let wallet_addr = Address::from_str(&address)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid address: {e}")))?;

    let provider = ProviderBuilder::new()
        .wallet(EthereumWallet::from(deployer_key.clone()))
        .connect_http(rpc_url.clone());

    let identity_registry = IdentityRegistry::new(deployment.identity_registry, &provider);
    let topics_registry = ClaimTopicsRegistry::new(deployment.claim_topics_registry, &provider);
    let trusted_registry = TrustedIssuersRegistry::new(deployment.trusted_issuers_registry, &provider);

    // 1. Overall isVerified
    let is_verified = identity_registry
        .isVerified(wallet_addr)
        .call()
        .await
        .unwrap_or(false);

    // 2. Look up identity contract address
    let identity_addr = identity_registry
        .identity(wallet_addr)
        .call()
        .await
        .ok()
        .filter(|a| *a != Address::ZERO);

    // 3. Get required topics
    let required_topics: Vec<U256> = topics_registry
        .getClaimTopics()
        .call()
        .await
        .unwrap_or_default();

    // 4. Per-topic breakdown
    let mut topic_checks: Vec<TopicCheck> = Vec::new();

    for raw_topic in &required_topics {
        let topic_u64: u64 = raw_topic.try_into().unwrap_or(u64::MAX);
        let mut claim_checks: Vec<ClaimCheck> = Vec::new();
        let mut topic_satisfied = false;

        if let Some(id_addr) = identity_addr {
            let identity = Identity::new(id_addr, &provider);

            // Get all claim IDs for this topic on the identity
            let claim_ids = identity
                .getClaimIdsByTopic(*raw_topic)
                .call()
                .await
                .unwrap_or_default();

            for claim_id in &claim_ids {
                // Fetch the stored claim
                let claim = match identity.getClaim(*claim_id).call().await {
                    Ok(c) => c,
                    Err(_) => continue,
                };

                let issuer_addr: Address = claim.issuer;

                // Check issuer is trusted for this topic
                let issuer_trusted = trusted_registry
                    .hasClaimTopic(issuer_addr, *raw_topic)
                    .call()
                    .await
                    .unwrap_or(false);

                // Check claim signature via issuer's isClaimValid
                let signature_valid = if issuer_trusted {
                    let issuer_contract = ClaimIssuer::new(issuer_addr, &provider);
                    issuer_contract
                        .isClaimValid(id_addr, *raw_topic, claim.signature.clone(), claim.data.clone())
                        .call()
                        .await
                        .unwrap_or(false)
                } else {
                    false
                };

                if issuer_trusted && signature_valid {
                    topic_satisfied = true;
                }

                claim_checks.push(ClaimCheck {
                    claim_id: format!("0x{}", hex::encode(claim_id.as_slice())),
                    issuer: issuer_addr.to_string(),
                    issuer_trusted,
                    signature_valid,
                });
            }
        }

        topic_checks.push(TopicCheck {
            topic: topic_u64,
            topic_label: topic_label(topic_u64),
            required: true,
            claims_found: claim_checks.len(),
            satisfied: topic_satisfied,
            claims: claim_checks,
        });
    }

    // 5. Append any additional claims (issued via this server) that are not required topics.
    //    These don't affect isVerified() but should be visible in the breakdown.
    let required_topic_ids: std::collections::HashSet<u64> =
        required_topics.iter().map(|t| t.try_into().unwrap_or(u64::MAX)).collect();

    let db_claims = db::get_claims_for_wallet(&state.pool, &wallet_addr.to_string())
        .await
        .unwrap_or_default();

    for db_claim in db_claims {
        let topic_u64 = db_claim.topic as u64;
        if required_topic_ids.contains(&topic_u64) {
            continue; // already covered above
        }

        let mut claim_checks: Vec<ClaimCheck> = Vec::new();

        if let Some(id_addr) = identity_addr {
            let identity = Identity::new(id_addr, &provider);
            let raw_topic = U256::from(topic_u64);

            let claim_ids = identity
                .getClaimIdsByTopic(raw_topic)
                .call()
                .await
                .unwrap_or_default();

            for claim_id in &claim_ids {
                let claim = match identity.getClaim(*claim_id).call().await {
                    Ok(c) => c,
                    Err(_) => continue,
                };
                let issuer_addr: Address = claim.issuer;
                let issuer_trusted = trusted_registry
                    .hasClaimTopic(issuer_addr, raw_topic)
                    .call()
                    .await
                    .unwrap_or(false);
                let signature_valid = {
                    let issuer_contract = ClaimIssuer::new(issuer_addr, &provider);
                    issuer_contract
                        .isClaimValid(id_addr, raw_topic, claim.signature.clone(), claim.data.clone())
                        .call()
                        .await
                        .unwrap_or(false)
                };
                claim_checks.push(ClaimCheck {
                    claim_id: format!("0x{}", hex::encode(claim_id.as_slice())),
                    issuer: issuer_addr.to_string(),
                    issuer_trusted,
                    signature_valid,
                });
            }
        }

        topic_checks.push(TopicCheck {
            topic: topic_u64,
            topic_label: topic_label(topic_u64),
            required: false,
            claims_found: claim_checks.len(),
            satisfied: false, // additional claims don't contribute to isVerified
            claims: claim_checks,
        });
    }

    Ok(Json(VerifyResponse {
        wallet: wallet_addr.to_string(),
        identity_contract: identity_addr.map(|a| a.to_string()),
        is_verified,
        topics: topic_checks,
    }))
}
