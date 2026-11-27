use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Binary, Uint128};

use crate::identity::ChainDid;
use crate::state::{Claim, Config, Task};

#[cw_serde]
pub struct InstantiateMsg {
    /// Defaults to the instantiating address. Should be a cold wallet.
    pub admin: Option<String>,
    pub verifier_pubkey: Binary,
    /// Defaults to 600 seconds.
    pub max_proof_ttl: Option<u64>,
    /// Check the sender's DID on ME Hub as well as the backend proof. Defaults to false.
    pub chain_identity: Option<bool>,
    /// Defaults to 2 (`KYC_LEVEL_TWO`).
    pub min_kyc_level: Option<u32>,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Escrow exactly `slots * reward_per_slot` umec (no funds when the reward is 0).
    CreateTask {
        slots: u32,
        reward_per_slot: Uint128,
        deadline: u64,
        order_commit: String,
        meta_hash: String,
    },
    /// Claim one slot with a backend-signed proof.
    Claim {
        task_id: u64,
        did: String,
        answer_hash: String,
        expires: u64,
        signature: Binary,
    },
    /// Close a task and refund the unused escrow to its creator. The creator may close at any
    /// time; anyone may close once the deadline has passed or all slots are taken.
    Close { task_id: u64 },
    /// Admin only.
    UpdateConfig {
        admin: Option<String>,
        verifier_pubkey: Option<Binary>,
        paused: Option<bool>,
        max_proof_ttl: Option<u64>,
        chain_identity: Option<bool>,
        min_kyc_level: Option<u32>,
    },
}

#[cw_serde]
pub struct MigrateMsg {}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(Config)]
    Config {},
    #[returns(Task)]
    Task { task_id: u64 },
    #[returns(Option<Task>)]
    TaskByCommit { order_commit: String },
    #[returns(Vec<Task>)]
    Tasks { start_after: Option<u64>, limit: Option<u32> },
    #[returns(Option<Claim>)]
    Claimed { task_id: u64, did: String },
    #[returns(Vec<ClaimEntry>)]
    Claims { task_id: u64, start_after: Option<String>, limit: Option<u32> },
    /// What ME Hub reports for an address, read by the contract through the wasm DID query.
    #[returns(Option<ChainDid>)]
    ChainIdentity { address: String },
}

#[cw_serde]
pub struct ClaimEntry {
    pub did: String,
    pub claim: Claim,
}
