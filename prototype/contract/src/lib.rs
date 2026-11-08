//! PROTOTYPE - throwaway risk spike. Answers:
//! 1. Does a cosmwasm-std 1.5 contract deploy on ME Hub (wasmd 0.43 / wasmvm 1.4.1)?
//! 2. Can ME Pass execute it, and in which unit do attached `funds` arrive?
//! 3. Does `secp256k1_verify` work on chain for backend-signed attestations?
use cosmwasm_schema::cw_serde;
use cosmwasm_std::{
    entry_point, to_json_binary, Addr, Binary, Coin, Deps, DepsMut, Env, MessageInfo, Response,
    StdError, StdResult,
};
use cw_storage_plus::Item;
use sha2::{Digest, Sha256};

#[cw_serde]
pub struct State {
    pub verifier_pubkey: Binary,
    pub ping_count: u64,
    pub last_sender: Option<Addr>,
    pub last_funds: Vec<Coin>,
    pub last_note: String,
    pub attest_ok_count: u64,
    pub last_attest_payload: String,
}

const STATE: Item<State> = Item::new("state");

#[cw_serde]
pub struct InstantiateMsg {
    /// 33-byte compressed secp256k1 public key of the backend, base64.
    pub verifier_pubkey: Binary,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Records sender and attached funds.
    Ping { note: String },
    /// Verifies a backend signature over sha256(payload).
    Attest { payload: String, signature: Binary },
}

#[cw_serde]
pub enum QueryMsg {
    State {},
}

#[entry_point]
pub fn instantiate(deps: DepsMut, _env: Env, _info: MessageInfo, msg: InstantiateMsg) -> StdResult<Response> {
    STATE.save(
        deps.storage,
        &State {
            verifier_pubkey: msg.verifier_pubkey,
            ping_count: 0,
            last_sender: None,
            last_funds: vec![],
            last_note: String::new(),
            attest_ok_count: 0,
            last_attest_payload: String::new(),
        },
    )?;
    Ok(Response::new().add_attribute("action", "instantiate"))
}

#[entry_point]
pub fn execute(deps: DepsMut, _env: Env, info: MessageInfo, msg: ExecuteMsg) -> StdResult<Response> {
    let mut s = STATE.load(deps.storage)?;
    match msg {
        ExecuteMsg::Ping { note } => {
            s.ping_count += 1;
            s.last_sender = Some(info.sender.clone());
            s.last_funds = info.funds.clone();
            s.last_note = note;
            STATE.save(deps.storage, &s)?;
            let funds: Vec<String> = info.funds.iter().map(|c| c.to_string()).collect();
            Ok(Response::new()
                .add_attribute("action", "ping")
                .add_attribute("sender", info.sender)
                .add_attribute("funds", funds.join(",")))
        }
        ExecuteMsg::Attest { payload, signature } => {
            let hash = Sha256::digest(payload.as_bytes());
            let ok = deps
                .api
                .secp256k1_verify(&hash, &signature, &s.verifier_pubkey)
                .map_err(|e| StdError::generic_err(format!("verify error: {e}")))?;
            if !ok {
                return Err(StdError::generic_err("bad signature"));
            }
            s.attest_ok_count += 1;
            s.last_attest_payload = payload;
            STATE.save(deps.storage, &s)?;
            Ok(Response::new().add_attribute("action", "attest").add_attribute("sender", info.sender))
        }
    }
}

#[entry_point]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::State {} => to_json_binary(&STATE.load(deps.storage)?),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cosmwasm_std::testing::{mock_dependencies, mock_env, mock_info};

    #[test]
    fn node_signature_verifies() {
        let mut deps = mock_dependencies();
        let pk = Binary::from_base64("AyjEoR6s/r5k4L6ChYzJcAWkGchhapCoO1T6qD35lLZy").unwrap();
        instantiate(deps.as_mut(), mock_env(), mock_info("a", &[]), InstantiateMsg { verifier_pubkey: pk }).unwrap();
        let sig = Binary::from_base64("8QYJxyce0iy0HpwMjLkHqQ6KvfSaF4V8lw1lQ/NyrOtV3TjB9XRX5/yUo+2olceb0VLPi2YG8dBfb2xwL6nbxA==").unwrap();
        execute(deps.as_mut(), mock_env(), mock_info("b", &[]), ExecuteMsg::Attest { payload: "hello".into(), signature: sig.clone() }).unwrap();
        let bad = execute(deps.as_mut(), mock_env(), mock_info("b", &[]), ExecuteMsg::Attest { payload: "hellO".into(), signature: sig });
        assert!(bad.is_err());
    }
}
