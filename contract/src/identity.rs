//! Who may claim a slot. This is the only module that knows how identity is checked.
//!
//! Two layers:
//! 1. Always: the backend reads the respondent's DID and KYC from ME Hub, checks the answers and
//!    signs a proof. The contract verifies the signature against the configured public key.
//! 2. When `chain_identity` is on: the contract also asks ME Hub itself, through the wasm Stargate
//!    query `/metaearth.did.Query/Did` (me-hub `6ef90e3`, live on mainnet since the v2.0.18
//!    upgrade), that the sender has an active DID with enough KYC and that it is the DID in the
//!    proof. A leaked backend key then cannot pay addresses without a real ME ID.
//!
//! The escrow logic in `contract.rs` does not change with either layer.
use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Addr, Binary, Deps, Empty, Env, QueryRequest};
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::error::ContractError;
use crate::state::Config;

pub const PROOF_VERSION: &str = "task-escrow/v1";
pub const DID_QUERY_PATH: &str = "/metaearth.did.Query/Did";
pub const DID_ACTIVE: &str = "DID_STATUS_ACTIVE";

pub struct ClaimProof<'a> {
    pub did: &'a str,
    pub answer_hash: &'a str,
    pub expires: u64,
    pub signature: &'a Binary,
}

/// What ME Hub reports for an address.
#[cw_serde]
pub struct ChainDid {
    pub did: String,
    pub status: String,
    /// 0 (none) to 5, from `KYC_LEVEL_*`.
    pub kyc_level: u32,
}

/// The exact text the backend signs (sha256, then secp256k1 with low-S).
pub fn proof_payload(env: &Env, task_id: u64, sender: &Addr, p: &ClaimProof) -> String {
    format!(
        "{}|{}|{}|{}|{}|{}|{}|{}",
        PROOF_VERSION,
        env.block.chain_id,
        env.contract.address,
        task_id,
        sender,
        p.did,
        p.answer_hash,
        p.expires
    )
}

pub fn is_hex64(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn valid_did(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || b":._-".contains(&b))
}

pub fn kyc_rank(level: &str) -> u32 {
    match level {
        "KYC_LEVEL_ONE" => 1,
        "KYC_LEVEL_TWO" => 2,
        "KYC_LEVEL_THREE" => 3,
        "KYC_LEVEL_FOUR" => 4,
        "KYC_LEVEL_FIVE" => 5,
        _ => 0,
    }
}

/// protobuf `metaearth.did.QueryDid { string address = 1; }`
pub fn encode_query_did(address: &str) -> Vec<u8> {
    let mut out = vec![0x0a];
    let mut n = address.len();
    while n >= 0x80 {
        out.push((n as u8 & 0x7f) | 0x80);
        n >>= 7;
    }
    out.push(n as u8);
    out.extend_from_slice(address.as_bytes());
    out
}

// wasmd 0.43 converts Stargate responses to proto JSON (original field names, enums as names).
#[derive(Deserialize)]
struct DidResponse {
    info: DidInfoJson,
}

#[derive(Deserialize)]
struct DidInfoJson {
    #[serde(default)]
    did: String,
    #[serde(default)]
    address: String,
    #[serde(default)]
    status: String,
    #[serde(default, rename = "kycLevel")]
    kyc_level: String,
}

/// Looks the address up on ME Hub. `None` when it has no DID (the chain answers with an error).
pub fn chain_did(deps: Deps, address: &Addr) -> Option<ChainDid> {
    let req: QueryRequest<Empty> = QueryRequest::Stargate {
        path: DID_QUERY_PATH.to_string(),
        data: Binary::from(encode_query_did(address.as_str())),
    };
    let res: DidResponse = deps.querier.query(&req).ok()?;
    let i = res.info;
    if i.did.is_empty() || i.address != address.as_str() {
        return None;
    }
    Some(ChainDid { kyc_level: kyc_rank(&i.kyc_level), did: i.did, status: i.status })
}

pub fn verify(
    deps: Deps,
    env: &Env,
    cfg: &Config,
    task_id: u64,
    sender: &Addr,
    p: &ClaimProof,
) -> Result<(), ContractError> {
    if !valid_did(p.did) {
        return Err(ContractError::Invalid("did".into()));
    }
    if !is_hex64(p.answer_hash) {
        return Err(ContractError::Invalid("answer_hash must be 64 lowercase hex".into()));
    }
    let now = env.block.time.seconds();
    if p.expires <= now || p.expires > now.saturating_add(cfg.max_proof_ttl) {
        return Err(ContractError::ProofExpired);
    }
    let hash = Sha256::digest(proof_payload(env, task_id, sender, p).as_bytes());
    let ok = deps
        .api
        .secp256k1_verify(&hash, p.signature, &cfg.verifier_pubkey)
        .map_err(|_| ContractError::BadSignature)?;
    if !ok {
        return Err(ContractError::BadSignature);
    }
    if cfg.chain_identity {
        let id = chain_did(deps, sender).ok_or(ContractError::NoMeId)?;
        if id.status != DID_ACTIVE {
            return Err(ContractError::NoMeId);
        }
        if id.kyc_level < cfg.min_kyc_level {
            return Err(ContractError::KycTooLow { required: cfg.min_kyc_level });
        }
        if id.did != p.did {
            return Err(ContractError::DidMismatch);
        }
    }
    Ok(())
}
