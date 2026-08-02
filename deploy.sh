#!/usr/bin/env bash
# Redeploy a la EC2: sincroniza el codigo, reconstruye y reinicia.
#   ./deploy.sh
set -euo pipefail

HOST="${DEPLOY_HOST:-ec2-user@52.2.176.188}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/video-backend-key.pem}"
CF_DIST="${CF_DIST:-E1QM7IEF8AKHY8}"
AWS_PROFILE_NAME="${AWS_PROFILE:-video-backend}"

echo "==> Sincronizando codigo a $HOST"
# .env NO se sincroniza: vive solo en el servidor y se edita ahi.
rsync -az --delete \
  --exclude 'node_modules' --exclude '.next' --exclude '.git' \
  --exclude '*.pem' --exclude '*.tsbuildinfo' --exclude '.env' \
  -e "ssh -i $KEY" ./ "$HOST:/opt/app/"

echo "==> Reconstruyendo (tarda unos minutos en t3.micro)"
ssh -i "$KEY" "$HOST" \
  'cd /opt/app && docker compose -f docker-compose.prod.yaml up -d --build && docker image prune -f'

echo "==> Estado"
ssh -i "$KEY" "$HOST" \
  'docker compose -f /opt/app/docker-compose.prod.yaml ps --format "{{.Service}}: {{.Status}}"'

# Los segmentos de video se cachean por URL firmada, asi que no hace falta
# invalidarlos. Solo el HTML y los assets de Next cambian entre deploys.
echo "==> Invalidando cache de CloudFront (HTML + assets)"
AWS_PROFILE="$AWS_PROFILE_NAME" aws cloudfront create-invalidation \
  --distribution-id "$CF_DIST" \
  --paths '/' '/_next/*' '/series*' '/watch*' '/channels*' '/live*' \
  --query 'Invalidation.Id' --output text

echo "==> Listo: https://dun5fnehng9u4.cloudfront.net"
