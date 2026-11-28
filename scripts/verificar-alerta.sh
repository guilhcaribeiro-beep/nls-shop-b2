set -euo pipefail
k=(kubectl --context kind-nls-b2 -n nls-b2)
start=$(date -u +%Y-%m-%dT%H:%M:%SZ)
restore() { "${k[@]}" scale deployment/shop --replicas=1; }
trap restore EXIT
wait_for_status() {
  for attempt in $(seq 1 36); do
    if "${k[@]}" logs deploy/avisos --since-time="$start" | grep -q "\"status\":\"$1\""; then return; fi
    sleep 5
  done
  echo "Webhook não registrou $1" >&2
  return 1
}
"${k[@]}" scale deployment/shop --replicas=0
wait_for_status firing
restore
trap - EXIT
"${k[@]}" rollout status deployment/shop --timeout=3m
wait_for_status resolved
"${k[@]}" logs deploy/avisos --since-time="$start" > evidencias/04-alertas.txt
