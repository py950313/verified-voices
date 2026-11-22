//! Full-flow tests on cw-multi-test with real secp256k1 signatures (k256), so the signature
//! path is the same one the chain runs. They protect the escrow accounting and the claim rules;
//! they fail if funds can be taken twice, by the wrong address, with an altered proof, or after
//! a task is closed. Passing does NOT prove the backend signs the same payload format; the
//! backend has its own test against `proof_payload`.
use cosmwasm_std::{coin, coins, Addr, Binary, Empty, Uint128};
use cw_multi_test::{App, AppBuilder, Contract, ContractWrapper, Executor};
use k256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};

use crate::contract::{execute, instantiate, migrate, query};
use crate::identity::PROOF_VERSION;
use crate::msg::{ExecuteMsg, InstantiateMsg, QueryMsg};
use crate::state::{Task, TaskStatus};
use crate::ContractError;

const DENOM: &str = "umec";

fn escrow_contract() -> Box<dyn Contract<Empty>> {
    Box::new(ContractWrapper::new(execute, instantiate, query).with_migrate(migrate))
}

fn hex64(seed: &str) -> String {
    hex::encode(Sha256::digest(seed.as_bytes()))
}

struct Env {
    app: App,
    contract: Addr,
    key: SigningKey,
}

fn setup() -> Env {
    let mut app = AppBuilder::new().build(|router, _, storage| {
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
            &InstantiateMsg { admin: None, verifier_pubkey: Binary::from(pubkey.as_bytes()), max_proof_ttl: None },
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
    let pause = ExecuteMsg::UpdateConfig { admin: None, verifier_pubkey: None, paused: Some(true), max_proof_ttl: None };
    let err = t.app.execute_contract(Addr::unchecked("bob"), t.contract.clone(), &pause, &[]).unwrap_err();
    assert_eq!(err.downcast::<ContractError>().unwrap(), ContractError::Unauthorized);
    t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &pause, &[]).unwrap();
    assert_eq!(t.claim("alice", id, "did:me:alice").unwrap_err(), ContractError::Paused);
    // Closing still works while paused so creators can always get their money back.
    t.close("creator", id).unwrap();

    let unpause = ExecuteMsg::UpdateConfig { admin: None, verifier_pubkey: None, paused: Some(false), max_proof_ttl: None };
    t.app.execute_contract(Addr::unchecked("admin"), t.contract.clone(), &unpause, &[]).unwrap();
    let id2 = t.create(2, 100, "c2").unwrap();
    let new_key = SigningKey::from_slice(&Sha256::digest(b"rotated")).unwrap();
    let rotate = ExecuteMsg::UpdateConfig {
        admin: None,
        verifier_pubkey: Some(Binary::from(new_key.verifying_key().to_encoded_point(true).as_bytes())),
        paused: None,
        max_proof_ttl: None,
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
    let cfg = Config { admin: Addr::unchecked("admin"), verifier_pubkey: v.pubkey, paused: false, max_proof_ttl: 600 };
    let proof = ClaimProof { did: &v.did, answer_hash: &v.answer_hash, expires: v.expires, signature: &v.signature };
    verify(deps.as_ref(), &env, &cfg, v.task_id, &Addr::unchecked(&v.sender), &proof).unwrap();
    let wrong_sender = verify(deps.as_ref(), &env, &cfg, v.task_id, &Addr::unchecked("bob"), &proof);
    assert_eq!(wrong_sender.unwrap_err(), ContractError::BadSignature);
}
