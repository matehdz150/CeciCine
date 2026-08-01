# Watch Room Service

Socket.IO service for synchronizing movie playback. Room state is kept in
memory for low latency and persisted in DynamoDB for restart recovery.

## AWS resources

Create the table and IAM policy:

```bash
aws cloudformation deploy \
  --stack-name video-watch-rooms \
  --template-file infra/watch-rooms-dynamodb.yaml \
  --capabilities CAPABILITY_NAMED_IAM
```

For k3s, create a dedicated IAM user, attach the stack's `ServicePolicyArn`,
and store only that user's key in the `watch-room-aws` Kubernetes Secret:

```bash
kubectl -n app create secret generic watch-room-aws \
  --from-literal=access-key-id=... \
  --from-literal=secret-access-key=...
```

Do not use a personal IAM user's credentials in the Pod.

## Container

Build from the repository root:

```bash
docker build -t watch-room:latest services/watch-room
```

The Kubernetes manifest expects the image:

```text
087889135164.dkr.ecr.us-east-1.amazonaws.com/watch-room:latest
```

Apply the service and the updated Ingress:

```bash
kubectl apply -f k8s/watch-room/deployment.yaml
kubectl apply -f k8s/video-backend/ingress.yaml
```

Production clients connect through the existing application origin at
`/socket.io`. For local development, set:

```text
NEXT_PUBLIC_WATCH_ROOM_URL=http://localhost:3010
```
