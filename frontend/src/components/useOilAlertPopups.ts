// Janelas de aviso da troca de óleo por KM, em etapas:
//   faltam 5000 km (ou o "Primeiro aviso" escolhido) → OK
//   faltam 3000 km → OK
//   faltam 1000 km → aviso IMPORTANTE → OK
//   vencida → "precisa ser trocado com urgência" (volta a aparecer a cada vez que o app abre)
// O OK de cada etapa fica gravado no telefone (por troca de óleo + componente), então a
// mesma etapa não aparece de novo; uma troca nova começa as etapas do zero.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";

import type { OilAlert } from "@/src/api/oilChanges";
import { IMPORTANT_ALERT_KM } from "@/src/api/oilChanges";

const ACK_KEY = "oil_alert_ack_v1";
// Vencidas já mostradas desde que o app abriu (some ao fechar o app).
const overdueShownThisRun = new Set<string>();

type T = (key: string, params?: Record<string, string | number>) => string;

const fmt = (n: number) => Math.round(n).toLocaleString("pt-BR");

export function useOilAlertPopups(alerts: OilAlert[], t: T, ready: boolean) {
  const [acks, setAcks] = useState<Record<string, number> | null>(null);
  const showing = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(ACK_KEY)
      .then((v) => setAcks(v ? JSON.parse(v) : {}))
      .catch(() => setAcks({}));
  }, []);

  useEffect(() => {
    if (!ready || acks === null || showing.current) return;
    const pending = alerts.find((a) => {
      if (!a.byKm || a.kmThreshold === null) return false;
      const key = `${a.recordId}:${a.kind}`;
      if (a.kmThreshold === 0) return !overdueShownThisRun.has(key);
      const acked = acks[key];
      return acked === undefined || a.kmThreshold < acked;
    });
    if (!pending) return;

    const key = `${pending.recordId}:${pending.kind}`;
    const comp = t(pending.componentLabel);
    const vehicle = pending.vehicle ? ` (${pending.vehicle})` : "";
    const remaining = pending.remainingKm ?? 0;
    let title: string;
    let msg: string;
    if (pending.kmThreshold === 0) {
      title = t("🔴 Troca de óleo vencida");
      msg = t("{c}{v} passou da troca ({next} km) há {km} km. Precisa ser trocado com urgência!", {
        c: comp, v: vehicle, next: fmt(pending.nextKm), km: fmt(-remaining),
      });
    } else if ((pending.kmThreshold ?? 0) <= IMPORTANT_ALERT_KM) {
      title = t("⚠️ Importante: troca de óleo");
      msg = t("{c}{v}: faltam só {km} km para a troca ({next} km). Programe a troca já.", {
        c: comp, v: vehicle, km: fmt(remaining), next: fmt(pending.nextKm),
      });
    } else {
      title = t("🛢️ Troca de óleo");
      msg = t("{c}{v}: faltam {km} km para a troca ({next} km).", {
        c: comp, v: vehicle, km: fmt(remaining), next: fmt(pending.nextKm),
      });
    }

    showing.current = true;
    Alert.alert(
      title,
      msg,
      [
        {
          text: "OK",
          onPress: () => {
            showing.current = false;
            if (pending.kmThreshold === 0) {
              overdueShownThisRun.add(key);
              setAcks({ ...acks }); // reavalia: pode haver outro aviso na fila
              return;
            }
            const next = { ...acks, [key]: pending.kmThreshold as number };
            setAcks(next);
            AsyncStorage.setItem(ACK_KEY, JSON.stringify(next)).catch(() => {});
          },
        },
      ],
      { cancelable: false },
    );
  }, [alerts, acks, ready, t]);
}
