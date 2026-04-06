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

    chain::issue_kyc_claim(rpc_url, deployer_key, claim_signer_key, deployment, wallet_addr, identity_addr)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    db::insert_claim(&state.pool, &normalized, topic as i64, &deployment.claim_issuer.to_string())
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(StatusCode::OK)
}
