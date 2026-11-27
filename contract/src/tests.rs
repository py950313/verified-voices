//! Full-flow tests on cw-multi-test with real secp256k1 signatures (k256), so the signature
//! path is the same one the chain runs. They protect the escrow accounting and the claim rules;
//! they fail if funds can be taken twice, by the wrong address, with an altered proof, or after
//! a task is closed. Passing does NOT prove the backend signs the same payload format; the
//! backend has its own test against `proof_payload`.
use std::collections::HashMap;

use cosmwasm_std::testing::{MockApi, MockStorage};
use cosmwasm_std::{coin, coins, Addr, Api, Binary, BlockInfo, Empty, Querier, Storage, Uint128};
use cw_multi_test::error::{bail, AnyResult};
use cw_multi_test::{
    App, AppBuilder, BankKeeper, Contract, ContractWrapper, DistributionKeeper, Executor, FailingModule,
    GovFailingModule, IbcFailingModule, StakeKeeper, Stargate, WasmKeeper,
};
use k256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};

use crate::contract::{execute, instantiate, migrate, query};
use crate::identity::PROOF_VERSION;
use crate::msg::{ExecuteMsg, InstantiateMsg, QueryMsg};
use crate::state::{Task, TaskStatus};
use crate::ContractError;

const DENOM: &str = "umec";

/// Stands in for ME Hub's `/metaearth.did.Query/Did`: address -> (did, status, kyc level), answered
/// in the proto JSON shape wasmd 0.43 returns. Unknown addresses fail like the chain does.
#[derive(Default)]
struct DidRegistry(HashMap<String, (String, String, String)>);

impl Stargate for DidRegistry {
    fn query(&self, _: &dyn Api, _: &dyn Storage, _: &dyn Querier, _: &BlockInfo, path: String, data: Binary) -> AnyResult<Binary> {
        if path != crate::identity::DID_QUERY_PATH {
            bail!("path not allowed: {path}");
        }
        assert_eq!(data[0], 0x0a, "field 1, length-delimited");
        let address = std::str::from_utf8(&data[2..2 + data[1] as usize]).unwrap();
        match self.0.get(address) {
            Some((did, status, kyc)) => {
                let json = format!(
                    r#"{{"info":{{"did":"{did}","address":"{address}","pubkey":"","status":"{status}","regionId":"","kycLevel":"{kyc}","sub_account":""}}}}"#
                );
                Ok(Binary::from(json.into_bytes()))
            }
            None => bail!("codespace did code 111: DID not found"),
        }
    }
}

type TestApp = App<
    BankKeeper,
    MockApi,
    MockStorage,
    FailingModule<Empty, Empty, Empty>,
    WasmKeeper<Empty, Empty>,
    StakeKeeper,
    DistributionKeeper,
    IbcFailingModule,
    GovFailingModule,
    DidRegistry,
>;

