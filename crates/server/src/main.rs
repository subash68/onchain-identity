mod chain;
mod db;
mod routes;
mod state;

use alloy::{
    node_bindings::Anvil,
    signers::local::PrivateKeySigner,
};
use axum::{routing::{get, post}, Router};
use eyre::{Result, WrapErr};
use state::AppState;
use std::sync::Arc;
use tokio::sync::RwLock;
use tower_http::cors::{Any, CorsLayer};
use tracing::{error, info, warn};
use url::Url;

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter("onchain_id_server=info,warn")
        .init();

    let _ = dotenvy::dotenv();

    // ── 1. Bind TCP listener immediately so Vite proxy never gets "socket hang up" ──
    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await?;
    info!("Server listening on http://0.0.0.0:8080 (initialising…)");

    // ── 2. Shared state — everything starts as None / empty ──────────────────────
    let pool = db::init().await?;
    let deployment: Arc<RwLock<Option<state::Deployment>>> = Arc::new(RwLock::new(None));
    // rpc_url is also deferred; routes read it from state after it's set
    let rpc_url_shared: Arc<RwLock<Option<Url>>> = Arc::new(RwLock::new(None));

    let state = AppState {
        pool,
        rpc_url: Arc::clone(&rpc_url_shared),
        deployer_key: Arc::new(RwLock::new(None)),
        claim_signer_key: Arc::new(RwLock::new(None)),
        deployment: Arc::clone(&deployment),
    };

    // ── 3. Background task: spawn Anvil (or read env), then deploy contracts ──────
    {
        let state2 = state.clone();
        tokio::spawn(async move {
            // Configure network (may spawn Anvil — a subprocess, takes ~2 s)
            let (rpc_url, deployer_key, claim_signer_key) = match configure_network().await {
                Ok(v) => v,
                Err(e) => { error!("Network configuration failed: {e:#}"); return; }
            };

            *rpc_url_shared.write().await = Some(rpc_url.clone());
            *state2.deployer_key.write().await = Some(deployer_key.clone());
            *state2.claim_signer_key.write().await = Some(claim_signer_key.clone());

            // Reuse existing deployment if env vars are set
            if let Some(d) = chain::try_load_deployment_from_env(&deployer_key, &claim_signer_key) {
                info!("Loaded deployment from env");
                info!("Token:            {}", d.token);
                info!("IdentityRegistry: {}", d.identity_registry);
                *deployment.write().await = Some(d);
                return;
            }

            info!("Deploying T-REX contracts…");
            match chain::deploy_trex_stack(&rpc_url, &deployer_key, &claim_signer_key).await {
                Ok(d) => {
                    info!("Token:            {}", d.token);
                    info!("IdentityRegistry: {}", d.identity_registry);
                    info!("ClaimIssuer:      {}", d.claim_issuer);
                    info!("--- Copy to .env to avoid redeployment on restart ---");
                    info!("TOKEN_ADDRESS={}", d.token);
                    info!("IDENTITY_REGISTRY_ADDRESS={}", d.identity_registry);
                    info!("TRUSTED_ISSUERS_REGISTRY_ADDRESS={}", d.trusted_issuers_registry);
                    info!("CLAIM_TOPICS_REGISTRY_ADDRESS={}", d.claim_topics_registry);
                    info!("COMPLIANCE_ADDRESS={}", d.compliance);
                    info!("CLAIM_ISSUER_ADDRESS={}", d.claim_issuer);
                    info!("-----------------------------------------------------");
                    *deployment.write().await = Some(d);
                }
                Err(e) => error!("Deployment failed: {e:#}"),
            }
        });
    }

    // ── 4. Serve — already bound, responds immediately (503 until ready) ─────────
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/api/status",                      get(routes::status::get_status))
        .route("/api/identities",                  get(routes::identities::list))
        .route("/api/identities",                  post(routes::identities::create))
        .route("/api/identities/{address}",        get(routes::identities::get_detail))
        .route("/api/identities/{address}/claim",  post(routes::identities::issue_claim))
        .route("/api/verify/{address}",            get(routes::verify::verify))
        .layer(cors)
        .with_state(state);

    axum::serve(listener, app).await?;
    Ok(())
}

/// Spawn Anvil or read external RPC vars. Returns (url, deployer, claim_signer).
/// The Anvil instance (if created) is intentionally leaked — it must stay alive
/// for the process lifetime and there's no clean shutdown path needed here.
async fn configure_network() -> Result<(Url, PrivateKeySigner, PrivateKeySigner)> {
    match std::env::var("RPC_URL") {
        Ok(raw) => {
            let rpc_url: Url = raw.parse().wrap_err("RPC_URL is not a valid URL")?;
            let deployer_key: PrivateKeySigner = std::env::var("DEPLOYER_PRIVATE_KEY")
                .wrap_err("DEPLOYER_PRIVATE_KEY must be set")?
                .trim_start_matches("0x").parse()
                .wrap_err("DEPLOYER_PRIVATE_KEY is not a valid private key")?;
            let claim_signer_key: PrivateKeySigner = std::env::var("CLAIM_SIGNER_PRIVATE_KEY")
                .wrap_err("CLAIM_SIGNER_PRIVATE_KEY must be set")?
                .trim_start_matches("0x").parse()
                .wrap_err("CLAIM_SIGNER_PRIVATE_KEY is not a valid private key")?;

            info!("Network:      {rpc_url}");
            info!("Deployer:     {}", deployer_key.address());
            info!("Claim signer: {}", claim_signer_key.address());
            warn!("Ensure both accounts have MATIC/ETH for gas.");
            Ok((rpc_url, deployer_key, claim_signer_key))
        }
        Err(_) => {
            info!("RPC_URL not set — starting local Anvil");
            let anvil = Anvil::new().spawn();
            let url = anvil.endpoint_url();
            let deployer: PrivateKeySigner = anvil.keys()[0].clone().into();
            let claim_signer: PrivateKeySigner = anvil.keys()[2].clone().into();
            info!("Anvil at {url}");
            // Leak the AnvilInstance so it stays alive forever (process-lifetime)
            Box::leak(Box::new(anvil));
            Ok((url, deployer, claim_signer))
        }
    }
}
