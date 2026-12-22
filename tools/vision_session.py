"""Bind Kanade's worker to the harness queue. No model access on construction."""
import os
from pathlib import Path
import sqlite3
import subprocess

from qwen_local_harness import runtime
try:
    from qwen_local_harness.demand import VisionLease, Unavailable
except ModuleNotFoundError as exc:
    if exc.name != "qwen_local_harness.demand":
        raise
    # Frozen copy from the same harness for installations predating its queue API.
    from qwen_demand import VisionLease, Unavailable


class VisionSources:
    def __init__(self, home, cancelled, progress):
        self.home = Path(home).resolve()
        self.cancelled = cancelled
        self.progress = progress
        self.lease = None
        self.attempted = False
        self.cfg = None
        self.reason = ""

    def config(self):
        if not self.attempted:
            self.attempted = True
            try:
                self.cfg = self.connect()
            except Unavailable as exc:
                self.reason = str(exc)
            except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError):
                self.reason = "Qwen の設定・起動に失敗しました。PC のプロファイルと空き容量を確認してください"
            if self.reason:
                self.progress(self.reason)
        return self.cfg, None

    def connect(self):
        mode = os.environ.get("KANADE_QWEN", "auto")
        config = os.environ.get("KANADE_RUNTIME") or os.environ.get("QWEN_RUNTIME_CONFIG")
        if mode == "off":
            raise Unavailable("PC の設定で Qwen 画像校正を停止中")
        if not config:
            raise Unavailable("Qwen の起動設定がありません。PC で KANADE_RUNTIME を確認してください")
        path = Path(config).resolve(strict=True)
        cfg = runtime.load(path)
        if cfg["host"] != "127.0.0.1":
            raise Unavailable("結の接続先はローカルに限定しています")
        try:
            from qwen_local_harness.score_profile import preference, require_profile, verify
        except ModuleNotFoundError:
            profile = os.getenv("KANADE_QWEN_PROFILE") or os.getenv("QWEN_SCORE_PROFILE") or "documents"
            def verify(cfg, profile, active):
                params = runtime.resolve(cfg, profile, {})
                props = runtime.props(active)
                if not props.get("vision") or props.get("n_ctx") != params["ctx"] or (
                    active is cfg and not runtime.same_model(cfg, params, props["model"])
                ):
                    raise Unavailable(f"楽譜用 {profile} は {params['ctx']} 必要です。実際 {props.get('n_ctx')}。"
                                      "既存モデルは停止せず保留しました。設定を確認して再試行してください")
                return dict(active, _score_ctx=params["ctx"])
        else:
            profile = preference(path)
            if profile in cfg["profiles"]:
                require_profile(path, cfg, profile)
        if profile not in cfg["profiles"]:
            raise Unavailable("楽譜用プロファイルがありません。結の画像対応 documents 設定を確認してください")
        self.progress(f"楽譜用 {profile} ・ 要求 {cfg['profiles'][profile]['ctx']} トークン")
        policy = Path(os.environ.get("KANADE_QWEN_POLICY") or path.with_name("policy.toml"))
        if mode != "auto" or not policy.is_file():
            if "borrow_only" in __import__("inspect").signature(VisionLease).parameters:
                self.lease = VisionLease(cfg, {}, profile, self.cancelled.is_set, self.progress, borrow_only=True)
                return verify(cfg, profile, self.lease.acquire())
            if runtime.health(cfg):
                self.reason = "起動済みの Qwen に接続 ・ 自動起動なし"
                return verify(cfg, profile, cfg)
            raise Unavailable("自動起動には結の起動許可設定が必要です" if mode == "auto" else "Qwen は手動起動の設定です")
        self.lease = VisionLease(cfg, runtime.allowance(policy), profile, self.cancelled.is_set, self.progress)
        return verify(cfg, profile, self.lease.acquire())

    def close(self):
        if self.lease:
            self.lease.close()
            if not self.reason:
                self.reason = self.lease.outcome
