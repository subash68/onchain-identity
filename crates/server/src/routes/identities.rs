use alloy::primitives::Address;
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use crate::{chain, db, state::AppState};

#[derive(Serialize)]
pub struct IdentityRecord {
    pub wallet_address: String,
    pub identity_contract: String,
    pub country_code: i64,
    pub is_verified: bool,
    pub has_kyc_claim: bool,
}

#[derive(Serialize)]
pub struct ClaimDetail {
    pub id: i64,
    pub topic: i64,
    pub topic_label: String,
    pub issuer: String,
    pub created_at: String,
}

#[derive(Serialize)]
pub struct IdentityDetail {
    pub wallet_address: String,
    pub identity_contract: String,
    pub country_code: i64,
    pub created_at: String,
    pub is_verified: bool,
    pub claims: Vec<ClaimDetail>,
}

#[derive(Deserialize)]
pub struct CreateIdentityRequest {
    pub wallet_address: String,
    pub country_code: u16,
}

#[derive(Deserialize)]
pub struct IssueClaimRequest {
    pub topic: Option<u64>,
}

type ApiResult<T> = Result<T, (StatusCode, String)>;

fn not_ready() -> (StatusCode, String) {
    (StatusCode::SERVICE_UNAVAILABLE, "Contracts still deploying, please wait…".to_string())
}

pub fn topic_label(topic: u64) -> String {
    topic_label_i64(topic as i64)
}

fn topic_label_i64(topic: i64) -> String {
    match topic {
        // Simple demo topics
        1 => "KYC".into(),
        2 => "AML".into(),
        3 => "Accredited Investor".into(),
        // ONCHAINID standard topics
        10101000100000 => "Individual Investor".into(),
        10101000100001 => "Basic Identity".into(),
        10101000100002 => "Contact Address".into(),
        10101000100003 => "Sovereign Identity".into(),
        10101000100004 => "Politically Exposed Person".into(),
        10101000200000 => "Institutional Investor".into(),
        10101000200001 => "Institution Information".into(),
        10101000200002 => "Institution Details".into(),
        10101000200008 => "Legal Identification".into(),
        10101000200009 => "Institutional Role".into(),
        10101000300002 => "Country".into(),
        10101000300003 => "AML Status".into(),
        10101000300004 => "ETH Wallets".into(),
        10101000300005 => "Bank Accounts".into(),
        10101000300006 => "Crypto Accounts".into(),
        _ => format!("Topic {topic}"),
    }
}

pub fn topic_data_label(topic: u64) -> &'static str {
    match topic {
        1 => "KYC_PASSED",
        2 => "AML_PASSED",
        3 => "ACCREDITED_INVESTOR",
        10101000100000 => "INDIVIDUAL_INVESTOR",
        10101000100001 => "BASIC_IDENTITY",
        10101000100002 => "CONTACT_ADDRESS",
        10101000100003 => "SOVEREIGN_IDENTITY",
        10101000100004 => "POLITICALLY_EXPOSED",
        10101000200000 => "INSTITUTIONAL_INVESTOR",
        10101000200001 => "INSTITUTION_INFORMATION",
        10101000200002 => "INSTITUTION_DETAILS",
        10101000200008 => "LEGAL_IDENTIFICATION",
        10101000200009 => "INSTITUTIONAL_ROLE",
        10101000300002 => "COUNTRY",
        10101000300003 => "AML_STATUS",
        10101000300004 => "ETH_WALLETS",
        10101000300005 => "BANK_ACCOUNTS",
        10101000300006 => "CRYPTO_ACCOUNTS",
        _ => "CLAIM",
    }
}

pub async fn list(State(state): State<AppState>) -> ApiResult<Json<Vec<IdentityRecord>>> {
    let d_guard = state.deployment.read().await;
    let deployment = d_guard.as_ref().ok_or_else(not_ready)?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or_else(not_ready)?;
    let key_guard = state.deployer_key.read().await;
    let deployer_key = key_guard.as_ref().ok_or_else(not_ready)?;

    let rows = db::list_identities(&state.pool)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let mut records = Vec::new();
    for row in rows {
        let wallet_addr = Address::from_str(&row.wallet_address)
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

        let is_verified = chain::is_verified(rpc_url, deployer_key, deployment, wallet_addr)
            .await
            .unwrap_or(false);

        let has_kyc_claim = db::has_claim(&state.pool, &row.wallet_address, 1)
            .await
            .unwrap_or(false);

        records.push(IdentityRecord {
            wallet_address: row.wallet_address,
            identity_contract: row.identity_contract,
            country_code: row.country_code,
            is_verified,
            has_kyc_claim,
        });
    }

    Ok(Json(records))
}