fn registry() -> DidRegistry {
    let mut m = HashMap::new();
    for (addr, status, kyc) in [
        ("alice", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
        ("bob", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
        ("carol", "DID_STATUS_ACTIVE", "KYC_LEVEL_TWO"),
        ("basic", "DID_STATUS_ACTIVE", "KYC_LEVEL_ONE"),
        ("frozen", "DID_STATUS_INACTIVE", "KYC_LEVEL_TWO"),
    ] {
        m.insert(addr.to_string(), (format!("did:me:{addr}"), status.to_string(), kyc.to_string()));
    }
    DidRegistry(m)
}

fn escrow_contract() -> Box<dyn Contract<Empty>> {
    Box::new(ContractWrapper::new(execute, instantiate, query).with_migrate(migrate))
}

fn hex64(seed: &str) -> String {
    hex::encode(Sha256::digest(seed.as_bytes()))
}

struct Env {
    app: TestApp,
    contract: Addr,
    key: SigningKey,
}

fn setup() -> Env {
    let mut app = AppBuilder::new().with_stargate(registry()).build(|router, _, storage| {
        // The creator also holds a foreign denom to check it is refused as payment.
        let funds = vec![coin(1_000, "uatom"), coin(1_000_000, DENOM)];
        router.bank.init_balance(storage, &Addr::unchecked("creator"), funds).unwrap();
    });
    let code = app.store_code(escrow_contract());
    let key = SigningKey::from_slice(&Sha256::digest(b"backend test key")).unwrap();
    let pubkey = key.verifying_key().to_encoded_point(true);
    let contract = app
        .instantiate_contract(
            code,
            Addr::unchecked("admin"),
            &InstantiateMsg {
                admin: None,
                verifier_pubkey: Binary::from(pubkey.as_bytes()),
                max_proof_ttl: None,
                chain_identity: None,
                min_kyc_level: None,
            },
            &[],
            "escrow",
            Some("admin".into()),
        )
        .unwrap();
    Env { app, contract, key }
}

impl Env {
    fn now(&self) -> u64 {
        self.app.block_info().time.seconds()
    }

    fn create(&mut self, slots: u32, reward: u128, commit: &str) -> Result<u64, ContractError> {
        let total = reward * slots as u128;
        let funds = if total == 0 { vec![] } else { coins(total, DENOM) };
        let deadline = self.now() + 3600;
        let res = self
            .app
            .execute_contract(
                Addr::unchecked("creator"),
                self.contract.clone(),
                &ExecuteMsg::CreateTask {
                    slots,
                    reward_per_slot: Uint128::new(reward),
                    deadline,
                    order_commit: hex64(commit),
                    meta_hash: hex64("meta"),
                },
                &funds,
            )
            .map_err(|e| e.downcast::<ContractError>().unwrap())?;
        let id = res
            .events
            .iter()
            .flat_map(|e| e.attributes.iter())
            .find(|a| a.key == "task_id")
            .unwrap()
            .value
            .parse()
            .unwrap();
        Ok(id)
    }

    fn sign(&self, task_id: u64, sender: &str, did: &str, answer_hash: &str, expires: u64) -> Binary {
        let payload = format!(
            "{}|{}|{}|{}|{}|{}|{}|{}",
            PROOF_VERSION,
            self.app.block_info().chain_id,
            self.contract,
            task_id,
            sender,
            did,
            answer_hash,
            expires
        );
        let digest = Sha256::digest(payload.as_bytes());
        let sig: Signature = self.key.sign_prehash(&digest).unwrap();
        let sig = sig.normalize_s().unwrap_or(sig);
        Binary::from(sig.to_bytes().to_vec())
    }

    fn claim_with(
        &mut self,
        sender: &str,
        task_id: u64,
        did: &str,
        answer_hash: &str,
        expires: u64,
        signature: Binary,
    ) -> Result<(), ContractError> {
        self.app
            .execute_contract(
                Addr::unchecked(sender),
                self.contract.clone(),
                &ExecuteMsg::Claim { task_id, did: did.into(), answer_hash: answer_hash.into(), expires, signature },
                &[],
            )
            .map(|_| ())
            .map_err(|e| e.downcast::<ContractError>().unwrap())
    }

    fn claim(&mut self, sender: &str, task_id: u64, did: &str) -> Result<(), ContractError> {
        let ah = hex64(&format!("answers of {did}"));
        let exp = self.now() + 300;
        let sig = self.sign(task_id, sender, did, &ah, exp);
        self.claim_with(sender, task_id, did, &ah, exp, sig)
    }

    fn close(&mut self, sender: &str, task_id: u64) -> Result<(), ContractError> {
        self.app
            .execute_contract(Addr::unchecked(sender), self.contract.clone(), &ExecuteMsg::Close { task_id }, &[])
            .map(|_| ())
            .map_err(|e| e.downcast::<ContractError>().unwrap())
    }

    fn task(&self, task_id: u64) -> Task {
        self.app.wrap().query_wasm_smart(&self.contract, &QueryMsg::Task { task_id }).unwrap()
    }

    fn balance(&self, who: &str) -> u128 {
        self.app.wrap().query_balance(who, DENOM).unwrap().amount.u128()
    }

    fn advance(&mut self, secs: u64) {
        self.app.update_block(|b| {
            b.time = b.time.plus_seconds(secs);
            b.height += secs / 5 + 1;
        });
    }
}

#[test]
fn create_requires_exact_funds() {
    let mut t = setup();
    let deadline = t.now() + 3600;
    let mk = |reward: u128| ExecuteMsg::CreateTask {
        slots: 3,
        reward_per_slot: Uint128::new(reward),
        deadline,
        order_commit: hex64("c1"),
        meta_hash: hex64("m"),
    };
    for funds in [coins(299, DENOM), coins(301, DENOM), coins(300, "uatom"), vec![]] {
        let err = t
            .app
            .execute_contract(Addr::unchecked("creator"), t.contract.clone(), &mk(100), &funds)
            .unwrap_err();
        assert_eq!(err.downcast::<ContractError>().unwrap(), ContractError::WrongFunds { expected: "300".into() });
    }
    let id = t.create(3, 100, "c1").unwrap();
    assert_eq!(t.task(id).escrow, Uint128::new(300));
    assert_eq!(t.balance("creator"), 1_000_000 - 300);
    // The same commitment cannot open a second task (it would let one secret claim two tasks).
    assert_eq!(t.create(1, 100, "c1").unwrap_err(), ContractError::CommitUsed);
    // A zero-reward task takes no funds.
    let z = t.create(5, 0, "c2").unwrap();
    assert_eq!(t.task(z).escrow, Uint128::zero());
}

#[test]
fn claim_pays_once_per_did_and_per_address() {
    let mut t = setup();
    let id = t.create(3, 100, "c").unwrap();
    t.claim("alice", id, "did:me:alice").unwrap();
    assert_eq!(t.balance("alice"), 100);
    assert_eq!(t.claim("alice", id, "did:me:alice").unwrap_err(), ContractError::AlreadyClaimedDid);
    // A new DID for the same address (the backend should never sign this, but the contract also refuses).
    assert_eq!(t.claim("alice", id, "did:me:other").unwrap_err(), ContractError::AlreadyClaimedAddress);
    t.claim("bob", id, "did:me:bob").unwrap();
    let task = t.task(id);
    assert_eq!((task.claimed, task.escrow), (2, Uint128::new(100)));
}

#[test]
fn proof_is_bound_to_sender_answers_and_time() {
    let mut t = setup();
    let id = t.create(3, 100, "c").unwrap();
    let ah = hex64("a");
    let exp = t.now() + 300;
    let sig = t.sign(id, "alice", "did:me:alice", &ah, exp);
    // Someone else submitting Alice's proof.
    assert_eq!(t.claim_with("bob", id, "did:me:alice", &ah, exp, sig.clone()).unwrap_err(), ContractError::BadSignature);
    // Answers swapped after signing.
    assert_eq!(t.claim_with("alice", id, "did:me:alice", &hex64("b"), exp, sig.clone()).unwrap_err(), ContractError::BadSignature);
    // Different task.
    let id2 = t.create(1, 100, "c2").unwrap();
    assert_eq!(t.claim_with("alice", id2, "did:me:alice", &ah, exp, sig.clone()).unwrap_err(), ContractError::BadSignature);
    // Too long a validity window.
    let far = t.now() + 601;
    let sig_far = t.sign(id, "alice", "did:me:alice", &ah, far);
    assert_eq!(t.claim_with("alice", id, "did:me:alice", &ah, far, sig_far).unwrap_err(), ContractError::ProofExpired);
    // Expired.
    t.advance(301);
    assert_eq!(t.claim_with("alice", id, "did:me:alice", &ah, exp, sig).unwrap_err(), ContractError::ProofExpired);
    assert_eq!(t.balance("alice"), 0);
}

#[test]
fn slots_deadline_and_close() {
    let mut t = setup();
    let id = t.create(2, 100, "c").unwrap();
    // Nobody but the creator can close an open, unfilled task before its deadline.
    assert_eq!(t.close("bob", id).unwrap_err(), ContractError::CannotCloseYet);
    t.claim("alice", id, "did:me:alice").unwrap();
    t.claim("bob", id, "did:me:bob").unwrap();
    assert_eq!(t.claim("carol", id, "did:me:carol").unwrap_err(), ContractError::Full);
    // Full: anyone may close; nothing left to refund.
    t.close("carol", id).unwrap();
    assert_eq!(t.task(id).status, TaskStatus::Closed);

    let id2 = t.create(5, 100, "c2").unwrap();
    t.claim("alice", id2, "did:me:alice").unwrap();
    let before = t.balance("creator");
    t.close("creator", id2).unwrap();
    assert_eq!(t.balance("creator"), before + 400);
    assert_eq!(t.task(id2).refunded, Uint128::new(400));
    assert_eq!(t.claim("bob", id2, "did:me:bob").unwrap_err(), ContractError::TaskClosed);
    assert_eq!(t.close("creator", id2).unwrap_err(), ContractError::TaskClosed);

    let id3 = t.create(5, 100, "c3").unwrap();
    t.advance(3600);
    assert_eq!(t.claim("alice", id3, "did:me:alice").unwrap_err(), ContractError::Expired);
    let before = t.balance("creator");
    t.close("bob", id3).unwrap(); // past the deadline anyone may trigger the refund
    assert_eq!(t.balance("creator"), before + 500);
}

#[test]
fn escrow_is_separate_per_task() {
    let mut t = setup();
    let a = t.create(1, 100, "a").unwrap();
    let b = t.create(1, 200, "b").unwrap();
    t.claim("alice", a, "did:me:alice").unwrap();
    // Task a is empty now; its claims cannot dip into task b's escrow.
    assert_eq!(t.claim("bob", a, "did:me:bob").unwrap_err(), ContractError::Full);
    assert_eq!(t.task(b).escrow, Uint128::new(200));
    assert_eq!(t.balance(t.contract.as_str()), 200);
}

#[test]
fn admin_can_pause_and_rotate_key() {
    let mut t = setup();
    let id = t.create(2, 100, "c").unwrap();
    let pause = ExecuteMsg::UpdateConfig { admin: None, verifier_pubkey: None, paused: Some(true), max_proof_ttl: None, chain_identity: None, min_kyc_level: None };
    let err = t.app.execute_contract(Addr::unchecked("bob"), t.contract.clone(), &pause, &[]).unwrap_err();
    assert_eq!(err.downcast::<ContractError>().unwrap(), ContractError::Unauthorized);
    t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &pause, &[]).unwrap();
    assert_eq!(t.claim("alice", id, "did:me:alice").unwrap_err(), ContractError::Paused);
    // Closing still works while paused so creators can always get their money back.
    t.close("creator", id).unwrap();

    let unpause = ExecuteMsg::UpdateConfig { admin: None, verifier_pubkey: None, paused: Some(false), max_proof_ttl: None, chain_identity: None, min_kyc_level: None };
    t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &unpause, &[]).unwrap();
    let id2 = t.create(2, 100, "c2").unwrap();
    let new_key = SigningKey::from_slice(&Sha256::digest(b"rotated")).unwrap();
    let rotate = ExecuteMsg::UpdateConfig {
        admin: None,
        verifier_pubkey: Some(Binary::from(new_key.verifying_key().to_encoded_point(true).as_bytes())),
        paused: None,
        max_proof_ttl: None,
        chain_identity: None,
        min_kyc_level: None,
    };
    t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &rotate, &[]).unwrap();
    // Proofs from the old (possibly leaked) key stop working.
    assert_eq!(t.claim("alice", id2, "did:me:alice").unwrap_err(), ContractError::BadSignature);
    t.key = new_key;
    t.claim("alice", id2, "did:me:alice").unwrap();
}

