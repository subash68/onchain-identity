use axum::{extract::State, http::StatusCode, Json};
use serde::Serialize;

use crate::state::AppState;

#[derive(Serialize)]
pub struct StatusResponse {
    pub ready: bool,
    pub network: String,
    pub token: String,
    pub identity_registry: String,
    pub trusted_issuers_registry: String,
    pub claim_topics_registry: String,
    pub compliance: String,
    pub claim_issuer: String,
    pub deployer: String,
    pub claim_signer: String,
}

pub async fn get_status(
    State(state): State<AppState>,
) -> Result<Json<StatusResponse>, StatusCode> {
    let d_guard = state.deployment.read().await;
    let d = d_guard.as_ref().ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let url_guard = state.rpc_url.read().await;
    let rpc_url = url_guard.as_ref().ok_or(StatusCode::SERVICE_UNAVAILABLE)?;

    let network = rpc_to_network_label(rpc_url.as_str());

    Ok(Json(StatusResponse {
        ready: true,
        network,
        token: d.token.to_string(),
        identity_registry: d.identity_registry.to_string(),
        trusted_issuers_registry: d.trusted_issuers_registry.to_string(),
        claim_topics_registry: d.claim_topics_registry.to_string(),
        compliance: d.compliance.to_string(),
        claim_issuer: d.claim_issuer.to_string(),
        deployer: d.deployer_address.to_string(),
        claim_signer: d.claim_signer_address.to_string(),
    }))
}

fn rpc_to_network_label(url: &str) -> String {
    let u = url.to_lowercase();
    if u.contains("amoy") || u.contains("80002") {
        "Polygon Amoy (testnet)".into()
    } else if u.contains("polygon") || u.contains("137") {
        "Polygon Mainnet".into()
    } else if u.contains("sepolia") {
        "Ethereum Sepolia".into()
    } else if u.contains("mainnet") || u.contains("eth") {
        "Ethereum Mainnet".into()
    } else if u.contains("127.0.0.1") || u.contains("localhost") {
        "Anvil (local)".into()
    } else {
        url.to_string()
    }
}
