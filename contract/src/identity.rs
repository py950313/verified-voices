//! Who may claim a slot. This is the only module that knows how identity is checked.
//!
//! Today: the backend reads the respondent's DID and KYC from ME Hub REST, checks the answers,
//! and signs a proof. The contract verifies the signature against the configured public key.
//! Later, when the chain's wasm DID query is live on mainnet, `verify` can query
//! `/metaearth.did.Query/Did` itself; the escrow logic in `contract.rs` does not change.
use cosmwasm_std::{Addr, Binary, Deps, Env};
use sha2::{Digest, Sha256};

use crate::error::ContractError;
use crate::state::Config;

pub const PROOF_VERSION: &str = "task-escrow/v1";

pub struct ClaimProof<'a> {
    pub did: &'a str,
    pub answer_hash: &'a str,
    pub expires: u64,
    pub signature: &'a Binary,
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
    Ok(())
}