/// The backend (Node) and the contract (Rust) must agree on the proof payload byte for byte.
/// testdata/node_vector.json is produced by server/test/make-vector.ts with the backend's own
/// signing code. Fails if either side changes the payload format or the signature encoding.
#[test]
fn node_signed_proof_verifies() {
    use crate::identity::{verify, ClaimProof};
    use crate::state::Config;
    use cosmwasm_std::testing::{mock_dependencies, mock_env};

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Vector {
        pubkey: Binary,
        signature: Binary,
        chain_id: String,
        contract: String,
        task_id: u64,
        sender: String,
        did: String,
        answer_hash: String,
        expires: u64,
    }
    let v: Vector = cosmwasm_std::from_json(include_bytes!("../testdata/node_vector.json")).unwrap();
    let deps = mock_dependencies();
    let env = mock_env();
    assert_eq!((env.block.chain_id.as_str(), env.contract.address.as_str()), (v.chain_id.as_str(), v.contract.as_str()));
    let cfg = Config {
        admin: Addr::unchecked("admin"),
        verifier_pubkey: v.pubkey,
        paused: false,
        max_proof_ttl: 600,
        chain_identity: false,
        min_kyc_level: 2,
    };
    let proof = ClaimProof { did: &v.did, answer_hash: &v.answer_hash, expires: v.expires, signature: &v.signature };
    verify(deps.as_ref(), &env, &cfg, v.task_id, &Addr::unchecked(&v.sender), &proof).unwrap();
    let wrong_sender = verify(deps.as_ref(), &env, &cfg, v.task_id, &Addr::unchecked("bob"), &proof);
    assert_eq!(wrong_sender.unwrap_err(), ContractError::BadSignature);
}

