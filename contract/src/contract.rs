#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    coins, to_json_binary, BankMsg, Binary, Deps, DepsMut, Env, MessageInfo, Order, Response,
    StdResult, Uint128,
};
use cw_storage_plus::Bound;

use crate::error::ContractError;
use crate::identity::{self, is_hex64, ClaimProof};
use crate::msg::{ClaimEntry, ExecuteMsg, InstantiateMsg, MigrateMsg, QueryMsg};
use crate::state::{
    default_min_kyc, Claim, Config, Task, TaskStatus, CLAIMED_BY_ADDR, CLAIMS, CONFIG, DENOM,
    NEXT_TASK_ID, TASKS, TASK_BY_COMMIT,
};

const CONTRACT_NAME: &str = "crates.io:task-escrow";
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");
const MAX_SLOTS: u32 = 10_000;
const MAX_DURATION: u64 = 90 * 24 * 3600;
const MAX_TTL: u64 = 3600;

fn check_pubkey(pk: &Binary) -> Result<(), ContractError> {
    if pk.len() != 33 || !(pk[0] == 2 || pk[0] == 3) {
        return Err(ContractError::Invalid(
            "verifier_pubkey must be a 33-byte compressed key".into(),
        ));
    }
    Ok(())
}

fn check_ttl(ttl: u64) -> Result<(), ContractError> {
    if ttl == 0 || ttl > MAX_TTL {
        return Err(ContractError::Invalid("max_proof_ttl".into()));
    }
    Ok(())
}

fn check_kyc(level: u32) -> Result<(), ContractError> {
    if !(1..=5).contains(&level) {
        return Err(ContractError::Invalid("min_kyc_level must be 1..=5".into()));
    }
    Ok(())
}

