use eyre::Result;
use sqlx::{Row, SqlitePool, sqlite::SqliteConnectOptions, pool::PoolOptions};
use std::str::FromStr;

pub async fn init() -> Result<SqlitePool> {
    // Allow override via env; default to a file so data survives restarts.
    let db_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "sqlite:identities.db".to_string());

    let opts = SqliteConnectOptions::from_str(&db_url)?
        .create_if_missing(true);

    let pool: SqlitePool = PoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await?;

    // Use IF NOT EXISTS so restarts against an existing file don't fail.
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS identities (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            wallet_address   TEXT UNIQUE NOT NULL,
            identity_contract TEXT NOT NULL,
            country_code     INTEGER NOT NULL,
            created_at       TEXT DEFAULT (datetime('now'))
        )",
    )
    .execute(&pool)
    .await?;

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS claims (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            wallet_address TEXT NOT NULL,
            topic          INTEGER NOT NULL,
            issuer         TEXT NOT NULL,
            created_at     TEXT DEFAULT (datetime('now')),
            UNIQUE(wallet_address, topic)
        )",
    )
    .execute(&pool)
    .await?;

    // Backfill: deduplicate any existing rows keeping the latest per (wallet, topic).
    sqlx::query(
        "DELETE FROM claims WHERE id NOT IN (
            SELECT MAX(id) FROM claims GROUP BY wallet_address, topic
        )",
    )
    .execute(&pool)
    .await?;

    Ok(pool)
}

pub struct IdentityRow {
    pub wallet_address: String,
    pub identity_contract: String,
    pub country_code: i64,
}

pub struct IdentityDetailRow {
    pub wallet_address: String,
    pub identity_contract: String,
    pub country_code: i64,
    pub created_at: String,
}

pub struct ClaimRow {
    pub id: i64,
    pub topic: i64,
    pub issuer: String,
    pub created_at: String,
}

pub async fn list_identities(pool: &SqlitePool) -> Result<Vec<IdentityRow>> {
    let rows = sqlx::query(
        "SELECT wallet_address, identity_contract, country_code
         FROM identities ORDER BY id",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .iter()
        .map(|r| IdentityRow {
            wallet_address: r.get::<String, _>("wallet_address"),
            identity_contract: r.get::<String, _>("identity_contract"),
            country_code: r.get::<i64, _>("country_code"),
        })
        .collect())
}

pub async fn get_identity_detail(
    pool: &SqlitePool,
    wallet: &str,
) -> Result<Option<IdentityDetailRow>> {
    let row = sqlx::query(
        "SELECT wallet_address, identity_contract, country_code, created_at
         FROM identities WHERE wallet_address = ?",
    )
    .bind(wallet)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(|r| IdentityDetailRow {
        wallet_address: r.get::<String, _>("wallet_address"),
        identity_contract: r.get::<String, _>("identity_contract"),
        country_code: r.get::<i64, _>("country_code"),
        created_at: r.get::<String, _>("created_at"),
    }))
}

pub async fn get_claims_for_wallet(pool: &SqlitePool, wallet: &str) -> Result<Vec<ClaimRow>> {
    let rows = sqlx::query(
        "SELECT id, topic, issuer, created_at
         FROM claims WHERE wallet_address = ? ORDER BY id",
    )
    .bind(wallet)
    .fetch_all(pool)
    .await?;

    Ok(rows
        .iter()
        .map(|r| ClaimRow {
            id: r.get::<i64, _>("id"),
            topic: r.get::<i64, _>("topic"),
            issuer: r.get::<String, _>("issuer"),
            created_at: r.get::<String, _>("created_at"),
        })
        .collect())
}

pub async fn insert_identity(
    pool: &SqlitePool,
    wallet: &str,
    identity_contract: &str,
    country_code: u16,
) -> Result<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO identities (wallet_address, identity_contract, country_code)
         VALUES (?, ?, ?)",
    )
    .bind(wallet)
    .bind(identity_contract)
    .bind(country_code as i64)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_identity_contract(pool: &SqlitePool, wallet: &str) -> Result<Option<String>> {
    let row =
        sqlx::query("SELECT identity_contract FROM identities WHERE wallet_address = ?")
            .bind(wallet)
            .fetch_optional(pool)
            .await?;
    Ok(row.map(|r| r.get::<String, _>("identity_contract")))
}

pub async fn insert_claim(pool: &SqlitePool, wallet: &str, topic: i64, issuer: &str) -> Result<()> {
    sqlx::query(
        "INSERT INTO claims (wallet_address, topic, issuer)
         VALUES (?, ?, ?)
         ON CONFLICT(wallet_address, topic) DO UPDATE SET issuer = excluded.issuer, created_at = datetime('now')",
    )
    .bind(wallet)
    .bind(topic)
    .bind(issuer)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn has_claim(pool: &SqlitePool, wallet: &str, topic: i64) -> Result<bool> {
    let row =
        sqlx::query("SELECT COUNT(*) as cnt FROM claims WHERE wallet_address = ? AND topic = ?")
            .bind(wallet)
            .bind(topic)
            .fetch_one(pool)
            .await?;
    let count: i64 = row.get::<i64, _>("cnt");
    Ok(count > 0)
}