impl Env {
    fn update(&mut self, chain_identity: Option<bool>, min_kyc_level: Option<u32>) {
        let msg = ExecuteMsg::UpdateConfig {
            admin: None,
            verifier_pubkey: None,
            paused: None,
            max_proof_ttl: None,
            chain_identity,
            min_kyc_level,
        };
        self.app.execute_contract(Addr::unchecked("admin"), self.contract.clone(), &msg, &[]).unwrap();
    }
}

/// With `chain_identity` on, a valid backend proof is not enough: ME Hub must report an active
/// DID with advanced KYC for the sender, and it must be the DID in the proof. This is what stops
/// a leaked backend key from paying wallets that have no ME ID. Fails if any of those checks is
/// skipped, or if the check applies while the flag is off.
#[test]
fn chain_identity_requires_matching_active_did() {
    let mut t = setup();
    let id = t.create(10, 100, "c").unwrap();
    // Off (the default, used with testnet development identities): the proof alone is accepted.
    t.claim("nobody", id, "did:me:nobody").unwrap();

    t.update(Some(true), None);
    assert_eq!(t.claim("stranger", id, "did:me:stranger").unwrap_err(), ContractError::NoMeId);
    assert_eq!(t.claim("frozen", id, "did:me:frozen").unwrap_err(), ContractError::NoMeId);
    assert_eq!(t.claim("basic", id, "did:me:basic").unwrap_err(), ContractError::KycTooLow { required: 2 });
    // A proof naming someone else's DID (for example forged with a leaked key) is refused.
    assert_eq!(t.claim("bob", id, "did:me:alice").unwrap_err(), ContractError::DidMismatch);
    t.claim("alice", id, "did:me:alice").unwrap();
    assert_eq!(t.balance("alice"), 100);
    // A bad signature is still refused, whatever the chain says.
    let exp = t.now() + 300;
    let wrong = t.sign(id, "bob", "did:me:bob", &hex64("y"), exp);
    assert_eq!(t.claim_with("bob", id, "did:me:bob", &hex64("x"), exp, wrong).unwrap_err(), ContractError::BadSignature);

    // The level is configurable; 1 lets basic KYC in.
    t.update(None, Some(1));
    t.claim("basic", id, "did:me:basic").unwrap();
    let bad_level = ExecuteMsg::UpdateConfig {
        admin: None,
        verifier_pubkey: None,
        paused: None,
        max_proof_ttl: None,
        chain_identity: None,
        min_kyc_level: Some(0),
    };
    assert!(t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &bad_level, &[]).is_err());
}