fn no_funds(info: &MessageInfo) -> Result<(), ContractError> {
    if !info.funds.is_empty() {
        return Err(ContractError::WrongFunds { expected: "0".into() });
    }
    Ok(())
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: InstantiateMsg,
) -> Result<Response, ContractError> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    check_pubkey(&msg.verifier_pubkey)?;
    let admin = match msg.admin {
        Some(a) => deps.api.addr_validate(&a)?,
        None => info.sender,
    };
    let ttl = msg.max_proof_ttl.unwrap_or(600);
    check_ttl(ttl)?;
    let min_kyc_level = msg.min_kyc_level.unwrap_or_else(default_min_kyc);
    check_kyc(min_kyc_level)?;
    let chain_identity = msg.chain_identity.unwrap_or(false);
    CONFIG.save(
        deps.storage,
        &Config {
            admin: admin.clone(),
            verifier_pubkey: msg.verifier_pubkey,
            paused: false,
            max_proof_ttl: ttl,
            chain_identity,
            min_kyc_level,
        },
    )?;
    NEXT_TASK_ID.save(deps.storage, &1)?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("admin", admin)
        .add_attribute("chain_identity", chain_identity.to_string()))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    match msg {
        ExecuteMsg::CreateTask {
            slots,
            reward_per_slot,
            deadline,
            order_commit,
            meta_hash,
        } => create_task(deps, env, info, slots, reward_per_slot, deadline, order_commit, meta_hash),
        ExecuteMsg::Claim {
            task_id,
            did,
            answer_hash,
            expires,
            signature,
        } => {
            let proof = ClaimProof {
                did: &did,
                answer_hash: &answer_hash,
                expires,
                signature: &signature,
            };
            claim(deps, env, info, task_id, proof)
        }
        ExecuteMsg::Close { task_id } => close(deps, env, info, task_id),
        ExecuteMsg::UpdateConfig {
            admin,
            verifier_pubkey,
            paused,
            max_proof_ttl,
            chain_identity,
            min_kyc_level,
        } => {
            let mut cfg = CONFIG.load(deps.storage)?;
            if info.sender != cfg.admin {
                return Err(ContractError::Unauthorized);
            }
            no_funds(&info)?;
            if let Some(a) = admin {
                cfg.admin = deps.api.addr_validate(&a)?;
            }
            if let Some(pk) = verifier_pubkey {
                check_pubkey(&pk)?;
                cfg.verifier_pubkey = pk;
            }
            if let Some(p) = paused {
                cfg.paused = p;
            }
            if let Some(t) = max_proof_ttl {
                check_ttl(t)?;
                cfg.max_proof_ttl = t;
            }
            if let Some(c) = chain_identity {
                cfg.chain_identity = c;
            }
            if let Some(k) = min_kyc_level {
                check_kyc(k)?;
                cfg.min_kyc_level = k;
            }
            CONFIG.save(deps.storage, &cfg)?;
            Ok(Response::new().add_attribute("action", "update_config"))
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn create_task(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    slots: u32,
    reward_per_slot: Uint128,
    deadline: u64,
    order_commit: String,
    meta_hash: String,
) -> Result<Response, ContractError> {
    let cfg = CONFIG.load(deps.storage)?;
    if cfg.paused {
        return Err(ContractError::Paused);
    }
    if slots == 0 || slots > MAX_SLOTS {
        return Err(ContractError::Invalid(format!("slots must be 1..={MAX_SLOTS}")));
    }
    let now = env.block.time.seconds();
    if deadline <= now || deadline > now + MAX_DURATION {
        return Err(ContractError::Invalid("deadline must be within the next 90 days".into()));
    }
    if !is_hex64(&order_commit) || !is_hex64(&meta_hash) {
        return Err(ContractError::Invalid(
            "order_commit and meta_hash must be 64 lowercase hex".into(),
        ));
    }
    if TASK_BY_COMMIT.has(deps.storage, &order_commit) {
        return Err(ContractError::CommitUsed);
    }
    let total = reward_per_slot.checked_mul(Uint128::from(slots))?;
    let paid_ok = if total.is_zero() {
        info.funds.is_empty()
    } else {
        info.funds.len() == 1 && info.funds[0].denom == DENOM && info.funds[0].amount == total
    };
    if !paid_ok {
        return Err(ContractError::WrongFunds { expected: total.to_string() });
    }
    let id = NEXT_TASK_ID.load(deps.storage)?;
    NEXT_TASK_ID.save(deps.storage, &(id + 1))?;
    let task = Task {
        id,
        creator: info.sender.clone(),
        order_commit: order_commit.clone(),
        meta_hash,
        slots,
        claimed: 0,
        reward_per_slot,
        escrow: total,
        deadline,
        created_at: now,
        status: TaskStatus::Open,
        refunded: Uint128::zero(),
    };
    TASKS.save(deps.storage, id, &task)?;
    TASK_BY_COMMIT.save(deps.storage, &order_commit, &id)?;
    Ok(Response::new()
        .add_attribute("action", "create_task")
        .add_attribute("task_id", id.to_string())
        .add_attribute("creator", info.sender)
        .add_attribute("order_commit", order_commit)
        .add_attribute("escrow", total))
}

fn claim(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    task_id: u64,
    proof: ClaimProof,
) -> Result<Response, ContractError> {
    let cfg = CONFIG.load(deps.storage)?;
    if cfg.paused {
        return Err(ContractError::Paused);
    }
    no_funds(&info)?;
    let mut task = TASKS
        .may_load(deps.storage, task_id)?
        .ok_or(ContractError::TaskNotFound(task_id))?;
    if task.status != TaskStatus::Open {
        return Err(ContractError::TaskClosed);
    }
    if env.block.time.seconds() >= task.deadline {
        return Err(ContractError::Expired);
    }
    if task.claimed >= task.slots {
        return Err(ContractError::Full);
    }
    identity::verify(deps.as_ref(), &env, &cfg, task_id, &info.sender, &proof)?;
    if CLAIMS.has(deps.storage, (task_id, proof.did)) {
        return Err(ContractError::AlreadyClaimedDid);
    }
    if CLAIMED_BY_ADDR.has(deps.storage, (task_id, &info.sender)) {
        return Err(ContractError::AlreadyClaimedAddress);
    }
    CLAIMS.save(
        deps.storage,
        (task_id, proof.did),
        &Claim {
            address: info.sender.clone(),
            answer_hash: proof.answer_hash.to_string(),
            at: env.block.time.seconds(),
        },
    )?;
    CLAIMED_BY_ADDR.save(deps.storage, (task_id, &info.sender), &proof.did.to_string())?;
    task.claimed += 1;
    task.escrow = task.escrow.checked_sub(task.reward_per_slot)?;
    TASKS.save(deps.storage, task_id, &task)?;
    let mut res = Response::new()
        .add_attribute("action", "claim")
        .add_attribute("task_id", task_id.to_string())
        .add_attribute("respondent", info.sender.clone())
        .add_attribute("reward", task.reward_per_slot);
    if !task.reward_per_slot.is_zero() {
        res = res.add_message(BankMsg::Send {
            to_address: info.sender.into_string(),
            amount: coins(task.reward_per_slot.u128(), DENOM),
        });
    }
    Ok(res)
}

fn close(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    task_id: u64,
) -> Result<Response, ContractError> {
    no_funds(&info)?;
    let mut task = TASKS
        .may_load(deps.storage, task_id)?
        .ok_or(ContractError::TaskNotFound(task_id))?;
    if task.status != TaskStatus::Open {
        return Err(ContractError::TaskClosed);
    }
    let over = env.block.time.seconds() >= task.deadline || task.claimed >= task.slots;
    if info.sender != task.creator && !over {
        return Err(ContractError::CannotCloseYet);
    }
    let refund = task.escrow;
    task.status = TaskStatus::Closed;
    task.refunded = refund;
    task.escrow = Uint128::zero();
    TASKS.save(deps.storage, task_id, &task)?;
    let mut res = Response::new()
        .add_attribute("action", "close")
        .add_attribute("task_id", task_id.to_string())
        .add_attribute("refund", refund);
    if !refund.is_zero() {
        res = res.add_message(BankMsg::Send {
            to_address: task.creator.into_string(),
            amount: coins(refund.u128(), DENOM),
        });
    }
    Ok(res)
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::Config {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::Task { task_id } => to_json_binary(&TASKS.load(deps.storage, task_id)?),
        QueryMsg::TaskByCommit { order_commit } => {
            let task = match TASK_BY_COMMIT.may_load(deps.storage, &order_commit)? {
                Some(id) => Some(TASKS.load(deps.storage, id)?),
                None => None,
            };
            to_json_binary(&task)
        }
        QueryMsg::Tasks { start_after, limit } => {
            let limit = limit.unwrap_or(30).min(100) as usize;
            let tasks: StdResult<Vec<Task>> = TASKS
                .range(deps.storage, start_after.map(Bound::exclusive), None, Order::Ascending)
                .take(limit)
                .map(|r| r.map(|(_, t)| t))
                .collect();
            to_json_binary(&tasks?)
        }
        QueryMsg::Claimed { task_id, did } => {
            to_json_binary(&CLAIMS.may_load(deps.storage, (task_id, &did))?)
        }
        QueryMsg::Claims {
            task_id,
            start_after,
            limit,
        } => {
            let limit = limit.unwrap_or(100).min(300) as usize;
            let start = start_after.as_deref().map(Bound::exclusive);
            let claims: StdResult<Vec<ClaimEntry>> = CLAIMS
                .prefix(task_id)
                .range(deps.storage, start, None, Order::Ascending)
                .take(limit)
                .map(|r| r.map(|(did, claim)| ClaimEntry { did, claim }))
                .collect();
            to_json_binary(&claims?)
        }
        QueryMsg::ChainIdentity { address } => {
            let addr = deps.api.addr_validate(&address)?;
            to_json_binary(&identity::chain_did(deps, &addr))
        }
    }
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> Result<Response, ContractError> {
    let old = cw2::get_contract_version(deps.storage)?;
    if old.contract != CONTRACT_NAME {
        return Err(ContractError::WrongContract(old.contract));
    }
    // Configs stored before 0.2.0 load with chain_identity = false and min_kyc_level = 2.
    let cfg = CONFIG.load(deps.storage)?;
    CONFIG.save(deps.storage, &cfg)?;
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new()
        .add_attribute("action", "migrate")
        .add_attribute("from_version", old.version)
        .add_attribute("to_version", CONTRACT_VERSION))
}
