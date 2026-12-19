import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, RefreshCw, WifiOff } from "lucide-react";
import { policy as bundled, selectPolicy } from "../../src/policyData";
import { lastCheck } from "../../src/policyRules";
import { downloadPolicy, readCache, type Policy } from "./policy";
import type { App } from "../../src/App";
import "./app.css";

type Status = "checked" | "stored" | "checking" | "pending";
function Calculator({
  View,
  selected,
  initial,
}: {
  View: typeof App;
  selected: Policy;
  initial: Status;
}) {
  const [state, setState] = useState(initial);
  const checkedAt = useRef(Date.now());
  const retryStartup = useRef(initial === "stored");
  const refresh = useCallback(async () => {
    if (state === "pending" || state === "checking") return;
    retryStartup.current = false;
    setState("checking");
    try {
      const next = await downloadPolicy(selected, 8000);
      setState(next === selected ? "checked" : "pending");
    } catch {
      setState("stored");
    } finally {
      checkedAt.current = Date.now();
    }
  }, [selected, state]);

  // A cold device can still be connecting when the startup deadline expires.
  useEffect(() => {
    if (!retryStartup.current || !navigator.onLine) return;
    const timer = window.setTimeout(refresh, 4000);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    function refreshAfterResume() {
      if (
        document.visibilityState === "visible" &&
        Date.now() - checkedAt.current > 30 * 60_000
      )
        void refresh();
    }
    document.addEventListener("visibilitychange", refreshAfterResume);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refreshAfterResume);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);

  const label = {
    checked: "공시 자료 확인",
    stored: "공시 확인 불가 · 저장본 사용",
    checking: "공시 확인 중",
    pending: "새 공시 자료 도착",
  }[state];
  const Icon =
    state === "stored" ? WifiOff : state === "checked" ? Check : RefreshCw;
  const notice = (
    <section
      className="policyStatus"
      data-state={state}
      aria-label="공시 업데이트"
    >
      <span role="status">
        <Icon size={16} aria-hidden="true" />
        {label} · 지역 기준 {lastCheck(selected.zones.checkedAt)}
      </span>
      <button
        type="button"
        disabled={state === "checking"}
        onClick={() => {
          if (state !== "pending") void refresh();
          else if (
            window.confirm(
              "새 자료를 적용하면 계산기가 다시 열리고 입력값이 초기화됩니다. 적용할까요?",
            )
          )
            window.location.reload();
        }}
      >
        {state === "pending" ? "적용" : "다시 확인"}
      </button>
    </section>
  );
  return <View policyStatus={notice} />;
}

async function start() {
  let selected: Policy = readCache(bundled);
  let status: Status = "stored";
  try {
    selected = await downloadPolicy(selected, 2000);
    status = "checked";
  } catch {
    // Use the most recent compatible snapshot, even on first launch offline.
  }
  // Shared modules derive constants on first import. Select one coherent
  // snapshot before loading them, never change rates in an ongoing calculation.
  selectPolicy(selected);
  const { App } = await import("../../src/App");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Calculator View={App} selected={selected} initial={status} />
    </StrictMode>,
  );
}

void start();