#[test]
fn chain_identity_query() {
    use crate::identity::ChainDid;
    let t = setup();
    let q = |addr: &str| -> Option<ChainDid> {
        t.app.wrap().query_wasm_smart(&t.contract, &QueryMsg::ChainIdentity { address: addr.into() }).unwrap()
    };
    assert_eq!(
        q("alice"),
        Some(ChainDid { did: "did:me:alice".into(), status: "DID_STATUS_ACTIVE".into(), kyc_level: 2 })
    );
    assert_eq!(q("basic").unwrap().kyc_level, 1);
    assert_eq!(q("stranger"), None);
}

#[test]
fn query_did_request_is_protobuf() {
    use crate::identity::encode_query_did;
    let addr = "me1smcqxnxyrqafpa33ha3vnc3h2d0hczhcq6xcyz";
    let mut want = vec![0x0a, addr.len() as u8];
    want.extend_from_slice(addr.as_bytes());
    assert_eq!(encode_query_did(addr), want);
    // Lengths of 128 and more use a two-byte varint.
    assert_eq!(&encode_query_did(&"a".repeat(130))[..3], &[0x0a, 0x82, 0x01]);
}

/// The 0.1.0 contract on testnet stored a config without the chain identity fields; migrating
/// must keep it loadable with the check off. Migrating a different contract is refused.
#[test]
fn migrate_from_v010_keeps_config() {
    use crate::state::{Config, CONFIG};
    use cosmwasm_std::testing::{mock_dependencies, mock_env};
    let mut deps = mock_dependencies();
    cw2::set_contract_version(deps.as_mut().storage, "crates.io:task-escrow", "0.1.0").unwrap();
    let old = br#"{"admin":"admin","verifier_pubkey":"AicTsd1FkHvoiPZaj+Za1KZX3mGL3vAmfqxuUl3ueGGq","paused":false,"max_proof_ttl":600}"#;
    deps.as_mut().storage.set(b"config", old);
    migrate(deps.as_mut(), mock_env(), crate::msg::MigrateMsg {}).unwrap();
    let cfg: Config = CONFIG.load(deps.as_ref().storage).unwrap();
    assert!(!cfg.chain_identity);
    assert_eq!((cfg.min_kyc_level, cfg.max_proof_ttl), (2, 600));
    assert_eq!(cw2::get_contract_version(deps.as_ref().storage).unwrap().version, env!("CARGO_PKG_VERSION"));

    let mut other = mock_dependencies();
    cw2::set_contract_version(other.as_mut().storage, "crates.io:cw20-base", "1.0.0").unwrap();
    assert_eq!(
        migrate(other.as_mut(), mock_env(), crate::msg::MigrateMsg {}).unwrap_err(),
        ContractError::WrongContract("crates.io:cw20-base".into())
    );
}
