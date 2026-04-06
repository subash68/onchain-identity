use eyre::Result;
use sqlx::{Row, SqlitePool, pool::PoolOptions};

pub async fn init() -> Result<SqlitePool> {
    let pool: SqlitePool = PoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await?;

    sqlx::query(
        "CREATE TABLE identities (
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
        "CREATE TABLE claims (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            wallet_address TEXT NOT NULL,
            topic          INTEGER NOT NULL,
            issuer         TEXT NOT NULL,
            created_at     TEXT DEFAULT (datetime('now'))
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

pub async fn insert_identity(
    pool: &SqlitePool,
    wallet: &str,
    identity_contract: &str,
    country_code: u16,
) -> Result<()> {
    sqlx::query(
        "INSERT INTO identities (wallet_address, identity_contract, country_code)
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
        "INSERT INTO claims (wallet_address, topic, issuer) VALUES (?, ?, ?)",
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