pub async fn get_detail(
    State(state): State<AppState>,
    Path(address): Path<String>,
) -> ApiResult<Json<IdentityDetail>> {
    let d_guard = state.deployment.read().await;
    let deployment = d_guard.as_ref().ok_or_else(not_ready)?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or_else(not_ready)?;
    let key_guard = state.deployer_key.read().await;
    let deployer_key = key_guard.as_ref().ok_or_else(not_ready)?;

    let wallet_addr = Address::from_str(&address)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid address: {e}")))?;
    let normalized = wallet_addr.to_string();

    let row = db::get_identity_detail(&state.pool, &normalized)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .ok_or((StatusCode::NOT_FOUND, "Identity not found".to_string()))?;

    let is_verified = chain::is_verified(rpc_url, deployer_key, deployment, wallet_addr)
        .await
        .unwrap_or(false);

    let claim_rows = db::get_claims_for_wallet(&state.pool, &normalized)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let claims = claim_rows
        .into_iter()
        .map(|c| ClaimDetail {
            topic_label: topic_label_i64(c.topic),
            id: c.id,
            topic: c.topic,
            issuer: c.issuer,
            created_at: c.created_at,
        })
        .collect();

    Ok(Json(IdentityDetail {
        wallet_address: row.wallet_address,
        identity_contract: row.identity_contract,
        country_code: row.country_code,
        created_at: row.created_at,
        is_verified,
        claims,
    }))
}

pub async fn create(
    State(state): State<AppState>,
    Json(req): Json<CreateIdentityRequest>,
) -> ApiResult<Json<IdentityRecord>> {
    let d_guard = state.deployment.read().await;
    let deployment = d_guard.as_ref().ok_or_else(not_ready)?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or_else(not_ready)?;
    let key_guard = state.deployer_key.read().await;
    let deployer_key = key_guard.as_ref().ok_or_else(not_ready)?;

    let wallet_addr = Address::from_str(&req.wallet_address)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid address: {e}")))?;
    let normalized = wallet_addr.to_string();

    let identity_addr = chain::create_identity(rpc_url, deployer_key, deployment, wallet_addr, req.country_code)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    db::insert_identity(&state.pool, &normalized, &identity_addr.to_string(), req.country_code)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(IdentityRecord {
        wallet_address: normalized,
        identity_contract: identity_addr.to_string(),
        country_code: req.country_code as i64,
        is_verified: false,
        has_kyc_claim: false,
    }))
}

pub async fn issue_claim(
    State(state): State<AppState>,
    Path(address): Path<String>,
    Json(req): Json<IssueClaimRequest>,
) -> ApiResult<StatusCode> {
    let d_guard = state.deployment.read().await;
    let deployment = d_guard.as_ref().ok_or_else(not_ready)?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or_else(not_ready)?;
    let key_guard = state.deployer_key.read().await;
    let deployer_key = key_guard.as_ref().ok_or_else(not_ready)?;
    let cs_guard = state.claim_signer_key.read().await;
    let claim_signer_key = cs_guard.as_ref().ok_or_else(not_ready)?;

    let topic = req.topic.unwrap_or(1);
    let wallet_addr = Address::from_str(&address)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid address: {e}")))?;
    let normalized = wallet_addr.to_string();

    let identity_addr_str = db::get_identity_contract(&state.pool, &normalized)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .ok_or((StatusCode::NOT_FOUND, "Identity not registered".to_string()))?;

    let identity_addr = Address::from_str(&identity_addr_str)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let data_label = topic_data_label(topic);
    chain::issue_claim(rpc_url, deployer_key, claim_signer_key, deployment, wallet_addr, identity_addr, topic, data_label)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    db::insert_claim(&state.pool, &normalized, topic as i64, &deployment.claim_issuer.to_string())
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(StatusCode::OK)
}
