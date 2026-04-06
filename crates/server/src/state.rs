use alloy::{primitives::Address, signers::local::PrivateKeySigner};
use sqlx::SqlitePool;
use std::sync::Arc;
use tokio::sync::RwLock;
use url::Url;

#[derive(Clone, Debug)]
pub struct Deployment {
    pub token: Address,
    pub identity_registry: Address,
    pub trusted_issuers_registry: Address,
    pub claim_topics_registry: Address,
    pub compliance: Address,
    pub claim_issuer: Address,
    pub deployer_address: Address,
    pub claim_signer_address: Address,
}

/// Everything that can be None starts as None and is filled by the
/// background initialisation task. Routes return 503 until ready.
#[derive(Clone)]
pub struct AppState {
    pub pool: SqlitePool,
    pub rpc_url: Arc<RwLock<Option<Url>>>,
    pub deployer_key: Arc<RwLock<Option<PrivateKeySigner>>>,
    pub claim_signer_key: Arc<RwLock<Option<PrivateKeySigner>>>,
    pub deployment: Arc<RwLock<Option<Deployment>>>,
}
