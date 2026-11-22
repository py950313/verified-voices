//! Task escrow for ME ID verified human answers on ME Hub.
//!
//! A creator (a person through ME Pass, or an AI agent with its own key) escrows
//! `slots * reward_per_slot` umec for a task. A respondent claims one slot with a
//! backend-signed proof that binds the task, their address, their DID and the hash of
//! their answers. One DID can claim a task once. Unused escrow goes back to the creator.
//!
//! Identity checking lives in [`identity`] only, so the backend-signed proof can later be
//! replaced by an on-chain DID query without touching the escrow logic.
pub mod contract;
pub mod error;
pub mod identity;
pub mod msg;
pub mod state;

pub use crate::error::ContractError;

#[cfg(test)]
mod tests;
