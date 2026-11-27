use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Addr, Binary, Uint128};
use cw_storage_plus::{Item, Map};

#[cw_serde]
pub struct Config {
    pub admin: Addr,
    /// 33-byte compressed secp256k1 public key of the backend that signs claim proofs.
    pub verifier_pubkey: Binary,
    pub paused: bool,
    /// Longest validity a claim proof may have, in seconds.
    pub max_proof_ttl: u64,
    /// Also check the sender's DID on ME Hub from the contract (see `identity`). Off for testnet
    /// runs with development identities; on for mainnet.
    #[serde(default)]
    pub chain_identity: bool,
    /// Lowest KYC level accepted by the on-chain check (2 = `KYC_LEVEL_TWO`, advanced).
    #[serde(default = "default_min_kyc")]
    pub min_kyc_level: u32,
}

pub fn default_min_kyc() -> u32 {
    2
}

#[cw_serde]
pub enum TaskStatus {
    Open,
    Closed,
}

#[cw_serde]
pub struct Task {
    pub id: u64,
    pub creator: Addr,
    /// sha256(secret) in hex. The backend only issues a results token to whoever shows the secret.
    pub order_commit: String,
    /// sha256 of the task definition (questions and conditions) kept by the backend, in hex.
    pub meta_hash: String,
    pub slots: u32,
    pub claimed: u32,
    pub reward_per_slot: Uint128,
    /// umec still held for this task. Each task is accounted for separately.
    pub escrow: Uint128,
    pub deadline: u64,
    pub created_at: u64,
    pub status: TaskStatus,
    pub refunded: Uint128,
}

#[cw_serde]
pub struct Claim {
    pub address: Addr,
    pub answer_hash: String,
    pub at: u64,
}

pub const DENOM: &str = "umec";
pub const CONFIG: Item<Config> = Item::new("config");
pub const NEXT_TASK_ID: Item<u64> = Item::new("next_task_id");
pub const TASKS: Map<u64, Task> = Map::new("tasks");
pub const TASK_BY_COMMIT: Map<&str, u64> = Map::new("task_by_commit");
/// (task_id, did) -> claim. The contract only records that a DID claimed a task.
pub const CLAIMS: Map<(u64, &str), Claim> = Map::new("claims");
pub const CLAIMED_BY_ADDR: Map<(u64, &Addr), String> = Map::new("claimed_by_addr");
