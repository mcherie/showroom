#!/usr/bin/env bash
# Run SQL on the local Kilter Postgres (no psql needed on the host).
KUBECONFIG=~/.cache/kilter/showroom/kubeconfig kubectl exec -i -n showroom-dev postgres-0 -- psql -U postgres -d showroom "$@"
