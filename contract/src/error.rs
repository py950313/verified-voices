use cosmwasm_std::{OverflowError, StdError};
use thiserror::Error;

#[derive(Error, Debug, PartialEq)]
pub enum ContractError {
    #[error("{0}")]
    Std(#[from] StdError),
    #[error("{0}")]
    Overflow(#[from] OverflowError),
    #[error("unauthorized")]
    Unauthorized,
    #[error("contract is paused")]
    Paused,
    #[error("invalid input: {0}")]
    Invalid(String),
    #[error("funds must be exactly {expected} umec")]
    WrongFunds { expected: String },
    #[error("order commitment already used")]
    CommitUsed,
    #[error("task {0} not found")]
    TaskNotFound(u64),
    #[error("task is closed")]
    TaskClosed,
    #[error("task deadline has passed")]
    Expired,
    #[error("all slots are taken")]
    Full,
    #[error("this DID already claimed this task")]
    AlreadyClaimedDid,
    #[error("this address already claimed this task")]
    AlreadyClaimedAddress,
    #[error("proof expired or valid for too long")]
    ProofExpired,
    #[error("bad proof signature")]
    BadSignature,
    #[error("sender has no active ME ID on chain")]
    NoMeId,
    #[error("sender's ME ID KYC level is below {required}")]
    KycTooLow { required: u32 },
    #[error("proof DID does not match the sender's ME ID on chain")]
    DidMismatch,
    #[error("migration from {0} is not supported")]
    WrongContract(String),
    #[error("task can only be closed by its creator before the deadline unless all slots are taken")]
    CannotCloseYet,
}
